//! Serveur léger de Panki Popote
//! - sert l'application (dossier parent)
//! - reçoit les recettes partagées (en attente de validation) et diffuse celles validées
//! - calcule chaque jour les prix médians Open Prices (France + régions)
//!
//! Variables d'environnement (toutes facultatives) :
//!   PANKI_ADRESSE   adresse d'écoute            (défaut 0.0.0.0:8080)
//!   PANKI_APP       dossier de l'application    (défaut ..)
//!   PANKI_BASE      fichier SQLite              (défaut panki.db)
//!   PANKI_ADMIN     jeton d'administration      (défaut : généré au premier lancement)

use axum::{
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tower_http::{cors::CorsLayer, services::ServeDir};

const OP_API: &str = "https://prices.openfoodfacts.org/api/v1/prices";
const UA: &str = "PankiPopote/0.1 (appli libre de menus de la semaine)";
const MIN_RELEVES: usize = 3;
const ENVOIS_PAR_HEURE: usize = 10;

struct App {
    db: Mutex<Connection>,
    admin: String,
    categories: Value,
    envois: Mutex<HashMap<String, Vec<Instant>>>,
}
type S = Arc<App>;

// ---------------------------------------------------------------- régions
const REGIONS: &[(&str, &str, &[&str])] = &[
    ("ara", "Auvergne-Rhône-Alpes", &["01", "03", "07", "15", "26", "38", "42", "43", "63", "69", "73", "74"]),
    ("bfc", "Bourgogne-Franche-Comté", &["21", "25", "39", "58", "70", "71", "89", "90"]),
    ("bre", "Bretagne", &["22", "29", "35", "56"]),
    ("cvl", "Centre-Val de Loire", &["18", "28", "36", "37", "41", "45"]),
    ("cor", "Corse", &["20"]),
    ("ges", "Grand Est", &["08", "10", "51", "52", "54", "55", "57", "67", "68", "88"]),
    ("hdf", "Hauts-de-France", &["02", "59", "60", "62", "80"]),
    ("idf", "Île-de-France", &["75", "77", "78", "91", "92", "93", "94", "95"]),
    ("nor", "Normandie", &["14", "27", "50", "61", "76"]),
    ("naq", "Nouvelle-Aquitaine", &["16", "17", "19", "23", "24", "33", "40", "47", "64", "79", "86", "87"]),
    ("occ", "Occitanie", &["09", "11", "12", "30", "31", "32", "34", "46", "48", "65", "66", "81", "82"]),
    ("pdl", "Pays de la Loire", &["44", "49", "53", "72", "85"]),
    ("pac", "Provence-Alpes-Côte d'Azur", &["04", "05", "06", "13", "83", "84"]),
];

fn region_du_code_postal(cp: &str) -> Option<&'static str> {
    let dep: String = cp.trim().chars().take(2).collect();
    if dep.len() < 2 || dep.starts_with("97") {
        return None;
    }
    REGIONS.iter().find(|(_, _, deps)| deps.contains(&dep.as_str())).map(|(c, _, _)| *c)
}

// ---------------------------------------------------------------- outils
fn maintenant() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()
}

