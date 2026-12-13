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
//!   PANKI_PROXY=1   derrière un proxy (Caddy) : écoute sur 127.0.0.1 et lit l'IP réelle dans X-Forwarded-For
//!   PANKI_HSTS=1    ajoute l'en-tête Strict-Transport-Security (site en HTTPS uniquement)

use axum::{
    extract::{ConnectInfo, DefaultBodyLimit, Path, Query, Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode, Uri},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::{
    collections::{HashMap, HashSet},
    hash::{Hash, Hasher},
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tower_http::timeout::TimeoutLayer;

mod pages;

const OP_API: &str = "https://prices.openfoodfacts.org/api/v1/prices";
const UA: &str = "PankiPopote/0.1 (appli libre de menus de la semaine)";
const MIN_RELEVES: usize = 3;
const ENVOIS_PAR_HEURE: usize = 10;
const ECHECS_ADMIN_MAX: u32 = 10;            // tentatives de jeton ratées avant blocage
const BLOCAGE_ADMIN: Duration = Duration::from_secs(15 * 60);

/// Seuls ces fichiers de l'application sont servis (jamais .git, la base, le code du serveur…)
const FICHIERS_APP: &[(&str, &str, &str)] = &[
    ("/", "index.html", "text/html; charset=utf-8"),
    ("/index.html", "index.html", "text/html; charset=utf-8"),
    ("/style.css", "style.css", "text/css; charset=utf-8"),
    ("/app.js", "app.js", "text/javascript; charset=utf-8"),
    ("/data.js", "data.js", "text/javascript; charset=utf-8"),
    ("/recettes_carnet.js", "recettes_carnet.js", "text/javascript; charset=utf-8"),
    ("/nutrition.js", "nutrition.js", "text/javascript; charset=utf-8"),
    ("/qrcode.js", "qrcode.js", "text/javascript; charset=utf-8"),
    ("/config.js", "config.js", "text/javascript; charset=utf-8"),
    ("/prix_openprices.js", "prix_openprices.js", "text/javascript; charset=utf-8"),
    ("/sw.js", "sw.js", "text/javascript; charset=utf-8"),
    ("/manifest.json", "manifest.json", "application/manifest+json"),
    ("/icon.svg", "icon.svg", "image/svg+xml"),
    ("/mascottes.js", "mascottes.js", "text/javascript; charset=utf-8"),
    ("/icon-192.png", "icon-192.png", "image/png"),
    ("/icon-512.png", "icon-512.png", "image/png"),
    ("/apple-touch-icon.png", "apple-touch-icon.png", "image/png"),
    ("/partage.png", "partage.png", "image/png"),
];

const CSP_APP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; \
connect-src 'self' https://data.geopf.fr https://prices.openfoodfacts.org; manifest-src 'self'; worker-src 'self'; \
object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

struct App {
    db: Mutex<Connection>,
    admin: String,
    categories: Value,
    envois: Mutex<HashMap<String, Vec<Instant>>>,
    echecs_admin: Mutex<HashMap<String, (u32, Instant)>>,
    proxy: bool,
    hsts: bool,
    dossier_app: std::path::PathBuf,
    stats: Mutex<StatsJour>,
    /// dossier de la base : c'est là que la page d'admin dépose une demande de mise à jour
    dossier_donnees: std::path::PathBuf,
    /// recettes publiques (recettes.json) pour les pages des moteurs de recherche et les votes
    publiques: pages::Publiques,
}

/// Statistiques anonymes du jour. Un visiteur est reconnu par une empreinte (sel du jour + IP + navigateur) :
/// le sel est tiré au hasard chaque jour et n'est jamais écrit sur le disque, les empreintes restent en mémoire
/// et sont oubliées le lendemain. Seuls des compteurs sont enregistrés : aucune IP, aucun identifiant.
struct StatsJour {
    jour: String,
    sel: String,
    vus: HashSet<u64>,
}

impl App {
    /// Accès à la base même si un autre traitement a planté en la tenant
    fn base(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }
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

/// Adresse IP du visiteur. Les en-têtes ne sont crus que derrière notre propre proxy :
/// on prend la DERNIÈRE adresse de X-Forwarded-For, celle ajoutée par le proxy (les précédentes
/// peuvent être inventées par le client).
fn ip_client(app: &App, h: &HeaderMap, adr: SocketAddr) -> String {
    if app.proxy {
        if let Some(ip) = h.get("x-forwarded-for").and_then(|v| v.to_str().ok()).and_then(|v| v.rsplit(',').next()) {
            let ip = ip.trim();
            if !ip.is_empty() {
                return ip.chars().take(64).collect();
            }
        }
    }
    adr.ip().to_string()
}

/// Comparaison en temps constant (évite de deviner le jeton caractère par caractère)
fn egal_temps_constant(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

// ---------------------------------------------------------------- statistiques anonymes
const JOURS_STATS: i64 = 400;

fn est_robot(ua: &str) -> bool {
    let u = ua.to_ascii_lowercase();
    u.is_empty() || ["bot", "crawl", "spider", "slurp", "curl", "wget", "python", "go-http", "headless", "monitor", "preview"].iter().any(|m| u.contains(m))
}

fn appareil(ua: &str) -> &'static str {
    let u = ua.to_ascii_lowercase();
    if u.contains("ipad") || u.contains("tablet") { "tablette" } else if u.contains("mobi") || u.contains("android") || u.contains("iphone") { "téléphone" } else { "ordinateur" }
}

/// Site d'où arrive le visiteur (le nom de domaine seulement), ou « direct »
fn provenance(h: &HeaderMap) -> String {
    let hote = h.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
    let Some(r) = h.get(header::REFERER).and_then(|v| v.to_str().ok()) else { return "direct".into() };
    let sans_schema = r.split("://").nth(1).unwrap_or("");
    let dom: String = sans_schema.split(['/', '?', '#', ':']).next().unwrap_or("").to_ascii_lowercase().chars().take(80).collect();
    let dom = dom.trim_start_matches("www.").trim_start_matches("m.").to_string();
    if dom.is_empty() || dom == hote.trim_start_matches("www.") { "direct".into() } else { dom }
}

impl App {
    /// Ajoute 1 au compteur (jour, cle, valeur). Si `unique`, une seule fois par visiteur et par jour.
    fn compter(&self, ip: &str, ua: &str, cle: &str, valeur: &str, unique: bool) {
        let jour = date_iso(maintenant());
        {
            let mut st = self.stats.lock().unwrap_or_else(|e| e.into_inner());
            if st.jour != jour {
                *st = StatsJour { jour: jour.clone(), sel: jeton_aleatoire(), vus: HashSet::new() };
                let _ = self.base().execute("DELETE FROM stats WHERE jour < date('now', ?1)", [format!("-{JOURS_STATS} days")]);
            }
            if unique {
                let mut hs = std::collections::hash_map::DefaultHasher::new();
                (&st.sel, ip, ua, cle).hash(&mut hs);
                if !st.vus.insert(hs.finish()) {
                    return;
                }
                if st.vus.len() > 500_000 {
                    return; // garde-fou mémoire
                }
            }
        }
        let valeur: String = valeur.chars().take(80).collect();
        let _ = self.base().execute(
            "INSERT INTO stats (jour, cle, valeur, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT(jour, cle, valeur) DO UPDATE SET n = n + 1",
            params![jour, cle, valeur],
        );
    }
}

/// Une ouverture de la page de l'appli
fn noter_visite(app: &App, h: &HeaderMap, adr: SocketAddr) {
    let ua = h.get(header::USER_AGENT).and_then(|v| v.to_str().ok()).unwrap_or("");
    if est_robot(ua) {
        app.compter("", "", "robots", "", false);
        return;
    }
    let ip = ip_client(app, h, adr);
    app.compter(&ip, ua, "pages", "", false);
    app.compter(&ip, ua, "visiteurs", "", true);
    app.compter(&ip, ua, "appareil", appareil(ua), true);
    app.compter(&ip, ua, "provenance", &provenance(h), true);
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
         CREATE INDEX IF NOT EXISTS releves_ing ON releves (ingredient);
         CREATE TABLE IF NOT EXISTS ingredients_proposes (
            id INTEGER PRIMARY KEY AUTOINCREMENT, donnees TEXT NOT NULL, statut TEXT NOT NULL, cree INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS moderateurs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, empreinte TEXT NOT NULL UNIQUE,
            actif INTEGER NOT NULL DEFAULT 1, cree INTEGER NOT NULL);
         CREATE TABLE IF NOT EXISTS journal (
            id INTEGER PRIMARY KEY AUTOINCREMENT, date INTEGER NOT NULL, qui TEXT NOT NULL, action TEXT NOT NULL, cible TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT, genre TEXT NOT NULL, texte TEXT NOT NULL, contact TEXT,
            cree INTEGER NOT NULL, lu INTEGER NOT NULL DEFAULT 0);
         CREATE TABLE IF NOT EXISTS stats (
            jour TEXT NOT NULL, cle TEXT NOT NULL, valeur TEXT NOT NULL, n INTEGER NOT NULL,
            PRIMARY KEY (jour, cle, valeur));
         CREATE TABLE IF NOT EXISTS foyers (
            id INTEGER PRIMARY KEY AUTOINCREMENT, empreinte TEXT NOT NULL UNIQUE, etat TEXT NOT NULL,
            version INTEGER NOT NULL, cree INTEGER NOT NULL, vu INTEGER NOT NULL);",
    )
    .expect("schéma");
    pages::creer_table_votes(&c);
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
    let etapes: Vec<Value> = r["etapes"].as_array().map(|a| a.iter().filter_map(|e| texte(e, 1000)).map(|e| sans_numero(&e)).filter(|e| !e.is_empty()).take(40).map(Value::from).collect()).unwrap_or_default();
    let categorie = r["categorie"].as_str().filter(|c| ["plat", "occasion", "entree", "pain", "dessert", "sauce", "base"].contains(c)).unwrap_or("plat");
    Ok(json!({ "nom": nom, "portions": portions, "temps": temps, "mois": mois, "vege": r["vege"].as_bool().unwrap_or(false), "categorie": categorie, "ingr": ingr, "etapes": etapes }))
}

/// « 2. Versez… », « 3) Ajoutez… », « Étape 4 : … » -> le texte seul
fn sans_numero(e: &str) -> String {
    let t = e.trim();
    let apres_etape = t.strip_prefix("Étape").or_else(|| t.strip_prefix("étape")).or_else(|| t.strip_prefix("Etape"));
    let base = apres_etape.unwrap_or(t).trim_start();
    let chiffres = base.chars().take_while(|c| c.is_ascii_digit()).count();
    if chiffres == 0 || chiffres > 2 {
        return t.to_string();
    }
    let reste = &base[chiffres..];
    // « 2. », « 3) », « 4 : », « 5 - » ; un simple espace seulement après « Étape » (« 10 min » reste intact)
    let separe = reste.starts_with(['.', ')', ':', '-', '–']) || (apres_etape.is_some() && (reste.is_empty() || reste.starts_with(char::is_whitespace)));
    if !separe {
        return t.to_string();
    }
    reste.trim_start_matches(|c: char| ['.', ')', ':', '-', '–'].contains(&c) || c.is_whitespace()).trim().to_string()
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
        "theme": i["theme"].as_str().filter(|t| THEMES_ING.contains(t)),
        "forme": texte(&i["forme"], 40),
        // catégories Open Prices (ex. en:tempeh) : le serveur ira y chercher des prix réels chaque jour
        "op": i["op"].as_array().map(|a| a.iter().filter_map(|t| t.as_str()).filter(|t| tag_op_valide(t)).take(3).map(Value::from).collect::<Vec<_>>()).unwrap_or_default(),
    }))
}

