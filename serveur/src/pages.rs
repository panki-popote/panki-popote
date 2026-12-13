//! Pages publiques pour les moteurs de recherche (une page par recette, des pages thématiques, sitemap, robots.txt)
//! et votes anonymes sur les recettes.
//!
//! Les recettes de base viennent de recettes.json (généré par outils/exporter_recettes.js depuis les fichiers de
//! l'appli) ; les recettes partagées validées viennent de la base.

use super::*;
use std::sync::OnceLock;

pub struct Publiques {
    pub recettes: Vec<Value>,
    pub ingredients: Map<String, Value>,
    pub genere: String,
}

pub fn charger_publiques(dossier: &std::path::Path) -> Publiques {
    let v: Value = std::fs::read_to_string(dossier.join("recettes.json"))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| json!({}));
    Publiques {
        recettes: v["recettes"].as_array().cloned().unwrap_or_default(),
        ingredients: v["ingredients"].as_object().cloned().unwrap_or_default(),
        genere: v["genere"].as_str().unwrap_or("").to_string(),
    }
}

fn url_base() -> &'static str {
    static U: OnceLock<String> = OnceLock::new();
    U.get_or_init(|| std::env::var("PANKI_URL").unwrap_or_else(|_| "https://panki-popote.fr".into()).trim_end_matches('/').to_string())
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