/// Date du jour au format AAAA-MM-JJ (calcul civil, sans dépendance)
fn date_iso(secs: u64) -> String {
    let jours = (secs / 86400) as i64;
    let z = jours + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

fn jeton_aleatoire() -> String {
    let mut b = [0u8; 16];
    getrandom::getrandom(&mut b).expect("aléa indisponible");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn erreur(code: StatusCode, msg: &str) -> Response {
    (code, Json(json!({ "ok": false, "erreur": msg }))).into_response()
}

fn mediane(v: &mut Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let n = v.len();
    if n % 2 == 1 { v[n / 2] } else { (v[n / 2 - 1] + v[n / 2]) / 2.0 }
}

fn ip_client(h: &HeaderMap, adr: SocketAddr) -> String {
    for nom in ["cf-connecting-ip", "x-forwarded-for", "x-real-ip"] {
        if let Some(v) = h.get(nom).and_then(|v| v.to_str().ok()) {
            if let Some(ip) = v.split(',').next() {
                return ip.trim().to_string();
            }
        }
    }
    adr.ip().to_string()
}

// ---------------------------------------------------------------- base de données
fn ouvrir_base(chemin: &str) -> Connection {
    let c = Connection::open(chemin).expect("impossible d'ouvrir la base");
    c.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS recettes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            donnees TEXT NOT NULL,          -- {recette, ingredients}
            statut TEXT NOT NULL,           -- attente | validee | refusee
            cree INTEGER NOT NULL,
            modifie INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS ingredients (id TEXT PRIMARY KEY, donnees TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS prix (
            region TEXT NOT NULL, ingredient TEXT NOT NULL,
            conv REAL, bio REAL, n_conv INTEGER NOT NULL, n_bio INTEGER NOT NULL,
            PRIMARY KEY (region, ingredient));
         CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS releves (
            ingredient TEXT NOT NULL, prix REAL NOT NULL, bio INTEGER NOT NULL,
            lat REAL, lon REAL, region TEXT, magasin TEXT, ville TEXT, date TEXT);
         CREATE INDEX IF NOT EXISTS releves_ing ON releves (ingredient);",
    )
    .expect("schéma");
    c
}

fn meta(c: &Connection, cle: &str) -> Option<String> {
    c.query_row("SELECT valeur FROM meta WHERE cle=?1", [cle], |r| r.get(0)).optional().ok().flatten()
}
fn set_meta(c: &Connection, cle: &str, v: &str) {
    let _ = c.execute("INSERT OR REPLACE INTO meta (cle, valeur) VALUES (?1, ?2)", params![cle, v]);
}

// ---------------------------------------------------------------- validation des envois
fn texte(v: &Value, max: usize) -> Option<String> {
    let s = v.as_str()?.trim();
    if s.is_empty() || s.chars().count() > max { None } else { Some(s.to_string()) }
}
fn nombre(v: &Value, min: f64, max: f64) -> Option<f64> {
    let n = v.as_f64()?;
    if n.is_finite() && n >= min && n <= max { Some(n) } else { None }
}
fn identifiant(v: &Value) -> Option<String> {
    let s = texte(v, 60)?;
    if s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') { Some(s) } else { None }
}

/// Reconstruit une recette propre à partir de l'envoi (on ne garde que les champs connus)
fn nettoyer_recette(r: &Value) -> Result<Value, &'static str> {
    let nom = texte(&r["nom"], 120).ok_or("nom manquant ou trop long")?;
    let portions = nombre(&r["portions"], 1.0, 50.0).ok_or("nombre de portions invalide")?;
    let temps = nombre(&r["temps"], 0.0, 2000.0).unwrap_or(0.0);
    let mut mois: Vec<u64> = r["mois"].as_array().map(|a| a.iter().filter_map(|m| m.as_u64()).filter(|m| (1..=12).contains(m)).collect()).unwrap_or_default();
    mois.sort();
    mois.dedup();
    if mois.is_empty() {
        mois = (1..=12).collect();
    }
    let ingr: Vec<Value> = r["ingr"].as_array().ok_or("ingrédients manquants")?.iter()
        .filter_map(|l| Some(json!([identifiant(&l[0])?, nombre(&l[1], 0.0001, 1000.0)?])))
        .collect();
    if ingr.is_empty() || ingr.len() > 40 {
        return Err("il faut entre 1 et 40 ingrédients");
    }
    let etapes: Vec<Value> = r["etapes"].as_array().map(|a| a.iter().filter_map(|e| texte(e, 1000)).take(40).map(Value::from).collect()).unwrap_or_default();
    let categorie = r["categorie"].as_str().filter(|c| ["plat", "occasion", "entree", "pain", "dessert", "sauce", "base"].contains(c)).unwrap_or("plat");
    Ok(json!({ "nom": nom, "portions": portions, "temps": temps, "mois": mois, "vege": r["vege"].as_bool().unwrap_or(false), "categorie": categorie, "ingr": ingr, "etapes": etapes }))
}

fn nettoyer_ingredient(i: &Value) -> Option<Value> {
    let unite = i["unite"].as_str()?;
    if !["kg", "L", "pièce"].contains(&unite) {
        return None;
    }
    Some(json!({
        "id": identifiant(&i["id"])?, "nom": texte(&i["nom"], 80)?, "unite": unite,
        "conv": nombre(&i["conv"], 0.0, 1000.0)?, "bio": nombre(&i["bio"], 0.0, 1000.0)?,
        "rayon": texte(&i["rayon"], 40).unwrap_or_else(|| "Autre".into()),
        "prio": nombre(&i["prio"], 1.0, 3.0).unwrap_or(2.0),
        "type": i["type"].as_str().filter(|t| ["vegetal", "oeuf", "laitier", "poisson", "viande", "porc"].contains(t)).unwrap_or("vegetal"),
    }))
}

// ---------------------------------------------------------------- routes publiques
async fn introuvable() -> StatusCode {
    StatusCode::NOT_FOUND
}

async fn sante() -> Json<Value> {
    Json(json!({ "ok": true, "app": "panki" }))
}

async fn regions() -> Json<Value> {
    let mut v = vec![json!({ "code": "france", "nom": "France entière" })];
    v.extend(REGIONS.iter().map(|(c, n, _)| json!({ "code": c, "nom": n })));
    Json(Value::from(v))
}

async fn recettes_validees(State(app): State<S>) -> Json<Value> {
    let c = app.db.lock().unwrap();
    let mut st = c.prepare("SELECT id, donnees, modifie FROM recettes WHERE statut='validee' ORDER BY id").unwrap();
    let recettes: Vec<Value> = st
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))
        .unwrap()
        .filter_map(|x| x.ok())
        .filter_map(|(id, d, m)| {
            let mut v: Value = serde_json::from_str(&d).ok()?;
            let mut r = v["recette"].take();
            r["id"] = json!(format!("partage_{id}"));
            r["modifie"] = json!(m);
            Some(r)
        })
        .collect();
    let mut st = c.prepare("SELECT donnees FROM ingredients ORDER BY id").unwrap();
    let ingredients: Vec<Value> = st.query_map([], |r| r.get::<_, String>(0)).unwrap().filter_map(|x| x.ok()).filter_map(|d| serde_json::from_str(&d).ok()).collect();
    Json(json!({ "recettes": recettes, "ingredients": ingredients }))
}