const THEMES_ING: &[&str] = &["legumes", "fruits", "aromates", "feculents", "pains", "legumineuses", "viandes", "poissons", "laitiers", "vegetal", "condiments", "sucre", "autres"];

fn tag_op_valide(t: &str) -> bool {
    t.len() <= 60 && t.starts_with("en:") && t[3..].chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') && t.len() > 3
}

/// Nom simplifié pour repérer les doublons (« Pak choï » = « pak choi »)
fn cle_nom(s: &str) -> String {
    s.to_lowercase().chars().map(|c| match c {
        'à' | 'â' | 'ä' => 'a', 'é' | 'è' | 'ê' | 'ë' => 'e', 'î' | 'ï' => 'i', 'ô' | 'ö' => 'o', 'ù' | 'û' | 'ü' => 'u', 'ç' => 'c', 'œ' => 'o',
        c => c,
    }).filter(|c| c.is_ascii_alphanumeric()).collect()
}

/// 10 envois par heure et par adresse (recettes et ingrédients confondus)
fn envoi_autorise(app: &App, ip: String) -> bool {
    limite_autorisee(app, ip, ENVOIS_PAR_HEURE)
}

/// au plus `max` actions par heure pour une clé donnée (IP, éventuellement préfixée par le type d'action)
fn limite_autorisee(app: &App, ip: String, max: usize) -> bool {
    let mut e = app.envois.lock().unwrap_or_else(|x| x.into_inner());
    if e.len() > 5000 {
        e.retain(|_, l| l.iter().any(|t| t.elapsed() < Duration::from_secs(3600)));
    }
    let liste = e.entry(ip).or_default();
    liste.retain(|t| t.elapsed() < Duration::from_secs(3600));
    if liste.len() >= max {
        return false;
    }
    liste.push(Instant::now());
    true
}