pub fn slugifier(s: &str) -> String {
    let mut out = String::new();
    for c in s.to_lowercase().chars() {
        let c = match c {
            'à' | 'â' | 'ä' | 'á' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' | 'í' => 'i',
            'ô' | 'ö' | 'ó' => 'o',
            'ù' | 'û' | 'ü' | 'ú' => 'u',
            'ç' => 'c',
            'œ' => {
                out.push_str("oe");
                continue;
            }
            c => c,
        };
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').chars().take(70).collect::<String>().trim_end_matches('-').to_string()
}

fn format_qte(q: f64, unite: &str) -> String {
    let fr = |x: f64| {
        let s = format!("{:.2}", (x * 100.0).round() / 100.0);
        s.trim_end_matches('0').trim_end_matches('.').replace('.', ",")
    };
    match unite {
        "kg" if q < 1.0 => format!("{} g", ((q * 100.0).round() * 10.0) as i64),
        "kg" => format!("{} kg", fr(q)),
        "L" if q < 1.0 => format!("{} cl", (q * 100.0).round() as i64),
        "L" => format!("{} L", fr(q)),
        _ => {
            let n = (q - 0.001).ceil() as i64;
            format!("{n} pièce{}", if n > 1 { "s" } else { "" })
        }
    }
}

const NOMS_CATEGORIES: &[(&str, &str)] = &[
    ("plat", "Plats du quotidien"),
    ("occasion", "Plats de fête"),
    ("entree", "Entrées et apéro"),
    ("pain", "Pains et viennoiseries"),
    ("dessert", "Desserts et douceurs"),
    ("sauce", "Sauces et condiments"),
    ("base", "Fait maison"),
];
const MOIS: &[&str] = &["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/// Recettes partagées validées, mises au même format que recettes.json
fn recettes_partagees(app: &App) -> Vec<Value> {
    let c = app.base();
    let mut st = c.prepare("SELECT id, donnees FROM recettes WHERE statut='validee' ORDER BY id").unwrap();
    let lignes: Vec<(i64, String)> = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().filter_map(|x| x.ok()).collect();
    let mut noms_db: HashMap<String, (String, String)> = HashMap::new();
    if let Ok(mut st) = c.prepare("SELECT donnees FROM ingredients") {
        for d in st.query_map([], |r| r.get::<_, String>(0)).unwrap().filter_map(|x| x.ok()) {
            if let Ok(v) = serde_json::from_str::<Value>(&d) {
                if let (Some(id), Some(nom)) = (v["id"].as_str(), v["nom"].as_str()) {
                    noms_db.insert(id.into(), (nom.into(), v["unite"].as_str().unwrap_or("kg").into()));
                }
            }
        }
    }
    let base = &app.publiques.ingredients;
    lignes
        .into_iter()
        .filter_map(|(id, d)| {
            let v: Value = serde_json::from_str(&d).ok()?;
            let r = &v["recette"];
            let nom = r["nom"].as_str()?.to_string();
            let mut locaux: HashMap<String, (String, String)> = HashMap::new();
            for i in v["ingredients"].as_array().into_iter().flatten() {
                if let (Some(iid), Some(n)) = (i["id"].as_str(), i["nom"].as_str()) {
                    locaux.insert(iid.into(), (n.into(), i["unite"].as_str().unwrap_or("kg").into()));
                }
            }
            let ingredients: Vec<Value> = r["ingr"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|l| {
                    let iid = l[0].as_str()?;
                    let q = l[1].as_f64()?;
                    let (n, u) = base
                        .get(iid)
                        .map(|b| (b[0].as_str().unwrap_or(iid).to_string(), b[1].as_str().unwrap_or("kg").to_string()))
                        .or_else(|| locaux.get(iid).cloned())
                        .or_else(|| noms_db.get(iid).cloned())?;
                    Some(json!(format!("{n} : {}", format_qte(q, &u))))
                })
                .collect();
            let etapes: Vec<Value> = r["etapes"].as_array().into_iter().flatten().filter_map(|e| e.as_str()).map(|e| json!(sans_numero(e))).collect();
            Some(json!({
                "id": format!("partage_{id}"), "slug": format!("partage-{id}-{}", slugifier(&nom)), "nom": nom,
                "categorie": r["categorie"].as_str().unwrap_or("plat"), "portions": r["portions"].as_f64().unwrap_or(4.0),
                "temps": r["temps"], "mois": r["mois"], "carnet": false, "regime": Value::Null, "ingredients": ingredients,
                "placard": [], "etapes": etapes, "note": "Recette partagée par un utilisateur de Panki Popote.", "nutrition": Value::Null, "partagee": true,
            }))
        })
        .collect()
}

fn toutes(app: &App) -> Vec<Value> {
    let mut v = app.publiques.recettes.clone();
    v.extend(recettes_partagees(app));
    v
}

/// id de recette connu (base ou partagée validée) ?
pub fn recette_existe(app: &App, id: &str) -> bool {
    if app.publiques.recettes.iter().any(|r| r["id"] == id) {
        return true;
    }
    if let Some(n) = id.strip_prefix("partage_").and_then(|n| n.parse::<i64>().ok()) {
        return app.base().query_row("SELECT 1 FROM recettes WHERE id=?1 AND statut='validee'", [n], |_| Ok(())).is_ok();
    }
    false
}

// ---------------------------------------------------------------- votes
pub const GOUTS: &[&str] = &["Pas bon", "Bon", "Très bon"];
pub const DIFFICULTES: &[&str] = &["Facile", "Moyen", "Difficile"];
pub const REMARQUES: &[(&str, &str)] = &[("gras", "Trop gras"), ("sale", "Trop salé"), ("fade", "Fade"), ("long", "Trop long"), ("complexe", "Trop complexe")];
const VOTES_PAR_HEURE: usize = 120;

pub fn creer_table_votes(c: &Connection) {
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS votes (
            recette TEXT NOT NULL, votant TEXT NOT NULL, gout INTEGER NOT NULL, difficulte INTEGER NOT NULL,
            remarques TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (recette, votant));",
    )
    .unwrap();
}

/// Résumé des votes : { id: { n, gout: [pas bon, bon, très bon], difficulte: [facile, moyen, difficile], remarques: {cle: n} } }
fn resume_votes(app: &App) -> Map<String, Value> {
    let c = app.base();
    let mut st = c.prepare("SELECT recette, gout, difficulte, remarques FROM votes").unwrap();
    let mut out: Map<String, Value> = Map::new();
    let lignes = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?))).unwrap();
    for (id, g, d, rem) in lignes.filter_map(|x| x.ok()) {
        let e = out.entry(id).or_insert_with(|| json!({ "n": 0, "gout": [0, 0, 0], "difficulte": [0, 0, 0], "remarques": {} }));
        e["n"] = json!(e["n"].as_i64().unwrap_or(0) + 1);
        if (1..=3).contains(&g) {
            let k = (g - 1) as usize;
            e["gout"][k] = json!(e["gout"][k].as_i64().unwrap_or(0) + 1);
        }
        if (1..=3).contains(&d) {
            let k = (d - 1) as usize;
            e["difficulte"][k] = json!(e["difficulte"][k].as_i64().unwrap_or(0) + 1);
        }
        for r in rem.split(',').filter(|r| !r.is_empty()) {
            let n = e["remarques"][r].as_i64().unwrap_or(0) + 1;
            e["remarques"][r] = json!(n);
        }
    }
    out
}