async fn envoyer_recette(
    State(app): State<S>,
    axum::extract::ConnectInfo(adr): axum::extract::ConnectInfo<SocketAddr>,
    entetes: HeaderMap,
    Json(corps): Json<Value>,
) -> Response {
    // limite simple : 10 envois par heure et par adresse
    let ip = ip_client(&entetes, adr);
    {
        let mut e = app.envois.lock().unwrap();
        let liste = e.entry(ip).or_default();
        liste.retain(|t| t.elapsed() < Duration::from_secs(3600));
        if liste.len() >= ENVOIS_PAR_HEURE {
            return erreur(StatusCode::TOO_MANY_REQUESTS, "trop d'envois, réessaie dans une heure");
        }
        liste.push(Instant::now());
    }
    let recette = match nettoyer_recette(&corps["recette"]) {
        Ok(r) => r,
        Err(m) => return erreur(StatusCode::BAD_REQUEST, m),
    };
    let ingredients: Vec<Value> = corps["ingredients"].as_array().map(|a| a.iter().take(20).filter_map(nettoyer_ingredient).collect()).unwrap_or_default();
    let donnees = json!({ "recette": recette, "ingredients": ingredients }).to_string();
    let t = maintenant() as i64;
    let c = app.db.lock().unwrap();
    c.execute("INSERT INTO recettes (donnees, statut, cree, modifie) VALUES (?1, 'attente', ?2, ?2)", params![donnees, t]).unwrap();
    let id = c.last_insert_rowid();
    Json(json!({ "ok": true, "id": format!("partage_{id}"), "statut": "attente" })).into_response()
}

#[derive(Deserialize)]
struct ZoneQ {
    region: Option<String>,
    lat: Option<f64>,
    lon: Option<f64>,
    rayon: Option<f64>,
    cp: Option<String>,
    ingredient: Option<String>,
}

/// Distance en km entre deux points (formule de haversine)
fn distance_km(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let (p1, p2) = (lat1.to_radians(), lat2.to_radians());
    let dp = (lat2 - lat1).to_radians();
    let dl = (lon2 - lon1).to_radians();
    let a = (dp / 2.0).sin().powi(2) + p1.cos() * p2.cos() * (dl / 2.0).sin().powi(2);
    6371.0 * 2.0 * a.sqrt().asin()
}

struct Releve {
    ingredient: String,
    prix: f64,
    bio: bool,
    lat: Option<f64>,
    lon: Option<f64>,
    region: Option<String>,
    magasin: Option<String>,
    ville: Option<String>,
    date: Option<String>,
}