// ---------------------------------------------------------------- routes publiques
async fn sante() -> Json<Value> {
    Json(json!({ "ok": true, "app": "panki" }))
}

async fn regions() -> Json<Value> {
    let mut v = vec![json!({ "code": "france", "nom": "France entière" })];
    v.extend(REGIONS.iter().map(|(c, n, _)| json!({ "code": c, "nom": n })));
    Json(Value::from(v))
}

async fn recettes_validees(State(app): State<S>) -> Json<Value> {
    let c = app.base();
    let mut st = c.prepare("SELECT id, donnees, modifie FROM recettes WHERE statut='validee' ORDER BY id").unwrap();
    let recettes: Vec<Value> = st
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))
        .unwrap()
        .filter_map(|x| x.ok())
        .filter_map(|(id, d, m)| {
            let mut v: Value = serde_json::from_str(&d).ok()?;
            let mut r = v["recette"].take();
            if let Some(et) = r["etapes"].as_array_mut() {
                for e in et.iter_mut() {
                    if let Some(x) = e.as_str() { *e = json!(sans_numero(x)); }
                }
            }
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
    ConnectInfo(adr): ConnectInfo<SocketAddr>,
    entetes: HeaderMap,
    Json(corps): Json<Value>,
) -> Response {
    if !envoi_autorise(&app, ip_client(&app, &entetes, adr)) {
        return erreur(StatusCode::TOO_MANY_REQUESTS, "trop d'envois, réessaie dans une heure");
    }
    let recette = match nettoyer_recette(&corps["recette"]) {
        Ok(r) => r,
        Err(m) => return erreur(StatusCode::BAD_REQUEST, m),
    };
    let ingredients: Vec<Value> = corps["ingredients"].as_array().map(|a| a.iter().take(20).filter_map(nettoyer_ingredient).collect()).unwrap_or_default();
    let donnees = json!({ "recette": recette, "ingredients": ingredients }).to_string();
    let t = maintenant() as i64;
    let c = app.base();
    c.execute("INSERT INTO recettes (donnees, statut, cree, modifie) VALUES (?1, 'attente', ?2, ?2)", params![donnees, t]).unwrap();
    let id = c.last_insert_rowid();
    Json(json!({ "ok": true, "id": format!("partage_{id}"), "statut": "attente" })).into_response()
}

/// Boîte à suggestions : idée, avis, problème…
async fn envoyer_message(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, entetes: HeaderMap, Json(corps): Json<Value>) -> Response {
    let Some(txt) = texte(&corps["texte"], 3000) else { return erreur(StatusCode::BAD_REQUEST, "message vide ou trop long (3000 caractères au plus)") };
    if !envoi_autorise(&app, ip_client(&app, &entetes, adr)) {
        return erreur(StatusCode::TOO_MANY_REQUESTS, "trop d'envois, réessaie dans une heure");
    }
    let genre = corps["genre"].as_str().filter(|g| ["idee", "avis", "probleme", "autre"].contains(g)).unwrap_or("autre");
    let contact = texte(&corps["contact"], 120);
    app.base().execute("INSERT INTO messages (genre, texte, contact, cree) VALUES (?1, ?2, ?3, ?4)", params![genre, txt, contact, maintenant() as i64]).unwrap();
    Json(json!({ "ok": true })).into_response()
}

// ---------------------------------------------------------------- foyers partagés
// Un foyer est un état partagé (menu, placard, courses, semaines…) entre plusieurs appareils, retrouvé grâce à un
// code secret « foy_ » + 32 caractères hexadécimaux. Le serveur n'en garde que l'empreinte SHA-256.
// L'état est rangé par parties puis par clés ; chaque clé porte l'heure de sa dernière modification (t, en ms) :
// à la fusion, la modification la plus récente l'emporte, clé par clé (une suppression est une clé à null).
const PARTIES_FOYER: &[&str] = &["plan", "debut", "placard", "achetes", "semaines", "recettes", "ingredients", "reglages"];
const TAILLE_MAX_FOYER: usize = 512 * 1024;

fn code_foyer(h: &HeaderMap) -> Option<String> {
    let c = h.get("x-foyer")?.to_str().ok()?;
    (c.len() == 36 && c.starts_with("foy_") && c[4..].chars().all(|x| x.is_ascii_hexdigit())).then(|| c.to_string())
}

async fn creer_foyer(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if !envoi_autorise(&app, ip_client(&app, &h, adr)) {
        return erreur(StatusCode::TOO_MANY_REQUESTS, "trop d'envois, réessaie dans une heure");
    }
    let code = format!("foy_{}", jeton_aleatoire());
    let t = maintenant() as i64;
    app.base().execute("INSERT INTO foyers (empreinte, etat, version, cree, vu) VALUES (?1, '{}', 0, ?2, ?2)", params![empreinte(&code), t]).unwrap();
    Json(json!({ "ok": true, "code": code, "version": 0, "etat": {} })).into_response()
}

fn charger_foyer(c: &Connection, code: &str) -> Option<(i64, Value, i64)> {
    c.query_row("SELECT id, etat, version FROM foyers WHERE empreinte=?1", [empreinte(code)], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?))
    })
    .optional()
    .ok()
    .flatten()
    .map(|(id, e, v)| (id, serde_json::from_str(&e).unwrap_or_else(|_| json!({})), v))
}

async fn lire_foyer(State(app): State<S>, h: HeaderMap) -> Response {
    let Some(code) = code_foyer(&h) else { return erreur(StatusCode::UNAUTHORIZED, "code de foyer invalide") };
    let c = app.base();
    let Some((id, etat, version)) = charger_foyer(&c, &code) else { return erreur(StatusCode::NOT_FOUND, "foyer inconnu") };
    let _ = c.execute("UPDATE foyers SET vu=?1 WHERE id=?2", params![maintenant() as i64, id]);
    Json(json!({ "ok": true, "version": version, "etat": etat })).into_response()
}