pub async fn lire_votes(State(app): State<S>) -> Response {
    ([(header::CACHE_CONTROL, "no-cache")], Json(json!({ "votes": resume_votes(&app) }))).into_response()
}

pub async fn voter(State(app): State<S>, ConnectInfo(adr): ConnectInfo<SocketAddr>, h: HeaderMap, Path(id): Path<String>, Json(corps): Json<Value>) -> Response {
    let votant = corps["votant"].as_str().unwrap_or("");
    if votant.len() != 32 || !votant.chars().all(|c| c.is_ascii_hexdigit()) {
        return erreur(StatusCode::BAD_REQUEST, "votant invalide");
    }
    if id.len() > 100 || !recette_existe(&app, &id) {
        return erreur(StatusCode::NOT_FOUND, "recette inconnue");
    }
    if !limite_autorisee(&app, format!("vote:{}", ip_client(&app, &h, adr)), VOTES_PAR_HEURE) {
        return erreur(StatusCode::TOO_MANY_REQUESTS, "trop de votes, réessaie plus tard");
    }
    let g = corps["gout"].as_i64().unwrap_or(0).clamp(0, 3);
    let d = corps["difficulte"].as_i64().unwrap_or(0).clamp(0, 3);
    let rem: Vec<&str> = corps["remarques"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| x.as_str())
        .filter(|x| REMARQUES.iter().any(|(k, _)| k == x))
        .collect();
    let c = app.base();
    let cle = empreinte(votant);
    if g == 0 && d == 0 && rem.is_empty() {
        c.execute("DELETE FROM votes WHERE recette=?1 AND votant=?2", params![id, cle]).unwrap();
    } else {
        c.execute(
            "INSERT INTO votes (recette, votant, gout, difficulte, remarques, t) VALUES (?1,?2,?3,?4,?5,?6)
             ON CONFLICT(recette, votant) DO UPDATE SET gout=excluded.gout, difficulte=excluded.difficulte, remarques=excluded.remarques, t=excluded.t",
            params![id, cle, g, d, rem.join(","), maintenant() as i64],
        )
        .unwrap();
    }
    drop(c);
    let r = resume_votes(&app).remove(&id).unwrap_or(Value::Null);
    Json(json!({ "ok": true, "resume": r })).into_response()
}