fn lire_releves(c: &Connection, ingredient: Option<&str>) -> Vec<Releve> {
    let sql = "SELECT ingredient, prix, bio, lat, lon, region, magasin, ville, date FROM releves WHERE ?1 IS NULL OR ingredient=?1";
    let mut st = c.prepare(sql).unwrap();
    st.query_map([ingredient], |r| {
        Ok(Releve {
            ingredient: r.get(0)?, prix: r.get(1)?, bio: r.get::<_, i64>(2)? == 1, lat: r.get(3)?, lon: r.get(4)?,
            region: r.get(5)?, magasin: r.get(6)?, ville: r.get(7)?, date: r.get(8)?,
        })
    })
    .unwrap()
    .filter_map(|x| x.ok())
    .collect()
}

/// Les échelles demandées, de la plus fine à la plus large : zone (rayon) > région > France
fn echelles(q: &ZoneQ) -> (Option<(f64, f64, f64)>, Option<String>) {
    let zone = match (q.lat, q.lon) {
        (Some(la), Some(lo)) if la.is_finite() && lo.is_finite() => q.rayon.filter(|r| *r > 0.0 && *r <= 500.0).map(|r| (la, lo, r)),
        _ => None,
    };
    let region = q.region.clone().filter(|r| r != "france").or_else(|| q.cp.as_deref().and_then(region_du_code_postal).map(String::from));
    (zone, region)
}

fn dans_zone(r: &Releve, zone: (f64, f64, f64)) -> Option<f64> {
    let d = distance_km(zone.0, zone.1, r.lat?, r.lon?);
    (d <= zone.2).then_some(d)
}

async fn prix(State(app): State<S>, Query(q): Query<ZoneQ>) -> Json<Value> {
    let c = app.db.lock().unwrap();
    let tous = lire_releves(&c, None);
    let (zone, region) = echelles(&q);
    let mut par_ing: HashMap<&str, Vec<&Releve>> = HashMap::new();
    for r in &tous {
        par_ing.entry(r.ingredient.as_str()).or_default().push(r);
    }
    let mut sortie = Map::new();
    for (ing, liste) in par_ing {
        let mut e = Map::new();
        let mut releves = Map::new();
        let mut echelle = Map::new();
        for (cle, bio) in [("conv", false), ("bio", true)] {
            let candidats: Vec<&&Releve> = liste.iter().filter(|r| r.bio == bio).collect();
            // on part de l'échelle la plus fine et on élargit s'il n'y a pas assez de relevés
            let mut niveaux: Vec<(&str, Vec<f64>)> = vec![];
            if let Some(z) = zone {
                niveaux.push(("zone", candidats.iter().filter(|r| dans_zone(r, z).is_some()).map(|r| r.prix).collect()));
            }
            if let Some(reg) = &region {
                niveaux.push(("region", candidats.iter().filter(|r| r.region.as_deref() == Some(reg)).map(|r| r.prix).collect()));
            }
            niveaux.push(("france", candidats.iter().map(|r| r.prix).collect()));
            if let Some((nom, mut v)) = niveaux.into_iter().find(|(_, v)| v.len() >= MIN_RELEVES) {
                e.insert(cle.into(), json!((mediane(&mut v) * 100.0).round() / 100.0));
                releves.insert(cle.into(), json!(v.len()));
                echelle.insert(cle.into(), json!(nom));
            } else {
                releves.insert(cle.into(), json!(candidats.len()));
            }
        }
        if !echelle.is_empty() {
            e.insert("releves".into(), Value::Object(releves));
            e.insert("echelle".into(), Value::Object(echelle));
            sortie.insert(ing.to_string(), Value::Object(e));
        }
    }
    Json(json!({
        "date": meta(&c, "prix_date"),
        "zone": zone.map(|z| json!({ "rayon": z.2 })),
        "region": region,
        "source": "Open Prices / Open Food Facts (ODbL)",
        "prix": sortie
    }))
}