/// Fusionne des modifications dans l'état d'un foyer ; renvoie vrai si quelque chose a changé
fn fusionner_foyer(etat: &mut Value, parties: &serde_json::Map<String, Value>) -> bool {
    let mut change = false;
    if !etat.is_object() {
        *etat = json!({});
    }
    for (p, cles) in parties {
        if !PARTIES_FOYER.contains(&p.as_str()) {
            continue;
        }
        let Some(cles) = cles.as_object() else { continue };
        let partie = etat.as_object_mut().unwrap().entry(p.clone()).or_insert_with(|| json!({}));
        if !partie.is_object() {
            *partie = json!({});
        }
        let partie = partie.as_object_mut().unwrap();
        for (k, e) in cles.iter().take(2000) {
            let Some(t) = e["t"].as_f64() else { continue };
            if k.is_empty() || k.len() > 100 {
                continue;
            }
            let actuel = partie.get(k).and_then(|x| x["t"].as_f64()).unwrap_or(-1.0);
            if t > actuel {
                partie.insert(k.clone(), json!({ "t": t, "d": e.get("d").cloned().unwrap_or(Value::Null) }));
                change = true;
            }
        }
    }
    change
}

async fn ecrire_foyer(State(app): State<S>, h: HeaderMap, Json(corps): Json<Value>) -> Response {
    let Some(code) = code_foyer(&h) else { return erreur(StatusCode::UNAUTHORIZED, "code de foyer invalide") };
    let Some(parties) = corps["parties"].as_object() else { return erreur(StatusCode::BAD_REQUEST, "rien à enregistrer") };
    let c = app.base();
    let Some((id, mut etat, mut version)) = charger_foyer(&c, &code) else { return erreur(StatusCode::NOT_FOUND, "foyer inconnu") };
    if fusionner_foyer(&mut etat, parties) {
        let texte = etat.to_string();
        if texte.len() > TAILLE_MAX_FOYER {
            return erreur(StatusCode::PAYLOAD_TOO_LARGE, "le foyer contient trop de données");
        }
        version += 1;
        c.execute("UPDATE foyers SET etat=?1, version=?2, vu=?3 WHERE id=?4", params![texte, version, maintenant() as i64, id]).unwrap();
    }
    Json(json!({ "ok": true, "version": version, "etat": etat })).into_response()
}