// ---------------------------------------------------------------- pages
fn page(titre: &str, description: &str, chemin: &str, corps: &str, jsonld: Option<Value>) -> Response {
    let base = url_base();
    let ld = jsonld.map(|v| format!("<script type=\"application/ld+json\">{}</script>", v.to_string().replace("</", "<\\/"))).unwrap_or_default();
    let html = format!(
        r##"<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t}</title><meta name="description" content="{d}"><link rel="canonical" href="{base}{chemin}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Panki Popote"><meta property="og:locale" content="fr_FR">
<meta property="og:title" content="{t}"><meta property="og:description" content="{d}"><meta property="og:url" content="{base}{chemin}">
<meta property="og:image" content="{base}/partage.png"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#3f7d3a"><link rel="icon" href="/icon.svg" type="image/svg+xml">{ld}
<style>
body{{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f7f3ea;color:#2b2b2b;line-height:1.55}}
header{{background:#3f7d3a;color:#fff;padding:12px 18px;display:flex;align-items:center;gap:12px}}
header a{{color:#fff;text-decoration:none;font-weight:700;font-size:1.2rem;display:flex;align-items:center;gap:10px}}
header img{{width:40px;height:40px;border-radius:10px;background:#fff}}
main{{max-width:760px;margin:0 auto;padding:16px}}
.carte{{background:#fff;border-radius:14px;padding:16px 18px;margin:14px 0;box-shadow:0 1px 3px rgba(0,0,0,.08)}}
h1{{font-size:1.6rem;line-height:1.25;margin:8px 0}} h2{{font-size:1.15rem;color:#3f7d3a;margin:0 0 8px}}
a{{color:#3f7d3a}} .fil{{font-size:.88rem;color:#777}} .meta{{color:#666;font-size:.95rem}}
.badge{{display:inline-block;background:#e6f0e3;color:#2f5f2b;border-radius:99px;padding:1px 10px;font-size:.82rem;margin-right:4px}}
.cta{{display:inline-block;background:#3f7d3a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:99px;font-weight:600;margin:6px 0}}
ol li,ul li{{margin-bottom:6px}} table{{border-collapse:collapse;width:100%;max-width:380px}} td,th{{padding:3px 0;border-bottom:1px solid #eee;text-align:left}} td{{text-align:right}}
.liste{{columns:2;column-gap:24px}} .liste li{{break-inside:avoid}} @media(max-width:560px){{.liste{{columns:1}}}}
footer{{text-align:center;color:#888;font-size:.85rem;padding:20px}}
</style></head><body>
<header><a href="/"><img src="/icon-192.png" alt="" width="40" height="40">Panki Popote</a></header>
<main>{corps}</main>
<footer>Panki Popote — menus de la semaine, bio ou pas, à petit prix · <a href="/recettes">Toutes les recettes</a> · gratuit et libre</footer>
</body></html>"##,
        t = esc(titre),
        d = esc(description),
    );
    ([(header::CONTENT_TYPE, "text/html; charset=utf-8"), (header::CACHE_CONTROL, "public, max-age=600")], html).into_response()
}

fn nom_categorie(c: &str) -> &'static str {
    NOMS_CATEGORIES.iter().find(|(k, _)| *k == c).map(|(_, n)| *n).unwrap_or("Recettes")
}

fn badge_regime(r: &Value) -> &'static str {
    match r["regime"].as_str() {
        Some("vegan") => "<span class=\"badge\">vegan</span>",
        Some("vege") => "<span class=\"badge\">végétarien</span>",
        _ => "",
    }
}

fn html_votes(v: Option<&Value>) -> String {
    let Some(v) = v else { return String::new() };
    let n = v["n"].as_i64().unwrap_or(0);
    if n == 0 {
        return String::new();
    }
    let mut morceaux = vec![];
    let g: Vec<i64> = (0..3).map(|k| v["gout"][k].as_i64().unwrap_or(0)).collect();
    for (k, emo) in [(2, "😋"), (1, "🙂"), (0, "😕")] {
        if g[k] > 0 {
            morceaux.push(format!("{emo} {} {}", GOUTS[k].to_lowercase(), g[k]));
        }
    }
    let d: Vec<i64> = (0..3).map(|k| v["difficulte"][k].as_i64().unwrap_or(0)).collect();
    if let Some((k, _)) = d.iter().enumerate().filter(|(_, x)| **x > 0).max_by_key(|(_, x)| **x) {
        morceaux.push(format!("jugée {} par la plupart", DIFFICULTES[k].to_lowercase()));
    }
    for (cle, nom) in REMARQUES {
        if let Some(x) = v["remarques"][*cle].as_i64().filter(|x| *x > 0) {
            morceaux.push(format!("{} ({x})", nom.to_lowercase()));
        }
    }
    format!("<p class=\"meta\">👥 {n} avis : {}</p>", morceaux.join(" · "))
}

pub async fn page_recette(State(app): State<S>, Path(slug): Path<String>) -> Response {
    let tout = toutes(&app);
    let Some(r) = tout.iter().find(|r| r["slug"] == slug.as_str()) else {
        return page("Recette introuvable — Panki Popote", "Cette recette n'existe pas ou plus.", "/recettes",
            "<div class=\"carte\"><h1>Recette introuvable</h1><p><a href=\"/recettes\">Voir toutes les recettes</a></p></div>", None);
    };
    let nom = r["nom"].as_str().unwrap_or("");
    let id = r["id"].as_str().unwrap_or("");
    let cat = r["categorie"].as_str().unwrap_or("plat");
    let portions = r["portions"].as_f64();
    let temps = r["temps"].as_f64().filter(|t| *t > 0.0);
    let votes = resume_votes(&app);
    let v = votes.get(id);
    let liste = |cle: &str| -> Vec<String> { r[cle].as_array().into_iter().flatten().filter_map(|x| x.as_str()).map(String::from).collect() };
    let (ingredients, placard, etapes) = (liste("ingredients"), liste("placard"), liste("etapes"));
    let n = &r["nutrition"];

    let mut desc = format!("Recette : {nom}");
    if let Some(p) = portions {
        desc += &format!(" pour {p} personnes");
    }
    if let Some(t) = temps {
        desc += &format!(", prête en {t} min");
    }
    desc += ". Ingrédients, étapes";
    if n.is_object() {
        desc += &format!(", {} kcal par portion", n["kcal"]);
    }
    desc += " — à ajouter à ton menu de la semaine avec la liste de courses et le coût estimé, sur Panki Popote.";

    let mut meta = vec![];
    if let Some(p) = portions {
        meta.push(format!("👥 {p} personnes"));
    }
    if let Some(t) = temps {
        meta.push(format!("⏱ {t} min"));
    }
    let mut corps = format!(
        "<p class=\"fil\"><a href=\"/recettes\">Recettes</a> › <a href=\"/recettes/{}\">{}</a></p><div class=\"carte\"><h1>{}</h1><p class=\"meta\">{} {}{}{}</p>{}",
        theme_de_categorie(cat),
        nom_categorie(cat),
        esc(nom),
        meta.join(" · "),
        badge_regime(r),
        if r["carnet"].as_bool() == Some(true) { "<span class=\"badge\">carnet de grand-mère</span>" } else { "" },
        if r["partagee"].as_bool() == Some(true) { "<span class=\"badge\">partagée par la communauté</span>" } else { "" },
        html_votes(v)
    );
    corps += &format!(
        "<p><a class=\"cta\" href=\"/#recette={}\">🧺 Ouvrir dans l'appli : menu, courses et prix</a></p></div>",
        esc(id)
    );
    corps += &format!("<div class=\"carte\"><h2>Ingrédients</h2><ul class=\"liste\">{}</ul>", ingredients.iter().map(|i| format!("<li>{}</li>", esc(i))).collect::<String>());
    if !placard.is_empty() {
        corps += &format!("<p class=\"meta\"><strong>Du placard :</strong> {}</p>", esc(&placard.join(" · ")));
    }
    corps += "</div>";
    if !etapes.is_empty() {
        corps += &format!("<div class=\"carte\"><h2>Préparation</h2><ol>{}</ol>", etapes.iter().map(|e| format!("<li>{}</li>", esc(e))).collect::<String>());
        if let Some(note) = r["note"].as_str().filter(|x| !x.is_empty()) {
            corps += &format!("<p class=\"meta\">{}</p>", esc(note));
        }
        corps += "</div>";
    }
    if n.is_object() {
        let ligne = |t: &str, k: &str, u: &str| format!("<tr><th>{t}</th><td>{} {u}</td></tr>", n[k].to_string().replace('.', ","));
        corps += &format!(
            "<div class=\"carte\"><h2>Valeurs nutritionnelles (estimation par portion)</h2><table>{}{}{}{}{}{}{}{}</table><p class=\"meta\">D'après la table Ciqual de l'Anses, hors ingrédients du placard.</p></div>",
            ligne("Énergie", "kcal", "kcal"), ligne("Protéines", "proteines", "g"), ligne("Glucides", "glucides", "g"), ligne("dont sucres", "sucres", "g"),
            ligne("Lipides", "lipides", "g"), ligne("dont graisses saturées", "satures", "g"), ligne("Fibres", "fibres", "g"), ligne("Sel", "sel", "g")
        );
    }
    // maillage interne : autres recettes de la même catégorie
    let autres: Vec<&Value> = tout.iter().filter(|x| x["categorie"] == cat && x["slug"] != slug.as_str()).take(8).collect();
    if !autres.is_empty() {
        corps += &format!(
            "<div class=\"carte\"><h2>Dans la même catégorie</h2><ul class=\"liste\">{}</ul></div>",
            autres.iter().map(|x| format!("<li><a href=\"/recette/{}\">{}</a></li>", esc(x["slug"].as_str().unwrap_or("")), esc(x["nom"].as_str().unwrap_or("")))).collect::<String>()
        );
    }

    // données structurées schema.org/Recipe
    let mut ld = json!({
        "@context": "https://schema.org", "@type": "Recipe", "name": nom, "description": desc,
        "image": [format!("{}/partage.png", url_base())],
        "author": { "@type": "Organization", "name": if r["carnet"].as_bool() == Some(true) { "Carnet de grand-mère (Panki Popote)" } else { "Panki Popote" } },
        "recipeCategory": nom_categorie(cat), "recipeCuisine": "Française", "recipeIngredient": ingredients,
        "recipeInstructions": etapes.iter().map(|e| json!({ "@type": "HowToStep", "text": e })).collect::<Vec<_>>(),
        "url": format!("{}/recette/{slug}", url_base()),
    });
    if let Some(p) = portions {
        ld["recipeYield"] = json!(format!("{p} portions"));
    }
    if let Some(t) = temps {
        ld["totalTime"] = json!(format!("PT{}M", t as i64));
    }
    match r["regime"].as_str() {
        Some("vegan") => ld["suitableForDiet"] = json!("https://schema.org/VeganDiet"),
        Some("vege") => ld["suitableForDiet"] = json!("https://schema.org/VegetarianDiet"),
        _ => {}
    }
    if n.is_object() {
        ld["nutrition"] = json!({ "@type": "NutritionInformation", "calories": format!("{} kcal", n["kcal"]),
            "proteinContent": format!("{} g", n["proteines"]), "carbohydrateContent": format!("{} g", n["glucides"]), "sugarContent": format!("{} g", n["sucres"]),
            "fatContent": format!("{} g", n["lipides"]), "saturatedFatContent": format!("{} g", n["satures"]), "fiberContent": format!("{} g", n["fibres"]),
            "sodiumContent": format!("{:.0} mg", n["sel"].as_f64().unwrap_or(0.0) * 400.0) });
    }
    if let Some(v) = v {
        let g: Vec<i64> = (0..3).map(|k| v["gout"][k].as_i64().unwrap_or(0)).collect();
        let total: i64 = g.iter().sum();
        if total >= 3 {
            let note = (g[0] as f64 * 1.0 + g[1] as f64 * 3.5 + g[2] as f64 * 5.0) / total as f64;
            ld["aggregateRating"] = json!({ "@type": "AggregateRating", "ratingValue": format!("{:.1}", note), "ratingCount": total, "bestRating": "5", "worstRating": "1" });
        }
    }
    page(&format!("{nom} — recette | Panki Popote"), &desc, &format!("/recette/{slug}"), &corps, Some(ld))
}

// ---------------------------------------------------------------- pages thématiques
struct Theme {
    slug: &'static str,
    titre: &'static str,
    intro: &'static str,
}
const THEMES: &[Theme] = &[
    Theme { slug: "plats-du-quotidien", titre: "Plats du quotidien pas chers", intro: "Des plats simples et économiques pour les repas de la semaine." },
    Theme { slug: "vegetariennes", titre: "Recettes végétariennes économiques", intro: "Des plats sans viande ni poisson, souvent les moins chers de la semaine." },
    Theme { slug: "vegan", titre: "Recettes vegan simples", intro: "Des recettes 100 % végétales, sans produits animaux." },
    Theme { slug: "de-saison", titre: "Recettes de saison", intro: "Les recettes qui se cuisinent ce mois-ci, avec des légumes de saison." },
    Theme { slug: "carnet-de-grand-mere", titre: "Le carnet de grand-mère", intro: "Des recettes de famille recopiées d'un vieux carnet manuscrit." },
    Theme { slug: "plats-de-fete", titre: "Plats de fête", intro: "Pour les grandes tablées et les jours de fête." },
    Theme { slug: "entrees", titre: "Entrées et apéro", intro: "Pour commencer le repas ou grignoter entre amis." },
    Theme { slug: "desserts", titre: "Desserts et douceurs maison", intro: "Gâteaux, biscuits et douceurs faits maison." },
    Theme { slug: "pains", titre: "Pains et viennoiseries maison", intro: "Brioches, pains et viennoiseries à faire soi-même." },
    Theme { slug: "sauces", titre: "Sauces et condiments maison", intro: "Sauces, beurres et condiments pour accompagner les plats." },
    Theme { slug: "fait-maison", titre: "Bases faites maison", intro: "Les bases à préparer soi-même pour dépenser moins." },
];
fn theme_de_categorie(c: &str) -> &'static str {
    match c {
        "occasion" => "plats-de-fete",
        "entree" => "entrees",
        "dessert" => "desserts",
        "pain" => "pains",
        "sauce" => "sauces",
        "base" => "fait-maison",
        _ => "plats-du-quotidien",
    }
}
fn mois_actuel() -> i64 {
    // mois courant (1-12), calculé depuis l'horloge (UTC)
    let jours = (maintenant() / 86400) as i64;
    let (mut a, mut j) = (1970, jours);
    loop {
        let n = if (a % 4 == 0 && a % 100 != 0) || a % 400 == 0 { 366 } else { 365 };
        if j < n {
            break;
        }
        j -= n;
        a += 1;
    }
    let bis = (a % 4 == 0 && a % 100 != 0) || a % 400 == 0;
    let longueurs = [31, if bis { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let mut m = 0;
    while j >= longueurs[m] {
        j -= longueurs[m];
        m += 1;
    }
    m as i64 + 1
}
fn dans_theme(t: &str, r: &Value) -> bool {
    let cat = r["categorie"].as_str().unwrap_or("plat");
    match t {
        "vegetariennes" => matches!(r["regime"].as_str(), Some("vege") | Some("vegan")),
        "vegan" => r["regime"].as_str() == Some("vegan"),
        "de-saison" => {
            let m = mois_actuel();
            let mois = r["mois"].as_array();
            cat == "plat" && mois.map(|l| l.len() < 12 && l.iter().any(|x| x.as_i64() == Some(m))).unwrap_or(false)
        }
        "carnet-de-grand-mere" => r["carnet"].as_bool() == Some(true),
        autre => theme_de_categorie(cat) == autre,
    }
}
fn liens(recettes: &[&Value]) -> String {
    format!(
        "<ul class=\"liste\">{}</ul>",
        recettes
            .iter()
            .map(|r| format!("<li><a href=\"/recette/{}\">{}</a>{}</li>", esc(r["slug"].as_str().unwrap_or("")), esc(r["nom"].as_str().unwrap_or("")),
                r["temps"].as_f64().filter(|t| *t > 0.0).map(|t| format!(" <span class=\"meta\">· {t} min</span>")).unwrap_or_default()))
            .collect::<String>()
    )
}
fn liens_themes() -> String {
    THEMES.iter().map(|t| format!("<a class=\"badge\" href=\"/recettes/{}\">{}</a> ", t.slug, t.titre)).collect()
}

pub async fn page_index(State(app): State<S>) -> Response {
    let tout = toutes(&app);
    let mut corps = format!(
        "<div class=\"carte\"><h1>Toutes les recettes</h1><p>{} recettes simples et économiques, avec leurs valeurs nutritionnelles. Dans l'appli, elles composent ton menu de la semaine, avec la liste de courses et le coût estimé, en bio ou pas.</p><p>{}</p><p><a class=\"cta\" href=\"/\">🧺 Composer mon menu de la semaine</a></p></div>",
        tout.len(),
        liens_themes()
    );
    for (cle, nom) in NOMS_CATEGORIES {
        let l: Vec<&Value> = tout.iter().filter(|r| r["categorie"] == *cle).collect();
        if !l.is_empty() {
            corps += &format!("<div class=\"carte\"><h2><a href=\"/recettes/{}\">{nom}</a> ({})</h2>{}</div>", theme_de_categorie(cle), l.len(), liens(&l));
        }
    }
    page("Toutes les recettes économiques — Panki Popote", "Recettes simples et pas chères pour composer ses menus de la semaine : plats du quotidien, végétariens, de saison, desserts maison et carnet de grand-mère.", "/recettes", &corps, None)
}

pub async fn page_theme(State(app): State<S>, Path(t): Path<String>) -> Response {
    let Some(theme) = THEMES.iter().find(|x| x.slug == t) else {
        return page("Page introuvable — Panki Popote", "", "/recettes", "<div class=\"carte\"><h1>Page introuvable</h1><p><a href=\"/recettes\">Toutes les recettes</a></p></div>", None);
    };
    let tout = toutes(&app);
    let l: Vec<&Value> = tout.iter().filter(|r| dans_theme(theme.slug, r)).collect();
    let titre = if theme.slug == "de-saison" { format!("Recettes de saison en {}", MOIS[(mois_actuel() - 1) as usize]) } else { theme.titre.to_string() };
    let corps = format!(
        "<p class=\"fil\"><a href=\"/recettes\">Recettes</a> › {t}</p><div class=\"carte\"><h1>{t}</h1><p>{}</p><p><a class=\"cta\" href=\"/\">🧺 Composer mon menu de la semaine</a></p></div><div class=\"carte\"><h2>{} recettes</h2>{}</div><div class=\"carte\"><h2>Autres idées</h2><p>{}</p></div>",
        theme.intro,
        l.len(),
        liens(&l),
        liens_themes(),
        t = esc(&titre)
    );
    page(&format!("{titre} — Panki Popote"), &format!("{} {} recettes avec liste de courses et coût estimé.", theme.intro, l.len()), &format!("/recettes/{}", theme.slug), &corps, None)
}

pub async fn sitemap(State(app): State<S>) -> Response {
    let base = url_base();
    let date = &app.publiques.genere;
    let mut x = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
    let mut url = |chemin: &str| x += &format!("<url><loc>{base}{chemin}</loc>{}</url>\n", if date.is_empty() { String::new() } else { format!("<lastmod>{date}</lastmod>") });
    url("/");
    url("/recettes");
    for t in THEMES {
        url(&format!("/recettes/{}", t.slug));
    }
    for r in toutes(&app) {
        url(&format!("/recette/{}", r["slug"].as_str().unwrap_or("")));
    }
    x += "</urlset>\n";
    ([(header::CONTENT_TYPE, "application/xml; charset=utf-8"), (header::CACHE_CONTROL, "public, max-age=3600")], x).into_response()
}

pub async fn robots() -> Response {
    let t = format!("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: {}/sitemap.xml\n", url_base());
    ([(header::CONTENT_TYPE, "text/plain; charset=utf-8")], t).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn slugs_et_quantites() {
        assert_eq!(slugifier("Côtes d'agneau à la gremolata"), "cotes-d-agneau-a-la-gremolata");
        assert_eq!(slugifier("Bœuf  bourguignon !"), "boeuf-bourguignon");
        assert_eq!(format_qte(0.25, "kg"), "250 g");
        assert_eq!(format_qte(1.5, "kg"), "1,5 kg");
        assert_eq!(format_qte(0.4, "L"), "40 cl");
        assert_eq!(format_qte(2.0, "pièce"), "2 pièces");
    }
}