/// Liste des relevés d'un ingrédient (magasin, ville, prix), à l'échelle demandée
async fn liste_releves(State(app): State<S>, Query(q): Query<ZoneQ>) -> Response {
    let Some(ing) = q.ingredient.clone() else { return erreur(StatusCode::BAD_REQUEST, "ingrédient manquant") };
    let c = app.db.lock().unwrap();
    let tous = lire_releves(&c, Some(&ing));
    let (zone, region) = echelles(&q);
    let mut choisis: Vec<(&Releve, Option<f64>)> = vec![];
    let mut echelle = "france";
    if let Some(z) = zone {
        choisis = tous.iter().filter_map(|r| dans_zone(r, z).map(|d| (r, Some(d)))).collect();
        echelle = "zone";
    }
    if choisis.is_empty() {
        if let Some(reg) = &region {
            choisis = tous.iter().filter(|r| r.region.as_deref() == Some(reg)).map(|r| (r, None)).collect();
            echelle = "region";
        }
    }
    if choisis.is_empty() {
        choisis = tous.iter().map(|r| (r, None)).collect();
        echelle = "france";
    }
    choisis.sort_by(|a, b| b.0.date.cmp(&a.0.date));
    let liste: Vec<Value> = choisis.iter().take(60).map(|(r, d)| json!({
        "prix": r.prix, "bio": r.bio, "magasin": r.magasin, "ville": r.ville, "date": r.date,
        "distance": d.map(|x| (x * 10.0).round() / 10.0)
    })).collect();
    Json(json!({ "ingredient": ing, "echelle": echelle, "total": choisis.len(), "releves": liste })).into_response()
}

// ---------------------------------------------------------------- administration
fn admin_ok(app: &App, h: &HeaderMap) -> bool {
    h.get("x-panki-admin").and_then(|v| v.to_str().ok()).map(|v| v == app.admin).unwrap_or(false)
}

async fn page_admin() -> Html<&'static str> {
    Html(include_str!("admin.html"))
}

async fn admin_liste(State(app): State<S>, h: HeaderMap) -> Response {
    if !admin_ok(&app, &h) {
        return erreur(StatusCode::UNAUTHORIZED, "jeton invalide");
    }
    let c = app.db.lock().unwrap();
    let mut st = c.prepare("SELECT id, donnees, statut, cree FROM recettes WHERE statut IN ('attente','validee') ORDER BY statut, id DESC").unwrap();
    let v: Vec<Value> = st
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?)))
        .unwrap()
        .filter_map(|x| x.ok())
        .map(|(id, d, s, t)| json!({ "id": id, "statut": s, "cree": date_iso(t as u64), "donnees": serde_json::from_str::<Value>(&d).unwrap_or(Value::Null) }))
        .collect();
    Json(json!({ "recettes": v, "prix_date": meta(&c, "prix_date") })).into_response()
}

async fn admin_action(State(app): State<S>, h: HeaderMap, Path((id, action)): Path<(i64, String)>) -> Response {
    if !admin_ok(&app, &h) {
        return erreur(StatusCode::UNAUTHORIZED, "jeton invalide");
    }
    let c = app.db.lock().unwrap();
    let t = maintenant() as i64;
    match action.as_str() {
        "valider" => {
            let d: Option<String> = c.query_row("SELECT donnees FROM recettes WHERE id=?1", [id], |r| r.get(0)).optional().unwrap();
            let Some(d) = d else { return erreur(StatusCode::NOT_FOUND, "recette inconnue") };
            let v: Value = serde_json::from_str(&d).unwrap_or(Value::Null);
            for i in v["ingredients"].as_array().cloned().unwrap_or_default() {
                if let Some(iid) = i["id"].as_str() {
                    let _ = c.execute("INSERT OR IGNORE INTO ingredients (id, donnees) VALUES (?1, ?2)", params![iid, i.to_string()]);
                }
            }
            c.execute("UPDATE recettes SET statut='validee', modifie=?2 WHERE id=?1", params![id, t]).unwrap();
        }
        "refuser" => {
            c.execute("UPDATE recettes SET statut='refusee', modifie=?2 WHERE id=?1", params![id, t]).unwrap();
        }
        "supprimer" => {
            c.execute("DELETE FROM recettes WHERE id=?1", [id]).unwrap();
        }
        _ => return erreur(StatusCode::BAD_REQUEST, "action inconnue"),
    }
    Json(json!({ "ok": true })).into_response()
}