/// Un utilisateur propose ses ingrédients « maison » pour qu'ils deviennent des références pour tous
async fn proposer_ingredients(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, entetes: HeaderMap, Json(corps): Json<Value>) -> Response {
    if !envoi_autorise(&app, ip_client(&app, &entetes, adr)) {
        return erreur(StatusCode::TOO_MANY_REQUESTS, "trop d'envois, réessaie dans une heure");
    }
    let liste: Vec<Value> = corps["ingredients"].as_array().map(|a| a.iter().take(20).filter_map(nettoyer_ingredient).collect()).unwrap_or_default();
    if liste.is_empty() {
        return erreur(StatusCode::BAD_REQUEST, "aucun ingrédient valable");
    }
    let c = app.base();
    // noms déjà connus : références validées et propositions en attente
    let mut connus: HashSet<String> = HashSet::new();
    let mut ids: HashSet<String> = HashSet::new();
    for d in c.prepare("SELECT donnees FROM ingredients").unwrap().query_map([], |r| r.get::<_, String>(0)).unwrap().filter_map(|x| x.ok())
        .chain(c.prepare("SELECT donnees FROM ingredients_proposes WHERE statut='attente'").unwrap().query_map([], |r| r.get::<_, String>(0)).unwrap().filter_map(|x| x.ok()))
    {
        if let Ok(v) = serde_json::from_str::<Value>(&d) {
            connus.insert(cle_nom(v["nom"].as_str().unwrap_or("")));
            ids.insert(v["id"].as_str().unwrap_or("").to_string());
        }
    }
    let (mut neufs, mut deja) = (0, 0);
    let t = maintenant() as i64;
    for i in liste {
        let cle = cle_nom(i["nom"].as_str().unwrap_or(""));
        if connus.contains(&cle) || ids.contains(i["id"].as_str().unwrap_or("")) {
            deja += 1;
            continue;
        }
        connus.insert(cle);
        c.execute("INSERT INTO ingredients_proposes (donnees, statut, cree) VALUES (?1, 'attente', ?2)", params![i.to_string(), t]).unwrap();
        neufs += 1;
    }
    Json(json!({ "ok": true, "proposes": neufs, "deja": deja })).into_response()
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

async fn prix(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Query(q): Query<ZoneQ>) -> Json<Value> {
    // statistiques : d'où viennent les utilisateurs (région et département choisis dans l'appli, jamais l'IP)
    let ua = h.get(header::USER_AGENT).and_then(|v| v.to_str().ok()).unwrap_or("");
    if !est_robot(ua) {
        let ip = ip_client(&app, &h, adr);
        let (_, reg) = echelles(&q);
        let nom = reg.as_deref().and_then(|r| REGIONS.iter().find(|x| x.0 == r)).map(|x| x.1).unwrap_or(if q.region.as_deref() == Some("france") { "France entière" } else { "non précisée" });
        app.compter(&ip, ua, "region", nom, true);
        if let Some(cp) = q.cp.as_deref() {
            let dep: String = cp.trim().chars().take(2).collect();
            if dep.len() == 2 && dep.chars().all(|c| c.is_ascii_alphanumeric()) {
                app.compter(&ip, ua, "departement", &dep, true);
            }
        }
        app.compter(&ip, ua, "ouvertures", "", false);
    }
    let c = app.base();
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
    let c = app.base();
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
/// Qui parle à l'administration : l'administrateur (jeton du serveur) ou un modérateur (jeton qu'il
/// a reçu, dont seule l'empreinte SHA-256 est gardée en base).
#[derive(Clone)]
enum Role {
    Admin,
    Moderateur(String),
}
impl Role {
    fn nom(&self) -> String {
        match self {
            Role::Admin => "administrateur".into(),
            Role::Moderateur(n) => n.clone(),
        }
    }
}

fn empreinte(jeton: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(jeton.as_bytes()).iter().map(|x| format!("{x:02x}")).collect()
}

/// Vérifie le jeton (administrateur ou modérateur) ; après 10 échecs, l'adresse est bloquée 15 minutes
fn identifier(app: &App, h: &HeaderMap, adr: SocketAddr) -> Result<Role, Response> {
    let ip = ip_client(app, h, adr);
    let mut echecs = app.echecs_admin.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((n, depuis)) = echecs.get(&ip) {
        if *n >= ECHECS_ADMIN_MAX && depuis.elapsed() < BLOCAGE_ADMIN {
            return Err(erreur(StatusCode::TOO_MANY_REQUESTS, "trop d'essais, réessaie dans 15 minutes"));
        }
    }
    let fourni = h.get("x-panki-admin").and_then(|v| v.to_str().ok()).unwrap_or("").trim();
    if egal_temps_constant(fourni.as_bytes(), app.admin.as_bytes()) {
        echecs.remove(&ip);
        return Ok(Role::Admin);
    }
    if fourni.starts_with("mod_") && fourni.len() <= 80 {
        let nom: Option<String> = app.base().query_row("SELECT nom FROM moderateurs WHERE empreinte=?1 AND actif=1", [empreinte(fourni)], |r| r.get(0)).optional().unwrap_or(None);
        if let Some(nom) = nom {
            echecs.remove(&ip);
            return Ok(Role::Moderateur(nom));
        }
    }
    let e = echecs.entry(ip.clone()).or_insert((0, Instant::now()));
    if e.1.elapsed() >= BLOCAGE_ADMIN {
        *e = (0, Instant::now());
    }
    e.0 += 1;
    if e.0 >= ECHECS_ADMIN_MAX {
        e.1 = Instant::now();
        eprintln!("[admin] adresse {ip} bloquée 15 min après {} essais de jeton", e.0);
    }
    if echecs.len() > 5000 {
        echecs.retain(|_, (_, t)| t.elapsed() < BLOCAGE_ADMIN);
    }
    Err(erreur(StatusCode::UNAUTHORIZED, "jeton invalide"))
}

/// Réservé à l'administrateur
fn controle_admin(app: &App, h: &HeaderMap, adr: SocketAddr) -> Result<(), Response> {
    match identifier(app, h, adr)? {
        Role::Admin => Ok(()),
        Role::Moderateur(_) => Err(erreur(StatusCode::FORBIDDEN, "réservé à l'administrateur")),
    }
}

/// Note qui a fait quoi (validations, refus, modifications)
fn journal(c: &Connection, qui: &Role, action: &str, cible: &str) {
    let cible: String = cible.chars().take(120).collect();
    let _ = c.execute("INSERT INTO journal (date, qui, action, cible) VALUES (?1, ?2, ?3, ?4)", params![maintenant() as i64, qui.nom(), action, cible]);
    let _ = c.execute("DELETE FROM journal WHERE id <= (SELECT MAX(id) FROM journal) - 2000", []);
}

fn nom_recette(c: &Connection, id: i64) -> String {
    c.query_row("SELECT donnees FROM recettes WHERE id=?1", [id], |r| r.get::<_, String>(0)).optional().ok().flatten()
        .and_then(|d| serde_json::from_str::<Value>(&d).ok()).and_then(|v| v["recette"]["nom"].as_str().map(String::from)).unwrap_or_else(|| format!("recette {id}"))
}

async fn page_admin() -> Response {
    let mut r = Html(include_str!("admin.html")).into_response();
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

async fn script_admin() -> Response {
    ([(header::CONTENT_TYPE, "text/javascript; charset=utf-8"), (header::CACHE_CONTROL, "no-store")], include_str!("admin.js")).into_response()
}

async fn admin_liste(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = identifier(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    let mut st = c.prepare("SELECT id, donnees, statut, cree FROM recettes WHERE statut IN ('attente','validee') ORDER BY statut, id DESC").unwrap();
    let v: Vec<Value> = st
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?)))
        .unwrap()
        .filter_map(|x| x.ok())
        .map(|(id, d, s, t)| json!({ "id": id, "statut": s, "cree": date_iso(t as u64), "donnees": serde_json::from_str::<Value>(&d).unwrap_or(Value::Null) }))
        .collect();
    let maj: Value = std::fs::read_to_string(app.dossier_donnees.join("maj-etat.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
    let demandee = app.dossier_donnees.join("demande-maj").exists();
    Json(json!({ "recettes": v, "prix_date": meta(&c, "prix_date"), "maj": maj, "maj_demandee": demandee })).into_response()
}

async fn admin_action(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Path((id, action)): Path<(i64, String)>, corps: Option<Json<Value>>) -> Response {
    let role = match identifier(&app, &h, adr) {
        Ok(r) => r,
        Err(r) => return r,
    };
    if action == "supprimer" && !matches!(role, Role::Admin) {
        return erreur(StatusCode::FORBIDDEN, "seul l'administrateur supprime une recette publiée");
    }
    let c = app.base();
    let nom = nom_recette(&c, id);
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
        "modifier" => {
            let Some(Json(corps)) = corps else { return erreur(StatusCode::BAD_REQUEST, "rien à enregistrer") };
            let statut: Option<String> = c.query_row("SELECT statut FROM recettes WHERE id=?1", [id], |r| r.get(0)).optional().unwrap();
            let Some(statut) = statut else { return erreur(StatusCode::NOT_FOUND, "recette inconnue") };
            let recette = match nettoyer_recette(&corps["recette"]) {
                Ok(r) => r,
                Err(m) => return erreur(StatusCode::BAD_REQUEST, m),
            };
            let ingredients: Vec<Value> = corps["ingredients"].as_array().map(|a| a.iter().take(20).filter_map(nettoyer_ingredient).collect()).unwrap_or_default();
            // une recette déjà publiée : ses nouveaux ingrédients sont mis à jour pour tous
            if statut == "validee" {
                for i in &ingredients {
                    let _ = c.execute("INSERT OR REPLACE INTO ingredients (id, donnees) VALUES (?1, ?2)", params![i["id"].as_str().unwrap_or(""), i.to_string()]);
                }
            }
            let donnees = json!({ "recette": recette, "ingredients": ingredients }).to_string();
            c.execute("UPDATE recettes SET donnees=?2, modifie=?3 WHERE id=?1", params![id, donnees, t]).unwrap();
        }
        "supprimer" => {
            c.execute("DELETE FROM recettes WHERE id=?1", [id]).unwrap();
        }
        _ => return erreur(StatusCode::BAD_REQUEST, "action inconnue"),
    }
    let verbe = match action.as_str() { "valider" => "a validé la recette", "refuser" => "a refusé la recette", "modifier" => "a modifié la recette", _ => "a supprimé la recette" };
    journal(&c, &role, verbe, &nom);
    Json(json!({ "ok": true })).into_response()
}

async fn admin_stats(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    // par jour, sur 30 jours
    let mut jours: Vec<Value> = vec![];
    {
        let mut st = c.prepare(
            "SELECT jour, SUM(CASE WHEN cle='visiteurs' THEN n ELSE 0 END), SUM(CASE WHEN cle='pages' THEN n ELSE 0 END),
                    SUM(CASE WHEN cle='ouvertures' THEN n ELSE 0 END), SUM(CASE WHEN cle='robots' THEN n ELSE 0 END)
             FROM stats WHERE jour >= date('now','-29 days') GROUP BY jour ORDER BY jour").unwrap();
        jours = st.query_map([], |r| Ok(json!({ "jour": r.get::<_, String>(0)?, "visiteurs": r.get::<_, i64>(1)?, "pages": r.get::<_, i64>(2)?, "ouvertures": r.get::<_, i64>(3)?, "robots": r.get::<_, i64>(4)? })))
            .map(|it| it.filter_map(|x| x.ok()).collect()).unwrap_or(jours);
    }
    // répartitions sur 30 jours (en visiteurs-jours)
    let mut repart = Map::new();
    for cle in ["region", "departement", "provenance", "appareil"] {
        let mut st = c.prepare("SELECT valeur, SUM(n) AS t FROM stats WHERE cle=?1 AND jour >= date('now','-29 days') GROUP BY valeur ORDER BY t DESC LIMIT 30").unwrap();
        let v: Vec<Value> = st.query_map([cle], |r| Ok(json!([r.get::<_, String>(0)?, r.get::<_, i64>(1)?]))).map(|it| it.filter_map(|x| x.ok()).collect()).unwrap_or_default();
        repart.insert(cle.into(), Value::Array(v));
    }
    let total: i64 = c.query_row("SELECT COALESCE(SUM(n),0) FROM stats WHERE cle='visiteurs'", [], |r| r.get(0)).unwrap_or(0);
    Json(json!({ "jours": jours, "repartition": repart, "visiteurs_total": total })).into_response()
}

async fn admin_ingredients(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = identifier(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    let attente: Vec<Value> = c.prepare("SELECT id, donnees, cree FROM ingredients_proposes WHERE statut='attente' ORDER BY id").unwrap()
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?))).unwrap().filter_map(|x| x.ok())
        .map(|(id, d, t)| json!({ "id": id, "cree": date_iso(t as u64), "donnees": serde_json::from_str::<Value>(&d).unwrap_or(Value::Null) })).collect();
    let references: Vec<Value> = c.prepare("SELECT donnees FROM ingredients ORDER BY id").unwrap()
        .query_map([], |r| r.get::<_, String>(0)).unwrap().filter_map(|x| x.ok()).filter_map(|d| serde_json::from_str(&d).ok()).collect();
    Json(json!({ "attente": attente, "references": references })).into_response()
}

/// valider (avec corrections éventuelles dans le corps), refuser ; ou retirer une référence
async fn admin_ingredient_action(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Path((id, action)): Path<(String, String)>, corps: Option<Json<Value>>) -> Response {
    let role = match identifier(&app, &h, adr) {
        Ok(r) => r,
        Err(r) => return r,
    };
    if action == "retirer" && !matches!(role, Role::Admin) {
        return erreur(StatusCode::FORBIDDEN, "seul l'administrateur retire une référence");
    }
    let c = app.base();
    match action.as_str() {
        "valider" => {
            let Ok(num) = id.parse::<i64>() else { return erreur(StatusCode::BAD_REQUEST, "numéro invalide") };
            let d: Option<String> = c.query_row("SELECT donnees FROM ingredients_proposes WHERE id=?1", [num], |r| r.get(0)).optional().unwrap();
            let Some(d) = d else { return erreur(StatusCode::NOT_FOUND, "proposition inconnue") };
            let mut v: Value = serde_json::from_str(&d).unwrap_or(Value::Null);
            if let Some(Json(modifs)) = corps {
                if let (Some(o), Some(m)) = (v.as_object_mut(), modifs.as_object()) {
                    for (k, val) in m {
                        if k != "id" {
                            o.insert(k.clone(), val.clone());
                        }
                    }
                }
            }
            let Some(propre) = nettoyer_ingredient(&v) else { return erreur(StatusCode::BAD_REQUEST, "ingrédient incomplet (nom, unité, prix)") };
            c.execute("INSERT OR REPLACE INTO ingredients (id, donnees) VALUES (?1, ?2)", params![propre["id"].as_str().unwrap_or(""), propre.to_string()]).unwrap();
            c.execute("UPDATE ingredients_proposes SET statut='validee', donnees=?2 WHERE id=?1", params![num, propre.to_string()]).unwrap();
            journal(&c, &role, "a validé l'ingrédient", propre["nom"].as_str().unwrap_or(""));
        }
        "refuser" => {
            let Ok(num) = id.parse::<i64>() else { return erreur(StatusCode::BAD_REQUEST, "numéro invalide") };
            let nom: String = c.query_row("SELECT donnees FROM ingredients_proposes WHERE id=?1", [num], |r| r.get::<_, String>(0)).optional().ok().flatten()
                .and_then(|d| serde_json::from_str::<Value>(&d).ok()).and_then(|v| v["nom"].as_str().map(String::from)).unwrap_or_default();
            c.execute("UPDATE ingredients_proposes SET statut='refusee' WHERE id=?1", [num]).unwrap();
            journal(&c, &role, "a refusé l'ingrédient", &nom);
        }
        "retirer" => {
            c.execute("DELETE FROM ingredients WHERE id=?1", [&id]).unwrap();
            journal(&c, &role, "a retiré la référence", &id);
        }
        _ => return erreur(StatusCode::BAD_REQUEST, "action inconnue"),
    }
    Json(json!({ "ok": true })).into_response()
}

async fn admin_messages(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    let v: Vec<Value> = c.prepare("SELECT id, genre, texte, contact, cree, lu FROM messages ORDER BY lu, id DESC LIMIT 300").unwrap()
        .query_map([], |r| Ok(json!({ "id": r.get::<_, i64>(0)?, "genre": r.get::<_, String>(1)?, "texte": r.get::<_, String>(2)?,
            "contact": r.get::<_, Option<String>>(3)?, "date": date_iso(r.get::<_, i64>(4)? as u64), "lu": r.get::<_, i64>(5)? != 0 })))
        .unwrap().filter_map(|x| x.ok()).collect();
    Json(json!({ "messages": v })).into_response()
}

async fn admin_message_action(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Path((id, action)): Path<(i64, String)>) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    match action.as_str() {
        "lu" => { c.execute("UPDATE messages SET lu=1 WHERE id=?1", [id]).unwrap(); }
        "nonlu" => { c.execute("UPDATE messages SET lu=0 WHERE id=?1", [id]).unwrap(); }
        "supprimer" => { c.execute("DELETE FROM messages WHERE id=?1", [id]).unwrap(); }
        _ => return erreur(StatusCode::BAD_REQUEST, "action inconnue"),
    }
    Json(json!({ "ok": true })).into_response()
}

/// Qui est connecté (l'interface s'adapte : un modérateur ne voit que la modération)
async fn admin_moi(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    match identifier(&app, &h, adr) {
        Ok(Role::Admin) => Json(json!({ "role": "admin", "nom": "administrateur" })).into_response(),
        Ok(Role::Moderateur(n)) => Json(json!({ "role": "moderateur", "nom": n })).into_response(),
        Err(r) => r,
    }
}

async fn admin_moderateurs(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    let mods: Vec<Value> = c.prepare("SELECT id, nom, actif, cree FROM moderateurs ORDER BY actif DESC, nom").unwrap()
        .query_map([], |r| Ok(json!({ "id": r.get::<_, i64>(0)?, "nom": r.get::<_, String>(1)?, "actif": r.get::<_, i64>(2)? != 0, "cree": date_iso(r.get::<_, i64>(3)? as u64) })))
        .unwrap().filter_map(|x| x.ok()).collect();
    let jr: Vec<Value> = c.prepare("SELECT date, qui, action, cible FROM journal ORDER BY id DESC LIMIT 100").unwrap()
        .query_map([], |r| Ok(json!({ "date": date_iso(r.get::<_, i64>(0)? as u64), "qui": r.get::<_, String>(1)?, "action": r.get::<_, String>(2)?, "cible": r.get::<_, String>(3)? })))
        .unwrap().filter_map(|x| x.ok()).collect();
    Json(json!({ "moderateurs": mods, "journal": jr })).into_response()
}