async fn admin_maj_prix(State(app): State<S>, h: HeaderMap) -> Response {
    if !admin_ok(&app, &h) {
        return erreur(StatusCode::UNAUTHORIZED, "jeton invalide");
    }
    let a = app.clone();
    tokio::spawn(async move { maj_prix(a).await });
    Json(json!({ "ok": true, "message": "mise à jour lancée" })).into_response()
}

// ---------------------------------------------------------------- prix Open Prices
/// Relevés (prix, bio ?, région) pour une catégorie, en France, depuis 2 ans
struct Brut {
    prix: f64,
    bio: bool,
    region: Option<&'static str>,
    lat: Option<f64>,
    lon: Option<f64>,
    magasin: Option<String>,
    ville: Option<String>,
    date: String,
}

async fn releves(client: &reqwest::Client, tag: &str, par_unite: &str, limite: &str) -> Vec<Brut> {
    let mut sortie = vec![];
    for page in 1..=5 {
        let rep = client
            .get(OP_API)
            .query(&[("category_tag", tag), ("currency", "EUR"), ("size", "100"), ("order_by", "-date"), ("page", &page.to_string())])
            .send()
            .await;
        let Ok(rep) = rep else { break };
        let Ok(v) = rep.json::<Value>().await else { break };
        let items = v["items"].as_array().cloned().unwrap_or_default();
        let mut trop_vieux = false;
        for p in &items {
            let date = p["date"].as_str().unwrap_or("");
            if !date.is_empty() && date < limite {
                trop_vieux = true;
                continue;
            }
            if p["price_per"].as_str() != Some(par_unite) {
                continue;
            }
            let Some(prix) = p["price"].as_f64().filter(|x| *x > 0.0) else { continue };
            let loc = &p["location"];
            let pays_code = loc["osm_address_country_code"].as_str().unwrap_or("").to_uppercase();
            let pays = loc["osm_address_country"].as_str().unwrap_or("").to_lowercase();
            if pays_code != "FR" && !pays.contains("france") {
                continue;
            }
            let bio = p["labels_tags"].as_array().map(|l| l.iter().any(|x| x == "en:organic")).unwrap_or(false);
            let region = loc["osm_address_postcode"].as_str().and_then(region_du_code_postal);
            sortie.push(Brut {
                prix, bio, region,
                lat: loc["osm_lat"].as_f64().or_else(|| loc["osm_lat"].as_str().and_then(|x| x.parse().ok())),
                lon: loc["osm_lon"].as_f64().or_else(|| loc["osm_lon"].as_str().and_then(|x| x.parse().ok())),
                magasin: loc["osm_name"].as_str().or(loc["osm_brand"].as_str()).map(String::from),
                ville: loc["osm_address_city"].as_str().map(String::from),
                date: date.to_string(),
            });
        }
        let pages = v["pages"].as_u64().unwrap_or(1);
        if trop_vieux || page as u64 >= pages {
            break;
        }
        tokio::time::sleep(Duration::from_millis(400)).await;
    }
    sortie
}

async fn maj_prix(app: S) {
    println!("[prix] mise à jour depuis Open Prices…");
    let client = match reqwest::Client::builder().user_agent(UA).timeout(Duration::from_secs(30)).build() {
        Ok(c) => c,
        Err(e) => return eprintln!("[prix] client HTTP : {e}"),
    };
    let limite = date_iso(maintenant() - 730 * 86400);
    let cats = app.categories.as_object().cloned().unwrap_or_default();
    let mut resultats: Vec<(String, Brut)> = vec![];
    for (ing, def) in &cats {
        let par_unite = match def["unite"].as_str() {
            Some("kg") => "KILOGRAM",
            Some("pièce") => "UNIT",
            _ => continue,
        };
        let mut n = 0;
        for tag in def["tags"].as_array().cloned().unwrap_or_default() {
            if let Some(t) = tag.as_str() {
                for b in releves(&client, t, par_unite, &limite).await {
                    resultats.push((ing.clone(), b));
                    n += 1;
                }
            }
        }
        println!("[prix] {ing:16} {n} relevés");
    }
    if resultats.is_empty() {
        return eprintln!("[prix] aucun relevé obtenu, on garde les anciens prix");
    }
    let avec_position = resultats.iter().filter(|(_, b)| b.lat.is_some()).count();
    let avec_region = resultats.iter().filter(|(_, b)| b.region.is_some()).count();
    println!("[prix] {} relevés en France, dont {avec_position} localisés et {avec_region} avec une région", resultats.len());
    let mut c = app.db.lock().unwrap();
    let tx = c.transaction().unwrap();
    tx.execute("DELETE FROM releves", []).unwrap();
    for (ing, b) in &resultats {
        tx.execute(
            "INSERT INTO releves VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![ing, b.prix, b.bio as i64, b.lat, b.lon, b.region, b.magasin, b.ville, b.date],
        ).unwrap();
    }
    tx.commit().unwrap();
    set_meta(&c, "prix_date", &date_iso(maintenant()));
    set_meta(&c, "prix_horodatage", &maintenant().to_string());
    println!("[prix] terminé");
}