/// Crée un accès modérateur : le jeton n'est montré qu'une fois, seule son empreinte est gardée
async fn admin_creer_moderateur(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Json(corps): Json<Value>) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let Some(nom) = texte(&corps["nom"], 60) else { return erreur(StatusCode::BAD_REQUEST, "donne un nom (60 caractères au plus)") };
    let jeton = format!("mod_{}", jeton_aleatoire());
    let c = app.base();
    c.execute("INSERT INTO moderateurs (nom, empreinte, actif, cree) VALUES (?1, ?2, 1, ?3)", params![nom, empreinte(&jeton), maintenant() as i64]).unwrap();
    journal(&c, &Role::Admin, "a créé l'accès modérateur", &nom);
    Json(json!({ "ok": true, "nom": nom, "jeton": jeton })).into_response()
}

async fn admin_moderateur_action(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Path((id, action)): Path<(i64, String)>) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let c = app.base();
    let nom: String = c.query_row("SELECT nom FROM moderateurs WHERE id=?1", [id], |r| r.get(0)).optional().unwrap().unwrap_or_default();
    match action.as_str() {
        "revoquer" => { c.execute("UPDATE moderateurs SET actif=0 WHERE id=?1", [id]).unwrap(); journal(&c, &Role::Admin, "a révoqué l'accès de", &nom); }
        "reactiver" => { c.execute("UPDATE moderateurs SET actif=1 WHERE id=?1", [id]).unwrap(); journal(&c, &Role::Admin, "a réactivé l'accès de", &nom); }
        "supprimer" => { c.execute("DELETE FROM moderateurs WHERE id=?1", [id]).unwrap(); journal(&c, &Role::Admin, "a supprimé l'accès de", &nom); }
        _ => return erreur(StatusCode::BAD_REQUEST, "action inconnue"),
    }
    Json(json!({ "ok": true })).into_response()
}

/// Le bouton « Mettre à jour le site » : on ne fait que poser un fichier de demande.
/// Un service système séparé (panki-maj.path) le voit et lance la mise à jour depuis GitHub.
/// Le serveur ne choisit ni la commande ni la provenance du code.
async fn admin_maj_site(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    match std::fs::write(app.dossier_donnees.join("demande-maj"), date_iso(maintenant())) {
        Ok(_) => Json(json!({ "ok": true, "message": "demande envoyée" })).into_response(),
        Err(e) => erreur(StatusCode::INTERNAL_SERVER_ERROR, &format!("impossible de poser la demande : {e}")),
    }
}

async fn admin_maj_prix(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap) -> Response {
    if let Err(r) = controle_admin(&app, &h, adr) {
        return r;
    }
    let a = app.clone();
    tokio::spawn(async move { maj_prix(a).await });
    Json(json!({ "ok": true, "message": "mise à jour lancée" })).into_response()
}

// ---------------------------------------------------------------- fichiers de l'appli et en-têtes
async fn fichier_app(State(app): State<S>, uri: Uri) -> Response {
    let Some((_, nom, type_mime)) = FICHIERS_APP.iter().find(|(chemin, _, _)| *chemin == uri.path()) else {
        return (StatusCode::NOT_FOUND, "introuvable").into_response();
    };
    match tokio::fs::read(app.dossier_app.join(nom)).await {
        Ok(contenu) => {
            // page, scripts et styles : le navigateur revérifie à chaque fois (sinon une mise à jour peut mettre
            // jusqu'à une heure à apparaître) ; seules les images restent en cache une heure
            let cache = if type_mime.starts_with("image/") { "public, max-age=3600" } else { "no-cache" };
            ([(header::CONTENT_TYPE, *type_mime), (header::CACHE_CONTROL, cache)], contenu).into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, "introuvable").into_response(),
    }
}

/// En-têtes de sécurité ajoutés à toutes les réponses
async fn entetes_securite(State(app): State<S>, req: Request, next: Next) -> Response {
    if req.method() == axum::http::Method::GET && matches!(req.uri().path(), "/" | "/index.html") {
        if let Some(ConnectInfo(adr)) = req.extensions().get::<ConnectInfo<SocketAddr>>().copied() {
            noter_visite(&app, req.headers(), adr);
        }
    }
    let admin = req.uri().path().starts_with("/admin") || req.uri().path().starts_with("/api/admin");
    let mut r = next.run(req).await;
    let h = r.headers_mut();
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert("x-frame-options", HeaderValue::from_static("DENY"));
    h.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    h.insert("cross-origin-opener-policy", HeaderValue::from_static("same-origin"));
    h.insert("permissions-policy", HeaderValue::from_static("geolocation=(self), camera=(), microphone=(), payment=()"));
    h.insert("content-security-policy", HeaderValue::from_static(CSP_APP));
    if admin {
        h.insert("x-robots-tag", HeaderValue::from_static("noindex, nofollow"));
    }
    if app.hsts {
        h.insert("strict-transport-security", HeaderValue::from_static("max-age=31536000; includeSubDomains"));
    }
    r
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
    let mut cats = app.categories.as_object().cloned().unwrap_or_default();
    // + les catégories Open Prices indiquées pour les ingrédients validés depuis l'administration
    {
        let c = app.base();
        let refs: Vec<String> = c.prepare("SELECT donnees FROM ingredients").unwrap().query_map([], |r| r.get::<_, String>(0)).unwrap().filter_map(|x| x.ok()).collect();
        for d in refs {
            let Ok(v) = serde_json::from_str::<Value>(&d) else { continue };
            let (Some(iid), Some(tags)) = (v["id"].as_str(), v["op"].as_array()) else { continue };
            if !tags.is_empty() && !cats.contains_key(iid) {
                cats.insert(iid.to_string(), json!({ "unite": v["unite"], "tags": tags }));
            }
        }
    }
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
    let mut c = app.base();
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
            let c = app.base();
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
    let proxy = std::env::var("PANKI_PROXY").map(|v| v == "1").unwrap_or(false);
    let hsts = std::env::var("PANKI_HSTS").map(|v| v == "1").unwrap_or(false);
    // derrière un proxy, on n'écoute que la machine elle-même : personne ne peut contourner le proxy
    let hote = if proxy { "127.0.0.1" } else { "0.0.0.0" };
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
        None => (8080..8100).map(|p| format!("{hote}:{p}")).collect(),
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

    let app = Arc::new(App {
        db: Mutex::new(db), admin: admin.clone(), categories, envois: Mutex::new(HashMap::new()),
        echecs_admin: Mutex::new(HashMap::new()), proxy, hsts, dossier_app: std::path::PathBuf::from(&dossier_app),
        stats: Mutex::new(StatsJour { jour: String::new(), sel: String::new(), vus: HashSet::new() }),
        publiques: pages::charger_publiques(std::path::Path::new(&dossier_app)),
        dossier_donnees: std::path::Path::new(&base).parent().filter(|p| !p.as_os_str().is_empty()).map(|p| p.to_path_buf()).unwrap_or_else(|| ".".into()),
    });
    if std::env::var("PANKI_SANS_PRIX").is_err() {
        tokio::spawn(boucle_prix(app.clone()));
    }

    let routes = Router::new()
        .route("/api/sante", get(sante))
        .route("/api/regions", get(regions))
        .route("/api/recettes", get(recettes_validees).post(envoyer_recette))
        .route("/api/ingredients", post(proposer_ingredients))
        .route("/api/messages", post(envoyer_message))
        .route("/api/foyers", post(creer_foyer))
        .route("/api/votes", get(pages::lire_votes))
        .route("/api/votes/{id}", axum::routing::put(pages::voter))
        .route("/recettes", get(pages::page_index))
        .route("/recettes/{theme}", get(pages::page_theme))
        .route("/recette/{slug}", get(pages::page_recette))
        .route("/sitemap.xml", get(pages::sitemap))
        .route("/robots.txt", get(pages::robots))
        .route("/api/foyer", get(lire_foyer).put(ecrire_foyer).layer(DefaultBodyLimit::max(TAILLE_MAX_FOYER)))
        .route("/api/prix", get(prix))
        .route("/api/releves", get(liste_releves))
        .route("/admin", get(page_admin))
        .route("/admin.js", get(script_admin))
        .route("/api/admin/recettes", get(admin_liste))
        .route("/api/admin/recettes/{id}/{action}", post(admin_action))
        .route("/api/admin/prix", post(admin_maj_prix))
        .route("/api/admin/stats", get(admin_stats))
        .route("/api/admin/maj", post(admin_maj_site))
        .route("/api/admin/ingredients", get(admin_ingredients))
        .route("/api/admin/messages", get(admin_messages))
        .route("/api/admin/moi", get(admin_moi))
        .route("/api/admin/moderateurs", get(admin_moderateurs).post(admin_creer_moderateur))
        .route("/api/admin/moderateurs/{id}/{action}", post(admin_moderateur_action))
        .route("/api/admin/messages/{id}/{action}", post(admin_message_action))
        .route("/api/admin/ingredients/{id}/{action}", post(admin_ingredient_action))
        // tout le reste : uniquement les fichiers de l'appli listés dans FICHIERS_APP
        .fallback(get(fichier_app))
        .layer(middleware::from_fn_with_state(app.clone(), entetes_securite))
        .with_state(app)
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(TimeoutLayer::with_status_code(StatusCode::REQUEST_TIMEOUT, Duration::from_secs(20)));

    println!();
    println!("  Panki Popote   : http://localhost:{port}");
    println!("  Administration : http://localhost:{port}/admin   (jeton : {admin})");
    if proxy {
        println!("  Mode proxy : écoute sur 127.0.0.1 uniquement, IP lue dans X-Forwarded-For{}", if hsts { ", HSTS activé" } else { "" });
    }
    println!();
    axum::serve(ecoute, routes.into_make_service_with_connect_info::<SocketAddr>()).await.unwrap();
}

#[cfg(test)]
mod tests {
    #[test]
    fn foyer_fusion_par_cle() {
        use super::*;
        let mut e = json!({});
        let p1 = json!({"placard": {"riz": {"t": 10.0, "d": 0.5}, "oeufs": {"t": 10.0, "d": 6}}, "inconnu": {"x": {"t": 1.0, "d": 1}}});
        assert!(fusionner_foyer(&mut e, p1.as_object().unwrap()));
        assert!(e.get("inconnu").is_none());
        // plus ancien : ignoré ; plus récent : gagne ; suppression = null
        let p2 = json!({"placard": {"riz": {"t": 5.0, "d": 9}, "oeufs": {"t": 20.0, "d": null}}});
        assert!(fusionner_foyer(&mut e, p2.as_object().unwrap()));
        assert_eq!(e["placard"]["riz"]["d"], json!(0.5));
        assert_eq!(e["placard"]["oeufs"]["d"], Value::Null);
        assert!(!fusionner_foyer(&mut e, p2.as_object().unwrap()));
    }
    use super::sans_numero;
    #[test]
    fn numeros() {
        assert_eq!(sans_numero("1.Dans un mixeur"), "Dans un mixeur");
        assert_eq!(sans_numero("2. Versez"), "Versez");
        assert_eq!(sans_numero("3) Ajoutez"), "Ajoutez");
        assert_eq!(sans_numero("Étape 4 : cuire"), "cuire");
        assert_eq!(sans_numero("10 min de cuisson"), "10 min de cuisson");
        assert_eq!(sans_numero("Si vous n'avez pas"), "Si vous n'avez pas");
        assert_eq!(sans_numero("200 g de farine"), "200 g de farine");
    }
}