async fn boucle_prix(app: S) {
    loop {
        let derniere: u64 = {
            let c = app.db.lock().unwrap();
            meta(&c, "prix_horodatage").and_then(|s| s.parse().ok()).unwrap_or(0)
        };
        let age = maintenant().saturating_sub(derniere);
        if age >= 20 * 3600 {
            maj_prix(app.clone()).await;
            tokio::time::sleep(Duration::from_secs(24 * 3600)).await;
        } else {
            tokio::time::sleep(Duration::from_secs(24 * 3600 - age.min(24 * 3600))).await;
        }
    }
}

// ---------------------------------------------------------------- démarrage
#[tokio::main]
async fn main() {
    let adresse_imposee = std::env::var("PANKI_ADRESSE").ok();
    let dossier_app = std::env::var("PANKI_APP").unwrap_or_else(|_| "..".into());
    let base = std::env::var("PANKI_BASE").unwrap_or_else(|_| "panki.db".into());

    let db = ouvrir_base(&base);
    let admin = std::env::var("PANKI_ADMIN").ok().or_else(|| meta(&db, "jeton_admin")).unwrap_or_else(|| {
        let j = jeton_aleatoire();
        set_meta(&db, "jeton_admin", &j);
        j
    });
    let categories: Value = serde_json::from_str(include_str!("../categories.json")).expect("categories.json");

    // écoute : l'adresse imposée, sinon le premier port libre entre 8080 et 8099
    let candidates: Vec<String> = match &adresse_imposee {
        Some(a) => vec![a.clone()],
        None => (8080..8100).map(|p| format!("0.0.0.0:{p}")).collect(),
    };
    let mut ecoute = None;
    for a in &candidates {
        match tokio::net::TcpListener::bind(a).await {
            Ok(l) => { ecoute = Some(l); break; }
            Err(e) => eprintln!("Port {} occupé ({}), on essaie le suivant…", a.rsplit(':').next().unwrap_or(a), e.kind()),
        }
    }
    let Some(ecoute) = ecoute else {
        eprintln!("Aucun port libre trouvé. Ferme l'autre serveur Panki Popote ou choisis un port avec PANKI_ADRESSE (ex. 0.0.0.0:9000).");
        std::process::exit(1);
    };
    let port = ecoute.local_addr().map(|a| a.port()).unwrap_or(0);

    let app = Arc::new(App { db: Mutex::new(db), admin: admin.clone(), categories, envois: Mutex::new(HashMap::new()) });
    if std::env::var("PANKI_SANS_PRIX").is_err() {
        tokio::spawn(boucle_prix(app.clone()));
    }

    let routes = Router::new()
        .route("/api/sante", get(sante))
        .route("/api/regions", get(regions))
        .route("/api/recettes", get(recettes_validees).post(envoyer_recette))
        .route("/api/prix", get(prix))
        .route("/api/releves", get(liste_releves))
        .route("/admin", get(page_admin))
        .route("/api/admin/recettes", get(admin_liste))
        .route("/api/admin/recettes/{id}/{action}", post(admin_action))
        .route("/api/admin/prix", post(admin_maj_prix))
        // ne jamais servir le dossier du serveur (base de données, code)
        .route("/serveur", axum::routing::any(introuvable))
        .route("/serveur/{*reste}", axum::routing::any(introuvable))
        .with_state(app)
        .fallback_service(ServeDir::new(&dossier_app))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(CorsLayer::permissive());

    println!();
    println!("  Panki Popote   : http://localhost:{port}");
    println!("  Administration : http://localhost:{port}/admin   (jeton : {admin})");
    println!();
    axum::serve(ecoute, routes.into_make_service_with_connect_info::<SocketAddr>()).await.unwrap();
}
