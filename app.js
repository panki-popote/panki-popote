// Panki Popote — application de menus de la semaine (bio / conventionnel / mixte)
"use strict";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const NOMS_MOIS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const MOIS_COURTS = ["janv","févr","mars","avr","mai","juin","juil","août","sept","oct","nov","déc"];
const RAYONS = ["Fruits et légumes","Boucherie","Poissonnerie","Frais","Épicerie","Boulangerie","Surgelés","Autre"];
const CATEGORIES = {
  plat: "Plats du quotidien", occasion: "Plats de fête", entree: "Entrées et apéro",
  pain: "Pains et viennoiseries", dessert: "Desserts et douceurs", sauce: "Sauces et condiments", base: "Fait maison",
};
const categorie = r => r.categorie || "plat";
const MODES = {
  conv:   { nom: "Conventionnel", aide: "Tout en conventionnel : le moins cher." },
  bio:    { nom: "Tout bio", aide: "Tous les ingrédients en bio." },
  mixte:  { nom: "Mixte", aide: "Tu choisis ingrédient par ingrédient (dans l'onglet Courses)." },
  budget: { nom: "Budget d'abord", aide: "Le maximum de bio qui rentre dans ton budget, en commençant par les produits où le bio compte le plus (œufs, fruits, légumes, poulet…)." },
};

// ---------- Stockage local ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem("panki." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("panki." + k, JSON.stringify(v)); } catch (e) {} },
};

const state = {
  reglages: Object.assign(
    { personnes: 4, jours: 7, repas: ["soir"], budget: 60, mode: "budget", mois: new Date().getMonth() + 1,
      regime: "omni", sansPorc: false, casher: false, maxCarnes: 3, accueilFait: false },
    LS.get("reglages", {})
  ),
  gouts: LS.get("gouts", {}),            // id ingrédient -> 1 (j'aime) | -1 (je n'en veux pas)
  bioChoisis: new Set(LS.get("bioChoisis", ["oeufs", "pommes_de_terre", "carottes", "tomates", "salade", "pommes", "epinards", "poulet"])),
  prix: LS.get("prix", {}),
  mesIngredients: LS.get("mesIngredients", []),
  mesRecettes: LS.get("mesRecettes", []),
  plan: LS.get("plan", null),
  achetes: new Set(LS.get("achetes", [])),
  placard: LS.get("placard", {}),        // id ingrédient -> quantité (dans l'unité de l'ingrédient)
  semaines: LS.get("semaines", []),      // semaines enregistrées
  debut: LS.get("debut", null),          // date (AAAA-MM-JJ) du premier jour du menu
  portions: LS.get("portions", {}),      // portion mangée par repas (personnel, jamais partagé) : "début|jour|moment" -> facteur
  foyer: LS.get("foyer", null),
  avis: LS.get("avis", {}),              // ton avis sur les recettes : { id: { gout, difficulte, remarques, perso } }
  votes: LS.get("votes", {}),            // avis de la communauté (résumé reçu du serveur)
  votant: LS.get("votant", null),        // identifiant anonyme de vote (le serveur n'en garde que l'empreinte)          // foyer partagé : { code, version, horo, inst, attente }
  recherche: "",
  // serveur Panki Popote : même adresse que l'appli quand elle est servie en http
  serveur: LS.get("serveur", location.protocol.startsWith("http") ? location.origin : ""),
  partagees: LS.get("partagees", { recettes: [], ingredients: [] }),
  prixServeur: LS.get("prixServeur", null),
  envois: LS.get("envois", {}),          // id recette maison -> { id serveur, date }
  proposes: LS.get("proposes", []),     // ingrédients maison proposés à la communauté (en attente de validation)
  regions: LS.get("regions", []),
  etatServeur: "",
};
if (!state.reglages.region) state.reglages.region = "france";
if (!state.reglages.echelle) state.reglages.echelle = "france";   // "5".."100" (km) | "region" | "france"
// state.reglages.zone = { label, lat, lon, cp } : ville choisie ou position
if (state.reglages.vegeSeulement) { state.reglages.regime = "vege"; delete state.reglages.vegeSeulement; }

function sauver() {
  LS.set("reglages", state.reglages);
  LS.set("bioChoisis", [...state.bioChoisis]);
  LS.set("gouts", state.gouts);
  LS.set("prix", state.prix);
  LS.set("mesIngredients", state.mesIngredients);
  LS.set("mesRecettes", state.mesRecettes);
  LS.set("plan", state.plan);
  LS.set("achetes", [...state.achetes]);
  LS.set("placard", state.placard);
  LS.set("semaines", state.semaines);
  LS.set("debut", state.debut);
  LS.set("portions", state.portions);
  LS.set("avis", state.avis);
  LS.set("votes", state.votes);
  noterChangementsFoyer();
  LS.set("foyer", state.foyer);
  LS.set("serveur", state.serveur);
  LS.set("partagees", state.partagees);
  LS.set("prixServeur", state.prixServeur);
  LS.set("envois", state.envois);
  LS.set("proposes", state.proposes);
  LS.set("regions", state.regions);
}

// ---------- Outils ----------
const URL_OP = "https://prices.openfoodfacts.org";
const LIEN_OP = `<a href="${URL_OP}" target="_blank" rel="noopener">Open Prices</a>`;
const LIEN_OFF = `<a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const euros = n => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const $ = sel => document.querySelector(sel);
const melanger = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const slug = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

function formatQte(q, unite) {
  if (unite === "kg") return q < 1 ? Math.round(q * 1000 / 10) * 10 + " g" : (Math.round(q * 100) / 100).toLocaleString("fr-FR") + " kg";
  if (unite === "L") return q < 1 ? Math.round(q * 100) + " cl" : (Math.round(q * 100) / 100).toLocaleString("fr-FR") + " L";
  const n = Math.ceil(q - 0.001);
  return n + (n > 1 ? " pièces" : " pièce");
}

// ---------- Dates du menu ----------
const isoJour = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dateDe = iso => { const [a, m, j] = iso.split("-").map(Number); return new Date(a, m - 1, j); };
const plusJours = (iso, n) => { const d = dateDe(iso); d.setDate(d.getDate() + n); return isoJour(d); };
// lundi de la semaine en cours jusqu'au mercredi, sinon lundi suivant
function lundiConseille() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() + (dow <= 2 ? -dow : 7 - dow));
  return isoJour(d);
}
function debutMenu() { if (!state.debut) state.debut = lundiConseille(); return state.debut; }
const dateCourte = iso => { const d = dateDe(iso); return `${d.getDate()} ${MOIS_COURTS[d.getMonth()]}.`.replace("mai.", "mai").replace("juin.", "juin").replace("août.", "août").replace("mars.", "mars"); };
function libelleJour(j, debut = debutMenu()) {
  const d = dateDe(plusJours(debut, j));
  return `${JOURS[(d.getDay() + 6) % 7]} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`.replace(/(janv|févr|avr|juil|sept|oct|nov|déc)$/, "$1.");
}

// ---------- Données ----------
function ingredients() {
  const m = new Map();
  const partages = state.partagees.ingredients.filter(i => !INGREDIENTS.some(b => b.id === i.id) && !state.mesIngredients.some(b => b.id === i.id));
  for (const i of [...INGREDIENTS, ...state.mesIngredients, ...partages]) {
    // priorité : prix corrigé à la main > serveur Panki Popote > Open Prices (navigateur ou script) > estimation
    const p = state.prix[i.id] || {};
    const manuel = p.source === "toi" || (p.source == null && (p.conv != null || p.bio != null));
    const srv = (state.prixServeur && state.prixServeur.prix[i.id]) || {};
    const op = (typeof PRIX_OPENPRICES !== "undefined" && PRIX_OPENPRICES.prix[i.id]) || {};
    const loc = manuel ? {} : p;
    const pick = k => (manuel ? p[k] : undefined) ?? srv[k] ?? loc[k] ?? op[k] ?? i[k];
    const viaOP = srv.conv != null || srv.bio != null || loc.conv != null || loc.bio != null || op.conv != null || op.bio != null;
    m.set(i.id, Object.assign({}, i, {
      conv: pick("conv"), bio: pick("bio"),
      source: manuel ? "toi" : (viaOP ? "openprices" : "estimation"),
      releves: (!manuel && (srv.releves || loc.releves || op.releves)) || null,
      echelle: srv.echelle || null,
      perso: state.mesIngredients.includes(i), partage: partages.includes(i) }));
  }
  return m;
}
function recettes() {
  const miennes = new Set(Object.values(state.envois).map(e => e.id)); // évite les doublons avec mes propres partages
  return [...RECETTES.map(r => Object.assign({ perso: false }, r)),
          ...state.mesRecettes.map(r => Object.assign({ perso: true }, r)),
          ...state.partagees.recettes.filter(r => !miennes.has(r.id)).map(r => Object.assign({ perso: false, partagee: true }, r))];
}
function recette(id) { return recettes().find(r => r.id === id); }

function besoinsRecette(r, besoins = new Map()) {
  const f = state.reglages.personnes / r.portions;
  for (const [id, q] of r.ingr) besoins.set(id, (besoins.get(id) || 0) + q * f);
  return besoins;
}
function besoinsPlan(plan) {
  const b = new Map();
  for (const slot of plan || []) { const r = recette(slot.recette); if (r) besoinsRecette(r, b); }
  return b;
}
function cout(besoins, bioSet, ing = ingredients()) {
  let t = 0;
  for (const [id, q] of besoins) { const i = ing.get(id); if (i) t += q * (bioSet.has(id) ? i.bio : i.conv); }
  return t;
}
const tousIds = besoins => new Set(besoins.keys());

// Ensemble des ingrédients achetés en bio, selon le mode choisi
function bioEffectif(besoins, mode = state.reglages.mode) {
  if (mode === "conv") return new Set();
  if (mode === "bio") return tousIds(besoins);
  if (mode === "mixte") return new Set([...besoins.keys()].filter(id => state.bioChoisis.has(id)));
  // budget d'abord
  const ing = ingredients();
  let total = cout(besoins, new Set(), ing);
  const choix = new Set();
  const candidats = [...besoins.entries()]
    .map(([id, q]) => { const i = ing.get(id); return { id, prio: i ? i.prio : 1, surcout: i ? q * (i.bio - i.conv) : 0 }; })
    .sort((a, b) => b.prio - a.prio || a.surcout - b.surcout);
  for (const c of candidats) {
    if (total + c.surcout <= state.reglages.budget) { choix.add(c.id); total += c.surcout; }
  }
  return choix;
}

// ---------- Régimes et goûts ----------
const REGIMES = {
  omni:   { nom: "Je mange de tout", aide: "Viande, poisson, végétarien : tout est proposé." },
  flexi:  { nom: "Flexitarien", aide: "Surtout végétarien, avec un nombre limité de repas avec viande ou poisson." },
  pesce:  { nom: "Pescétarien", aide: "Pas de viande, mais du poisson." },
  vege:   { nom: "Végétarien", aide: "Ni viande ni poisson. Œufs et produits laitiers acceptés." },
  vegan:  { nom: "Vegan", aide: "Aucun produit d'origine animale." },
};
const TYPES_NOMS = { vegetal: "végétal", oeuf: "œuf", laitier: "laitier", poisson: "poisson", viande: "viande", porc: "porc" };
function typesRecette(r, ing = ingredients()) {
  return new Set(r.ingr.map(([id]) => (ing.get(id) || {}).type || "inconnu"));
}
// vegan | vege | pesce | carne
function regimeRecette(r, ing) {
  const t = typesRecette(r, ing);
  if (t.has("viande") || t.has("porc")) return "carne";
  if (t.has("poisson")) return "pesce";
  if (t.has("inconnu")) return "vege-?";
  return [...t].every(x => x === "vegetal") ? "vegan" : "vege";
}
const estCarnee = (r, ing) => ["carne", "pesce"].includes(regimeRecette(r, ing));
function compatible(r, ing = ingredients()) {
  const R = state.reglages, t = typesRecette(r, ing), reg = regimeRecette(r, ing);
  if (R.regime === "vegan" && reg !== "vegan") return false;
  if (R.regime === "vege" && !["vegan", "vege"].includes(reg)) return false;
  if (R.regime === "pesce" && reg === "carne") return false;
  if ((R.sansPorc || R.casher) && t.has("porc")) return false;
  if (R.casher && t.has("viande") && t.has("laitier")) return false; // pas de viande avec du lait
  if (r.ingr.some(([id]) => state.gouts[id] === -1)) return false;
  return true;
}
function badgesRegime(r) {
  if (!r.ingr || !r.ingr.length) return r.carnet ? '<span class="badge carnet">carnet</span>' : "";
  const reg = regimeRecette(r);
  const carnet = r.carnet ? '<span class="badge carnet">carnet</span>' : "";
  return carnet + (reg === "vegan" ? '<span class="badge vegan">vegan</span>' : reg === "vege" ? '<span class="badge vege">végé</span>' : "");
}
// poids d'une recette selon les ingrédients aimés
const poids = (r, med) => (1 + 2 * r.ingr.filter(([id]) => state.gouts[id] === 1).length) * facteurNutri(r, med) * facteurAvis(r);
// ton avis personnel : « à refaire » et « très bon » sortent plus souvent, « pas bon » beaucoup moins
function facteurAvis(r) {
  const a = state.avis[r.id]; if (!a) return 1;
  return (a.perso === "refaire" ? 3 : 1) * ({ 3: 1.5, 2: 1, 1: 0.3 }[a.gout] || 1);
}
// tirage pondéré (les recettes avec des ingrédients aimés, ou qui vont dans le sens des objectifs d'équilibre, sortent plus souvent)
const melangerPondere = a => { const med = medianesNutri(a); return a.map(r => ({ r, k: Math.pow(Math.random(), 1 / poids(r, med)) })).sort((x, y) => y.k - x.k).map(x => x.r); };

// ---------- Nutrition : estimations d'après la table Ciqual (Anses) ----------
const NUTRI = [["kcal", "Énergie", "kcal"], ["prot", "Protéines", "g"], ["gluc", "Glucides", "g"], ["sucres", "dont sucres", "g"],
  ["lip", "Lipides", "g"], ["ags", "dont graisses saturées", "g"], ["fibres", "Fibres", "g"], ["sel", "Sel", "g"]];
// objectifs d'équilibre : indice dans NUTRI, sens (-1 : moins, +1 : plus)
const OBJECTIFS = {
  glucides: { k: 2, sens: -1, nom: "Moins de glucides" },
  sucres: { k: 3, sens: -1, nom: "Moins de sucres" },
  ags: { k: 5, sens: -1, nom: "Moins de graisses saturées" },
  sel: { k: 7, sens: -1, nom: "Moins de sel" },
  fibres: { k: 6, sens: 1, nom: "Plus de fibres" },
  kcal: { k: 0, sens: -1, nom: "Plus léger (moins de calories)" },
};
const nutriDispo = () => typeof NUTRITION !== "undefined";
const PORTIONS = [[0.5, "½"], [0.75, "¾"], [1, "1"], [1.25, "1 ¼"], [1.5, "1 ½"], [2, "2"]];
function nutritionRecette(r) {
  if (!nutriDispo() || !r || !r.ingr || !r.ingr.length) return null;
  const t = NUTRI.map(() => 0); let manquants = 0;
  for (const [id, q] of r.ingr) {
    const n = NUTRITION[id];
    if (!n) { manquants++; continue; }
    const g = q * n.g;
    n.v.forEach((x, k) => t[k] += x * g / 100);
  }
  if (manquants === r.ingr.length) return null;
  return { v: t.map(x => x / (r.portions || 4)), manquants };
}
function medianesNutri(pool) {
  const obj = (state.reglages.objectifs || []).filter(o => OBJECTIFS[o]);
  if (!obj.length) return null;
  const med = {};
  for (const o of obj) {
    const vals = pool.map(r => nutritionRecette(r)).filter(Boolean).map(n => n.v[OBJECTIFS[o].k]);
    if (vals.length) med[o] = Math.max(mediane(vals), 0.01);
  }
  return med;
}
function facteurNutri(r, med) {
  if (!med) return 1;
  const n = nutritionRecette(r); if (!n) return 1;
  let f = 1;
  for (const [o, m] of Object.entries(med)) {
    const { k, sens } = OBJECTIFS[o], x = Math.max(n.v[k], 0.01);
    f *= Math.pow(sens < 0 ? m / x : x / m, 2);
  }
  return Math.min(30, Math.max(0.02, f));
}
const fmtNutri = (x, u) => u === "kcal" ? Math.round(x) + " kcal" : (x < 10 ? x.toFixed(1).replace(".", ",") : Math.round(x)) + " g";
function tableauNutri(v, titre) {
  return `<table class="nutri"><caption>${titre}</caption>${NUTRI.map(([c, nom, u], k) =>
    `<tr class="${nom.startsWith("dont") ? "dont" : ""} ${(state.reglages.objectifs || []).some(o => OBJECTIFS[o] && OBJECTIFS[o].k === k) ? "vise" : ""}"><th>${nom}</th><td>${fmtNutri(v[k], u)}</td></tr>`).join("")}</table>`;
}
const MENTION_CIQUAL = `<a href="https://ciqual.anses.fr/" target="_blank" rel="noopener">table Ciqual</a> de l'Anses`;
function nutritionSemaine(plan) {
  const t = NUTRI.map(() => 0); let n = 0, incomplets = 0;
  for (const s of plan || []) { const nr = nutritionRecette(recette(s.recette)); if (!nr) { incomplets++; continue; } n++; if (nr.manquants) incomplets++; nr.v.forEach((x, k) => t[k] += x); }
  return n ? { v: t.map(x => x / n), n, incomplets } : null;
}

// ---------- Génération du menu ----------
function poolRecettes(saisonStricte = false) {
  const ing = ingredients(), mois = state.reglages.mois;
  const ok = recettes().filter(r => categorie(r) === "plat" && compatible(r, ing) && (state.avis[r.id] || {}).perso !== "eviter");
  const saison = ok.filter(r => !r.mois || r.mois.includes(mois));
  // si trop peu de recettes de saison, on complète avec les autres
  return saisonStricte || saison.length >= Math.min(7, ok.length) ? saison : ok;
}
const limiteCarnes = () => state.reglages.regime === "flexi" ? Math.max(0, +state.reglages.maxCarnes || 0) : Infinity;
function creneaux() {
  const s = [];
  for (let j = 0; j < state.reglages.jours; j++) for (const m of ["midi", "soir"]) if (state.reglages.repas.includes(m)) s.push({ jour: j, moment: m });
  return s;
}
function coutPourBudget(plan) {
  const b = besoinsPlan(plan);
  const mode = state.reglages.mode;
  // En mode "budget d'abord", on vérifie d'abord que la version conventionnelle rentre
  return cout(b, mode === "budget" ? new Set() : bioEffectif(b, mode));
}
function tirerPlan(pool, slots) {
  const ing = ingredients(), limite = limiteCarnes();
  let file = melangerPondere(pool);
  const plan = [];
  let carnes = 0;
  for (const s of slots) {
    const accepte = r => (carnes < limite || !estCarnee(r, ing)) && !(plan.length && plan[plan.length - 1].recette === r.id);
    if (!file.some(accepte)) file = melangerPondere(pool);
    let k = file.findIndex(accepte);
    if (k < 0) k = file.findIndex(r => carnes < limite || !estCarnee(r, ing));
    if (k < 0) k = 0;
    const r = file.splice(k, 1)[0];
    if (estCarnee(r, ing)) carnes++;
    plan.push({ jour: s.jour, moment: s.moment, recette: r.id });
  }
  return plan;
}
function generer() {
  const pool = poolRecettes(), slots = creneaux();
  if (!slots.length) { toast("Choisis au moins un repas (midi ou soir) dans les réglages."); return; }
  if (!pool.length) { toast("Aucune recette ne correspond à ton régime et tes goûts : assouplis-les dans les Réglages."); return; }
  let meilleur = null, meilleurCout = Infinity;
  for (let essai = 0; essai < 400; essai++) {
    const p = tirerPlan(pool, slots);
    const c = coutPourBudget(p);
    if (c <= state.reglages.budget) { meilleur = p; meilleurCout = c; break; }
    if (c < meilleurCout) { meilleur = p; meilleurCout = c; }
  }
  state.plan = meilleur;
  if (!state.debut || plusJours(state.debut, 6) < isoJour(new Date())) state.debut = lundiConseille();
  state.reglages.semainesGenerees = (state.reglages.semainesGenerees || 0) + 1;
  state.achetes.clear();
  sauver(); rendreTout();
  if (meilleurCout > state.reglages.budget) toast("Impossible de tenir le budget : voici le menu le moins cher trouvé.");
}
function remplacer(index) {
  const ing = ingredients();
  const carnesAilleurs = state.plan.filter((s, i) => i !== index && recette(s.recette) && estCarnee(recette(s.recette), ing)).length;
  const pool = poolRecettes().filter(r => carnesAilleurs < limiteCarnes() || !estCarnee(r, ing));
  const utilisees = new Set(state.plan.map(s => s.recette));
  let choix = pool.filter(r => !utilisees.has(r.id));
  if (!choix.length) choix = pool.filter(r => r.id !== state.plan[index].recette);
  if (!choix.length) return;
  state.plan[index].recette = melangerPondere(choix)[0].id;
  sauver(); rendreTout();
}

// ---------- Rendu : Semaine ----------
function calculsSemaine() {
  const ing = ingredients();
  const b = besoinsPlan(state.plan);
  const bioSet = bioEffectif(b);
  const total = cout(b, bioSet, ing), totalConv = cout(b, new Set(), ing), totalBio = cout(b, tousIds(b), ing);
  const partBio = total > 0 ? Math.round(100 * [...b].filter(([id]) => bioSet.has(id)).reduce((s, [id, q]) => s + q * ((ing.get(id) || {}).bio || 0), 0) / total) : 0;
  return { ing, b, bioSet, total, totalConv, totalBio, partBio };
}

// Haut de la carte : les totaux
function htmlResHaut(c) {
  return `<div class="totaux">
      <div class="principal"><strong>${euros(c.total)}</strong><span>ta semaine (${c.partBio} % bio)</span></div>
      <div><strong>${euros(c.totalConv)}</strong><span>tout conventionnel</span></div>
      <div><strong>${euros(c.totalBio)}</strong><span>tout bio</span></div>
    </div>`;
}

// La barre : prix de la semaine, repères conv/bio, ligne du budget et son étiquette juste en dessous.
// Ligne et étiquette sont placées avec la même échelle que le curseur posé par-dessus : elles restent alignées.
function htmlJauge(c) {
  const R = state.reglages, max = state.echelleJauge || 100;
  const p = v => Math.max(0, Math.min(100, 100 * v / max));
  const pc = v => p(v).toFixed(2) + "%";
  const depasse = c.total > R.budget;
  const pb = p(R.budget);
  const decal = pb < 9 ? "0%" : pb > 91 ? "-100%" : "-50%";
  return `<div class="jauge2 ${depasse ? "depasse" : ""}">
      <div class="remplissage" style="width:${pc(c.total)}"><span>${euros(c.total)}</span></div>
      <div class="repere" style="left:${pc(c.totalConv)}" title="tout conventionnel"><i>conv.</i></div>
      <div class="repere" style="left:${pc(c.totalBio)}" title="tout bio"><i>bio</i></div>
      <div class="ligne-budget" style="left:${pc(R.budget)}"></div>
    </div>
    <div class="etiquette-budget ${depasse ? "depasse" : ""}" style="left:${pc(R.budget)};transform:translateX(${decal})">budget ${euros(R.budget)}</div>`;
}

function htmlResBas(c) {
  const R = state.reglages;
  let html = `<p class="aide resume">Budget : <strong>${euros(R.budget)}</strong> ${c.total > R.budget ? `· <span class="rouge">dépassé de ${euros(c.total - R.budget)}</span>` : `· reste ${euros(R.budget - c.total)}`}
    · ${euros(c.total / Math.max(1, state.plan.length) / R.personnes)} par repas et par personne</p>`;
  const ns = nutritionSemaine(state.plan);
  if (ns) {
    const v = ns.v, obj = (R.objectifs || []).filter(o => OBJECTIFS[o]);
    html += `<p class="aide resume nutri-semaine">≈ <strong>${Math.round(v[0])} kcal</strong> par repas et par personne · glucides ${fmtNutri(v[2], "g")} · graisses saturées ${fmtNutri(v[5], "g")} · fibres ${fmtNutri(v[6], "g")} · sel ${fmtNutri(v[7], "g")}
      <br><span class="petit-texte">Moyenne estimée${ns.incomplets ? " (hors ingrédients sans données)" : ""}, d'après la ${MENTION_CIQUAL}${obj.length ? ` · objectifs : ${obj.map(o => OBJECTIFS[o].nom.toLowerCase()).join(", ")}` : ""}</span></p>`;
  }
  return html;
}

function htmlJours(c) {
  const R = state.reglages;
  let html = "";
  for (let j = 0; j < R.jours; j++) {
    const slots = state.plan.map((s, i) => ({ s, i })).filter(x => x.s.jour === j);
    if (!slots.length) continue;
    const suivi = R.suiviCalories && nutriDispo();
    let kcalJour = 0, manque = false, lignes = "";
    for (const { s, i } of slots) {
      const r = recette(s.recette);
      if (!r) continue;
      const cr = cout(besoinsRecette(r), c.bioSet, c.ing);
      let ligneKcal = "";
      if (suivi) {
        const nr = nutritionRecette(r), q = portionDe(s);
        if (nr) kcalJour += nr.v[0] * q; else manque = true;
        ligneKcal = `<div class="repas-kcal"><span>${nr ? `≈ <strong>${Math.round(nr.v[0] * q)} kcal</strong>` : "calories inconnues"}</span>
          <label>portion mangée <select data-portion="${i}">${PORTIONS.map(([v, t]) => `<option value="${v}" ${v === q ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>`;
      }
      lignes += `<div class="repas ${s.cuisine ? "cuisine" : ""}"><span class="moment">${s.moment}</span>
        <span class="nom" data-voir="${esc(r.id)}">${esc(r.nom)}${badgesRegime(r)}${r.perso ? '<span class="badge perso">maison</span>' : ""}${r.partagee ? '<span class="badge partagee">partagée</span>' : ""}</span>
        <span class="prix">${euros(cr)}</span>
        <button class="icone" title="Changer ce repas" data-remplacer="${i}" ${s.cuisine ? "disabled" : ""}>🔄</button>
        <button class="icone bouton-cuisine" title="${s.cuisine ? "Cuisiné ! (cliquer pour annuler)" : "Marquer comme cuisiné : ses ingrédients sortent du placard"}" data-cuisine="${i}">${s.cuisine ? "✅" : "🍳"}</button>${ligneKcal}</div>`;
    }
    let totalJour = "";
    if (suivi && kcalJour > 0) {
      const rep = +R.repereKcal || 0;
      totalJour = `<span class="kcal-jour">≈ ${Math.round(kcalJour)} kcal${manque ? " (+ ?)" : ""}${rep ? ` sur ${rep}` : ""}</span>`
        + (rep ? `<span class="barre-kcal"><span style="width:${Math.min(100, kcalJour / rep * 100).toFixed(0)}%"></span></span>` : "");
    }
    html += `<div class="jour"><div class="jour-titre">${libelleJour(j)}${totalJour}</div>${lignes}`;
    html += `</div>`;
  }
  return html;
}

function curseur(cle, libelle, min, max, pas, valeur, unite = "") {
  return `<label class="curseur"><span>${libelle} <strong id="val-${cle}">${valeur}${unite}</strong></span>
    <input type="range" data-curseur="${cle}" min="${min}" max="${max}" step="${pas}" value="${valeur}"></label>`;
}

function rendreSemaine() {
  const el = $("#semaine");
  const R = state.reglages;
  const modesHtml = Object.entries(MODES).map(([k, m]) =>
    `<button data-mode="${k}" class="${R.mode === k ? "actif" : ""}">${m.nom}</button>`).join("");

  let html = `<div class="carte">
    <h2>Bio ou pas bio ?</h2>
    <div class="modes">${modesHtml}</div>
    <p class="aide">${MODES[R.mode].aide}</p>`;

  if (!state.plan || !state.plan.length) {
    html += `</div><div class="carte vide"><p>Aucun menu pour l'instant.</p>
      <p class="aide">${R.personnes} personnes · ${R.jours} jours · ${R.repas.join(" + ")} · budget ${euros(R.budget)}</p>
      <button class="btn" data-action="generer">Générer ma semaine</button></div>`;
    el.innerHTML = html; return;
  }

  const c = calculsSemaine();
  // échelle de la barre : un peu au-dessus du plus grand des montants (fixée pendant qu'on fait glisser)
  // on garde l'échelle précédente tant qu'elle convient, pour que la barre ne saute pas au relâchement du curseur
  const besoin = Math.max(c.totalBio, R.budget, c.total);
  const prec = state.echelleJauge;
  if (!(prec && besoin <= prec * 0.95 && besoin >= prec * 0.4)) state.echelleJauge = Math.max(20, Math.ceil(besoin * 1.2 / 10) * 10);

  html += `<div id="res-haut">${htmlResHaut(c)}</div>
    <div class="zone-jauge">
      <div id="jauge">${htmlJauge(c)}</div>
      <input type="range" class="curseur-budget" data-curseur="budget" min="0" max="${state.echelleJauge}" step="1" value="${Math.min(R.budget, state.echelleJauge)}" aria-label="Budget de la semaine" title="Fais glisser pour fixer ton budget">
    </div>
    <p class="aide centre">fais glisser la ligne noire pour fixer ton budget</p>
    <div id="res-bas">${htmlResBas(c)}</div>
    <div class="curseurs">
      ${curseur("personnes", "Personnes", 1, 10, 1, R.personnes)}
      ${curseur("jours", "Jours", 1, 7, 1, R.jours)}
      ${R.regime === "flexi" ? curseur("maxCarnes", "Repas avec viande / poisson", 0, 14, 1, R.maxCarnes) : ""}
    </div>
    <div class="btns"><button class="btn" data-action="generer">🔀 Nouvelle semaine</button>
    <button class="btn secondaire" data-onglet-lien="courses">🛒 Liste de courses</button></div>
    <div class="btns btns-semaine">
      <button class="btn secondaire petit" data-action="enregistrer-semaine">💾 Enregistrer</button>
      <button class="btn secondaire petit" data-action="semaine-suivante">➡️ Semaine suivante</button>
      <button class="btn secondaire petit" data-action="imprimer">🖨️ PDF</button>
      <button class="btn secondaire petit" data-action="agenda">📅 Agenda</button>
    </div>
    <label class="debut-semaine">Le menu commence le <input type="date" data-debut value="${debutMenu()}"></label>
  </div><div id="jours">${htmlJours(c)}</div>
  ${htmlSemainesEnregistrees()}
  ${(state.reglages.semainesGenerees || 0) >= 3 && !state.reglages.banniereFermee ? banniereFete(true) : ""}
  <p class="lien-soutien"><button class="lien" data-onglet-lien="projet">♥ Panki Popote est gratuit grâce aux dons · Soutenir</button> · <button class="lien" data-action="aller-idees">💬 Une idée ? Un souci ?</button></p>`;
  el.innerHTML = html;
}

// Mise à jour en direct pendant qu'on fait glisser un curseur (sans recréer les curseurs)
function majDirect() {
  if (!state.plan || !state.plan.length) return;
  const c = calculsSemaine();
  $("#res-haut").innerHTML = htmlResHaut(c);
  $("#jauge").innerHTML = htmlJauge(c);
  $("#res-bas").innerHTML = htmlResBas(c);
  $("#jours").innerHTML = htmlJours(c);
}

// ---------- Rendu : Courses ----------
function rendreCourses() {
  const el = $("#courses");
  if (!state.plan || !state.plan.length) { el.innerHTML = `<div class="carte vide">Génère d'abord un menu dans l'onglet Semaine.</div>`; return; }
  const { ing, bioSet, lignes } = listeCourses();
  const mixte = state.reglages.mode === "mixte";
  const parRayon = {}, auPlacard = [];
  for (const l of lignes) {
    if (l.q < 1e-6) { auPlacard.push(l); continue; }
    (parRayon[l.i.rayon] = parRayon[l.i.rayon] || []).push(l);
  }
  const nbCoches = lignes.filter(l => l.q > 1e-6 && state.achetes.has(l.i.id)).length;
  let html = `<div class="carte"><h2>Liste de courses</h2>
    <p class="aide">Mode : <strong>${MODES[state.reglages.mode].nom}</strong>. ${mixte ? "Clique sur « bio » pour choisir chaque ingrédient." : "Passe en mode Mixte pour choisir ingrédient par ingrédient."}</p>
    <p class="aide">Ce que tu as déjà dans ton <button class="lien" data-onglet-lien="placard">placard</button> est déduit. Les repas déjà cuisinés ne comptent plus. Prix proportionnels aux quantités.</p>
    <div class="btns"><button class="btn secondaire petit" data-action="copier">📋 Copier la liste</button>
    <button class="btn petit" data-action="ranger-achats" ${nbCoches ? "" : "disabled"}>🧺 Ranger mes achats au placard${nbCoches ? ` (${nbCoches})` : ""}</button></div>
    <p class="aide">Coche ce que tu as acheté, puis range-le : le placard se met à jour.</p></div>`;
  if (!lignes.some(l => l.q > 1e-6)) html += `<div class="carte vide"><p>Rien à acheter : tout est déjà dans ton placard. 🎉</p></div>`;
  let total = 0;
  const ordre = Object.keys(parRayon).sort((a, b) => (RAYONS.indexOf(a) + 99) % 99 - (RAYONS.indexOf(b) + 99) % 99);
  for (const rayon of ordre) {
    html += `<div class="carte"><h3>${esc(rayon)}</h3>`;
    for (const { i, q, dispo } of parRayon[rayon].sort((a, b) => a.i.nom.localeCompare(b.i.nom))) {
      const estBio = bioSet.has(i.id);
      const p = q * (estBio ? i.bio : i.conv); total += p;
      html += `<div class="ligne-course ${state.achetes.has(i.id) ? "achete" : ""}">
        <input type="checkbox" data-achete="${esc(i.id)}" ${state.achetes.has(i.id) ? "checked" : ""}>
        <span class="nom">${esc(i.nom)}</span>
        <button class="bascule-bio ${estBio ? "on" : ""}" data-bio="${esc(i.id)}" ${mixte ? "" : "disabled"}>bio</button>
        <span class="qte">${formatQte(q, i.unite)}${dispo > 1e-6 ? `<small>(${formatQte(dispo, i.unite)} au placard)</small>` : ""}</span>
        <span class="prix">${euros(p)}</span></div>`;
    }
    html += `</div>`;
  }
  html += `<div class="carte"><strong>Total estimé : ${euros(total)}</strong></div>`;
  if (auPlacard.length) html += `<details class="carte"><summary><strong>🥫 Déjà dans ton placard (${auPlacard.length})</strong></summary>
    ${auPlacard.sort((a, b) => a.i.nom.localeCompare(b.i.nom)).map(l => `<div class="ligne-course achete"><span class="nom">${esc(l.i.nom)}</span><span class="qte">${formatQte(l.besoin, l.i.unite)}</span></div>`).join("")}</details>`;
  html += `<div class="carte">${blocTicket()}</div>`;
  el.innerHTML = html;
}

// besoins des repas pas encore cuisinés, moins ce qu'il y a dans le placard
function listeCourses(plan = state.plan, avecPlacard = true) {
  const ing = ingredients();
  const b = besoinsPlan((plan || []).filter(s => !s.cuisine));
  const bioSet = bioEffectif(b);
  const lignes = [];
  for (const [id, besoin] of b) {
    const i = ing.get(id); if (!i) continue;
    const dispo = avecPlacard ? (state.placard[id] || 0) : 0;
    lignes.push({ i, besoin, dispo, q: Math.max(0, besoin - dispo) });
  }
  return { ing, b, bioSet, lignes };
}
function texteListe() {
  const { b, bioSet, lignes: ls, ing } = listeCourses();
  const lignes = [];
  for (const l of ls) if (l.q > 1e-6) lignes.push(`- ${l.i.nom}${bioSet.has(l.i.id) ? " (bio)" : ""} : ${formatQte(l.q, l.i.unite)}`);
  const op = [...b.keys()].some(id => ing.get(id) && ing.get(id).source === "openprices");
  return "Courses Panki Popote\n" + lignes.sort().join("\n") + (op ? "\n\nPrix : Open Prices / Open Food Facts (ODbL) — " + URL_OP : "");
}

// ---------- Rendu : Recettes ----------
function rendreRecettes() {
  const el = $("#recettes");
  const q = state.recherche.toLowerCase();
  const cat = state.filtreCat || "tout";
  const toutes = recettes();
  const liste = toutes.filter(r => (!q || r.nom.toLowerCase().includes(q)) && (cat === "tout" || categorie(r) === cat))
    .sort((a, b) => a.nom.localeCompare(b.nom));
  const mois = state.reglages.mois;
  const puces = [["tout", "Toutes"], ...Object.entries(CATEGORIES)].map(([k, n]) => {
    const nb = k === "tout" ? toutes.length : toutes.filter(r => categorie(r) === k).length;
    return nb ? `<button class="puce ${cat === k ? "actif" : ""}" data-filtre-cat="${k}">${n} <small>${nb}</small></button>` : "";
  }).join("");
  let html = `<div class="carte"><h2>Recettes (${toutes.length})</h2>
    <input type="text" id="recherche" placeholder="Rechercher une recette…" value="${esc(state.recherche)}">
    <div class="puces">${puces}</div>
    <p class="aide">Seuls les plats du quotidien sont proposés dans les menus de la semaine.</p>
    <div class="btns"><button class="btn" data-action="ajouter-recette">➕ Ajouter une recette</button></div></div>
    <div class="liste-recettes">`;
  for (const r of liste) {
    const saison = !r.mois || r.mois.includes(mois);
    html += `<div class="item" data-voir="${esc(r.id)}"><span class="nom">${esc(r.nom)}
      ${badgesRegime(r)}${r.perso ? '<span class="badge perso">maison</span>' : ""}${r.partagee ? '<span class="badge partagee">partagée</span>' : ""}${saison ? "" : '<span class="badge">hors saison</span>'}</span>
      <small>${r.temps ? dureeTexte(r.temps) : ""}</small></div>`;
  }
  if (!liste.length) html += `<div class="vide">Aucune recette trouvée.</div>`;
  el.innerHTML = html + `</div>`;
  const champ = $("#recherche");
  champ.oninput = () => { state.recherche = champ.value; rendreRecettes(); const c = $("#recherche"); c.focus(); c.setSelectionRange(c.value.length, c.value.length); };
}

function voirRecette(id) {
  const r = recette(id); if (!r) return;
  const ing = ingredients();
  const chiffree = r.ingr && r.ingr.length > 0;
  const moisTxt = !r.mois || r.mois.length === 12 ? "toute l'année" : r.mois.map(m => MOIS_COURTS[m - 1]).join(", ");
  let entete = `<p class="aide">${esc(CATEGORIES[categorie(r)] || "")}${r.temps ? " · " + dureeTexte(r.temps) : ""} · saison : ${moisTxt}${r.carnet ? " · recette du carnet" : ""}</p>`;
  let ingHtml = "";
  if (chiffree) {
    const f = state.reglages.personnes / r.portions;
    const b = besoinsRecette(r);
    const c = cout(b, new Set(), ing), cb = cout(b, tousIds(b), ing);
    entete += `<p class="aide">Pour ${state.reglages.personnes} personnes · coût : ${euros(c)} en conventionnel, ${euros(cb)} tout bio</p>`;
    ingHtml = `<h3>Ingrédients</h3><ul>${r.ingr.map(([id, q]) => { const i = ing.get(id); return `<li>${i ? esc(i.nom) : esc(id)} : ${i ? formatQte(q * f, i.unite) : q}</li>`; }).join("")}</ul>`;
  } else if (r.lignes) {
    ingHtml = `<h3>Ingrédients</h3><ul>${r.lignes.map(l => `<li>${esc(l)}</li>`).join("")}</ul>`;
  }
  if (r.extras && r.extras.length) ingHtml += `<p class="aide"><strong>Du placard :</strong> ${r.extras.map(esc).join(" · ")}</p>`;
  const nr = nutritionRecette(r);
  if (nr) ingHtml += `<details class="bloc-nutri"><summary>🥗 Valeurs nutritionnelles : ≈ ${Math.round(nr.v[0])} kcal par portion</summary>
    ${tableauNutri(nr.v, "Estimation pour une portion")}
    <p class="aide">Calcul d'après la ${MENTION_CIQUAL} (aliments crus), hors ingrédients du placard${nr.manquants ? ` et hors ${nr.manquants} ingrédient${nr.manquants > 1 ? "s" : ""} sans données` : ""}. Ce sont des repères, pas une étiquette.</p></details>`;
  ouvrirModale(`<h2>${esc(r.nom)}</h2>${entete}${ingHtml}
    <h3>Préparation</h3><ol class="etapes">${(r.etapes || []).map(e => `<li>${esc(e)}</li>`).join("")}</ol>
    ${r.note ? `<p class="aide">ℹ️ ${esc(r.note)}</p>` : ""}
    ${r.perso ? `<div class="btns">${boutonPartage(r)}<button class="btn secondaire" data-modifier-recette="${esc(r.id)}">✏️ Modifier</button><button class="btn danger" data-supprimer-recette="${esc(r.id)}">Supprimer</button></div>` : ""}
    ${r.partagee ? `<p class="aide">Recette partagée par un utilisateur de Panki Popote.</p>` : ""}
    <div id="bloc-avis">${htmlAvis(r)}</div>`);
}

// ---------- Avis sur les recettes ----------
const AVIS_GOUT = [[1, "😕", "Pas bon"], [2, "🙂", "Bon"], [3, "😋", "Très bon"]];
const AVIS_DIFF = [[1, "Facile"], [2, "Moyen"], [3, "Difficile"]];
const AVIS_REM = [["gras", "Trop gras"], ["sale", "Trop salé"], ["fade", "Fade"], ["long", "Trop long"], ["complexe", "Trop complexe"]];
function htmlVotesCommunaute(id) {
  const v = state.votes[id]; if (!v || !v.n) return "";
  const m = [];
  for (const [k, e, t] of AVIS_GOUT.slice().reverse()) if (v.gout[k - 1]) m.push(`${e} ${t.toLowerCase()} ${v.gout[k - 1]}`);
  const d = v.difficulte.indexOf(Math.max(...v.difficulte));
  if (v.difficulte[d]) m.push(`plutôt ${AVIS_DIFF[d][1].toLowerCase()}`);
  for (const [k, t] of AVIS_REM) if (v.remarques[k]) m.push(`${t.toLowerCase()} (${v.remarques[k]})`);
  return `<p class="aide">👥 ${v.n} avis : ${m.join(" · ")}</p>`;
}
function htmlAvis(r) {
  const a = state.avis[r.id] || {}, rem = a.remarques || [];
  const puce = (attr, val, actif, txt) => `<button class="puce ${actif ? "actif" : ""}" data-avis="${esc(r.id)}" data-${attr}="${val}">${txt}</button>`;
  const peutVoter = state.serveur && !r.perso;
  return `<h3>Ton avis</h3>
    <div class="puces avis">${AVIS_GOUT.map(([k, e, t]) => puce("ag", k, a.gout === k, `${e} ${t}`)).join("")}</div>
    <div class="puces avis">${AVIS_DIFF.map(([k, t]) => puce("diff", k, a.difficulte === k, t)).join("")}</div>
    <div class="puces avis">${AVIS_REM.map(([k, t]) => puce("rem", k, rem.includes(k), t)).join("")}</div>
    <div class="puces avis">${puce("perso", "refaire", a.perso === "refaire", "🔁 À refaire")}${puce("perso", "eviter", a.perso === "eviter", "🚫 À éviter")}</div>
    <p class="aide">${a.perso === "eviter" ? "Cette recette ne sera plus proposée dans tes menus." : a.perso === "refaire" ? "Cette recette reviendra plus souvent dans tes menus." : "« À refaire » et « à éviter » ne concernent que tes menus."}${peutVoter ? " Ton avis sur le goût, la difficulté et les remarques est partagé anonymement." : ""}</p>
    ${htmlVotesCommunaute(r.id)}`;
}
let minuteurVote = null;
function changerAvis(id, d) {
  const a = state.avis[id] = state.avis[id] || {};
  if (d.ag) a.gout = a.gout === +d.ag ? 0 : +d.ag;
  if (d.diff) a.difficulte = a.difficulte === +d.diff ? 0 : +d.diff;
  if (d.rem) { const s = new Set(a.remarques || []); s.has(d.rem) ? s.delete(d.rem) : s.add(d.rem); a.remarques = [...s]; }
  if (d.perso) a.perso = a.perso === d.perso ? null : d.perso;
  if (!a.gout && !a.difficulte && !(a.remarques || []).length && !a.perso) delete state.avis[id];
  sauver();
  const r = recette(id), bloc = $("#bloc-avis");
  if (r && bloc) bloc.innerHTML = htmlAvis(r);
  if (d.perso) { rendreSemaine(); toast(a.perso === "eviter" ? "Elle ne sera plus proposée dans tes menus." : a.perso === "refaire" ? "Elle reviendra plus souvent ✔" : "C'est noté."); }
  if (!d.perso && state.serveur && r && !r.perso) { clearTimeout(minuteurVote); minuteurVote = setTimeout(() => envoyerVote(id), 800); }
}
async function envoyerVote(id) {
  if (!state.votant) { const b = new Uint8Array(16); crypto.getRandomValues(b); state.votant = [...b].map(x => x.toString(16).padStart(2, "0")).join(""); LS.set("votant", state.votant); }
  const a = state.avis[id] || {};
  try {
    const rep = await apiServeur("/api/votes/" + encodeURIComponent(id), { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ votant: state.votant, gout: a.gout || 0, difficulte: a.difficulte || 0, remarques: a.remarques || [] }) });
    if (rep.resume) state.votes[id] = rep.resume; else delete state.votes[id];
    LS.set("votes", state.votes);
    const r = recette(id), bloc = $("#bloc-avis");
    if (r && bloc) bloc.innerHTML = htmlAvis(r);
  } catch (e) { toast("Avis gardé ici, pas encore envoyé (" + e.message + ")."); }
}

const dureeTexte = m => m >= 120 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) : ""}` : m + " min";

// ---------- Formulaire recette (ajout / modification) ----------
function formulaireRecette(id) {
  const r = id ? state.mesRecettes.find(x => x.id === id) : null;
  const lignes = (r ? r.ingr : [["", ""], ["", ""], ["", ""]]).map(([iid, q]) => ligneIngr(iid, q)).join("");
  const moisSel = r ? r.mois : TOUTE_ANNEE;
  ouvrirModale(`<h2>${r ? "Modifier" : "Ajouter"} une recette</h2>
    <label>Nom de la recette</label><input type="text" id="f-nom" value="${esc(r ? r.nom : "")}">
    <div class="rangee"><div><label>Pour combien de personnes</label><input type="number" id="f-portions" min="1" value="${r ? r.portions : 4}"></div>
    <div><label>Temps (min)</label><input type="number" id="f-temps" min="0" value="${r ? r.temps : 30}"></div></div>
    <label>Type de recette</label><select id="f-cat">${Object.entries(CATEGORIES).map(([k, n]) => `<option value="${k}" ${(r ? categorie(r) : "plat") === k ? "selected" : ""}>${n}</option>`).join("")}</select>
    <p class="aide">Végétarien, vegan, sans porc : c'est calculé tout seul à partir des ingrédients. Seuls les plats du quotidien entrent dans les menus.</p>
    <label>Saison (mois où la recette est proposée)</label>
    <div class="mois-grille">${MOIS_COURTS.map((m, k) => `<label><input type="checkbox" class="f-mois" value="${k + 1}" ${moisSel.includes(k + 1) ? "checked" : ""}>${m}</label>`).join("")}</div>
    <label>Ingrédients</label>
    <p class="aide">Touche « Choisir » pour parcourir par thème, puis indique la quantité dans l'unité affichée (ex. 0,3 kg pour 300 g).</p>
    <div id="f-ingr">${lignes}</div>
    <button class="btn secondaire petit" data-action="ligne-ingr">+ ligne</button>
    <label>Étapes (une par ligne)</label><textarea id="f-etapes">${esc(r ? (r.etapes || []).join("\n") : "")}</textarea>
    <div class="btns"><button class="btn" data-enregistrer-recette="${esc(r ? r.id : "")}">Enregistrer</button></div>`);
}
function ligneIngr(id = "", q = "") {
  const i = id ? ingredients().get(id) : null;
  return `<div class="f-ligne"><input type="hidden" class="f-ing" value="${esc(i ? id : "")}">
    <button type="button" class="f-choisir ${i ? "" : "vide"}" data-action="choisir-ing">${i ? esc(i.nom) : "Choisir un ingrédient…"}</button>
    <input type="text" inputmode="decimal" class="f-qte" placeholder="qté" value="${esc(q)}">
    <span class="f-unite">${i ? esc(i.unite) : ""}</span>
    <button type="button" class="icone" title="Retirer la ligne" data-action="retirer-ligne">✕</button></div>`;
}
function remplirLigne(ligne, id) {
  const i = ingredients().get(id); if (!i) return;
  ligne.querySelector(".f-ing").value = id;
  const b = ligne.querySelector(".f-choisir"); b.textContent = i.nom; b.classList.remove("vide");
  ligne.querySelector(".f-unite").textContent = i.unite;
}

// ---------- Sélecteur d'ingrédients : thème > forme > ingrédient, avec recherche ----------
function classementDe(i) {
  if (CLASSEMENT[i.id]) return CLASSEMENT[i.id];
  if (i.theme && THEMES.some(t => t[0] === i.theme)) { const t = THEMES.find(x => x[0] === i.theme); return [i.theme, t[3].includes(i.forme) ? i.forme : t[3][0]]; }
  if (i.type === "poisson") return ["poissons", "Autres"];
  if (i.type === "porc") return ["viandes", "Porc et charcuterie"];
  if (i.type === "viande") return ["viandes", "Autres"];
  if (i.type === "oeuf") return ["laitiers", "Œufs"];
  if (i.type === "laitier") return ["laitiers", "Autres"];
  if (i.rayon === "Fruits et légumes") return ["legumes", "Frais"];
  if (i.rayon === "Surgelés") return ["legumes", "Surgelés"];
  if (i.rayon === "Boulangerie") return ["pains", "Pains"];
  return ["autres", "Tous"];
}
let choix = null; // { ligne, theme, forme, q }
// ligne : une ligne du formulaire de recette, ou une fonction appelée avec l'id choisi (placard)
function ouvrirChoix(ligne) {
  choix = { ligne, theme: null, forme: null, q: "", rappel: typeof ligne === "function" };
  let el = $("#choix-ing");
  if (!el) { document.body.insertAdjacentHTML("beforeend", `<div id="choix-ing" class="choix-ing" role="dialog" aria-label="Choisir un ingrédient"></div>`); el = $("#choix-ing"); }
  el.classList.remove("cache");
  el.innerHTML = `<div class="choix-tete"><strong>Choisir un ingrédient</strong><button type="button" class="icone" data-action="choix-fermer" title="Fermer">✕</button></div>
    <input type="text" id="choix-recherche" placeholder="🔎 Rechercher (ex. tomate, riz…)" autocomplete="off">
    <div id="choix-corps"></div>`;
  const r = $("#choix-recherche");
  r.oninput = () => { choix.q = r.value; rendreChoix(); };
  r.onkeydown = e => { if (e.key === "Enter") { const t = $("#choix-corps [data-ci-ing]"); if (t) choisirIng(t.dataset.ciIng); } };
  rendreChoix();
  if (matchMedia("(min-width: 700px)").matches) r.focus();
}
function fermerChoix() { const el = $("#choix-ing"); if (el) el.classList.add("cache"); choix = null; }
function tuileIng(i) {
  return `<button type="button" class="tuile ing" data-ci-ing="${esc(i.id)}">${esc(i.nom)}<small>${esc(i.unite)}${i.perso ? " · maison" : ""}</small></button>`;
}
function rendreChoix() {
  if (!choix) return;
  const tous = [...ingredients().values()];
  const corps = $("#choix-corps");
  const q = cleNom(choix.q);
  const creer = choix.rappel ? "" : `<button type="button" class="btn secondaire petit choix-creer" data-action="choix-creer">➕ Créer ${choix.q.trim() ? `« ${esc(choix.q.trim())} »` : "un nouvel ingrédient"}</button>`;
  if (q) {
    const res = tous.filter(i => cleNom(i.nom).includes(q)).sort((a, b) => cleNom(a.nom).indexOf(q) - cleNom(b.nom).indexOf(q) || a.nom.localeCompare(b.nom));
    corps.innerHTML = `<p class="aide">${res.length} résultat${res.length > 1 ? "s" : ""}</p><div class="tuiles">${res.map(tuileIng).join("")}</div>${creer}`;
    return;
  }
  const th = choix.theme === "__mes" ? ["__mes", "Mes ingrédients", "⭐", ["Tous"]] : THEMES.find(t => t[0] === choix.theme);
  const dans = !th ? [] : th[0] === "__mes" ? tous.filter(i => i.perso) : tous.filter(i => classementDe(i)[0] === th[0]);
  const formes = !th || th[0] === "__mes" ? [] : th[3].filter(f => dans.some(i => classementDe(i)[1] === f));
  // fil d'Ariane
  let fil = `<button type="button" class="fil-lien" data-ci-retour="racine">Tous</button>`;
  if (th) fil += ` › ${formes.length > 1 && choix.forme ? `<button type="button" class="fil-lien" data-ci-retour="theme">${th[2]} ${esc(th[1])}</button> › ${esc(choix.forme)}` : `${th[2]} ${esc(th[1])}`}`;
  let html = `<div class="fil">${fil}</div>`;
  if (!th) {
    const mes = tous.filter(i => i.perso);
    html += `<div class="tuiles themes">${mes.length ? `<button type="button" class="tuile theme" data-ci-theme="__mes"><span>⭐</span>Mes ingrédients<small>${mes.length}</small></button>` : ""}
      ${THEMES.map(([k, n, e]) => { const nb = tous.filter(i => classementDe(i)[0] === k).length; return nb ? `<button type="button" class="tuile theme" data-ci-theme="${k}"><span>${e}</span>${esc(n)}<small>${nb}</small></button>` : ""; }).join("")}</div>`;
  } else if (formes.length > 1 && !choix.forme) {
    html += `<div class="tuiles themes">${formes.map(f => `<button type="button" class="tuile theme" data-ci-forme="${esc(f)}">${esc(f)}<small>${dans.filter(i => classementDe(i)[1] === f).length}</small></button>`).join("")}</div>`;
  } else {
    const liste = dans.filter(i => formes.length <= 1 || classementDe(i)[1] === choix.forme).sort((a, b) => a.nom.localeCompare(b.nom));
    html += `<div class="tuiles">${liste.map(tuileIng).join("")}</div>`;
  }
  corps.innerHTML = html + creer;
}
function choisirIng(id) {
  const ligne = choix && choix.ligne; fermerChoix();
  if (!ligne) return;
  if (typeof ligne === "function") { ligne(id); return; }
  remplirLigne(ligne, id);
  ligne.querySelector(".f-qte").focus();
}
function enregistrerRecette(ancienId) {
  const nom = $("#f-nom").value.trim();
  if (!nom) { toast("Donne un nom à la recette."); return; }
  const ingr = [...document.querySelectorAll(".f-ligne")].map(l => [l.querySelector(".f-ing").value, parseFloat(String(l.querySelector(".f-qte").value).replace(",", "."))])
    .filter(([id, q]) => id && q > 0);
  if (!ingr.length) { toast("Ajoute au moins un ingrédient avec sa quantité."); return; }
  const mois = [...document.querySelectorAll(".f-mois:checked")].map(c => +c.value);
  let id = ancienId;
  if (!id) { id = "perso_" + slug(nom); let n = 2; while (recette(id)) id = "perso_" + slug(nom) + "_" + n++; }
  const r = { id, nom, portions: Math.max(1, +$("#f-portions").value || 4), temps: +$("#f-temps").value || 0,
    mois: mois.length ? mois : TOUTE_ANNEE, vege: false, categorie: $("#f-cat").value, ingr,
    etapes: $("#f-etapes").value.split("\n").map(s => s.trim()).filter(Boolean) };
  const k = state.mesRecettes.findIndex(x => x.id === id);
  r.vege = ["vegan", "vege"].includes(regimeRecette(r));
  if (k >= 0) state.mesRecettes[k] = r; else state.mesRecettes.push(r);
  sauver(); fermerModale(); rendreTout(); toast("Recette enregistrée ✔");
}

// ---------- Création d'ingrédients (formulaire, plus de fenêtres en cascade) ----------
const TYPES_ING = [["vegetal", "Végétal"], ["oeuf", "Œuf"], ["laitier", "Laitier (lait, fromage…)"], ["poisson", "Poisson, fruits de mer"], ["viande", "Viande (hors porc)"], ["porc", "Porc"]];
const cleNom = s => slug(s).replace(/_/g, "");

// Champs d'un ingrédient (une « fiche »), réutilisés dans la recette et dans l'ajout groupé
function ficheIngredient(v = {}) {
  return `<div class="fiche-ing">
    <input type="text" class="fi-nom" placeholder="Nom (ex. Patate douce)" value="${esc(v.nom || "")}">
    <div class="fiche-grille">
      <label>Unité<select class="fi-unite">${["kg", "L", "pièce"].map(u => `<option ${u === (v.unite || "kg") ? "selected" : ""}>${u}</option>`).join("")}</select></label>
      <label>Prix conv. (€)<input type="text" class="fi-conv" inputmode="decimal" placeholder="ex. 2,50"></label>
      <label>Prix bio (€)<input type="text" class="fi-bio" inputmode="decimal" placeholder="auto : × 1,5"></label>
      <label>Type<select class="fi-type">${TYPES_ING.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
      <label>Rayon<select class="fi-rayon">${RAYONS.map(r => `<option ${r === "Fruits et légumes" ? "selected" : ""}>${r}</option>`).join("")}</select></label>
    </div></div>`;
}
// Devine le type et le rayon d'après le nom (l'utilisateur peut toujours corriger)
const DEVINE = [
  [/porc|jambon|lard|saucisse|chorizo|bacon|rillette|saucisson/, "porc", "Boucherie"],
  [/poulet|boeuf|bœuf|veau|agneau|dinde|canard|lapin|steak|viande|merguez|escalope/, "viande", "Boucherie"],
  [/saumon|thon|cabillaud|colin|merlu|sardine|maquereau|crevette|moule|calamar|encornet|poisson|truite|lieu|anchois/, "poisson", "Poissonnerie"],
  [/oeuf|œuf/, "oeuf", "Frais"],
  [/fromage|\blait\b|yaourt|yogourt|creme|crème|beurre|mozzarella|chevre|chèvre|emmental|comte|comté|parmesan|ricotta|feta|skyr/, "laitier", "Frais"],
  [/\bp[aâ]tes?\b|\briz\b|nouille|farine|semoule|huile|sauce|vinaigre|epice|épice|sucre|\bsel\b|conserve|\bsecs?\b|lentille|pois chiche|haricot sec|quinoa|boulgour|biscuit|chocolat|miel|confiture|cafe|café|the |thé/, "vegetal", "Épicerie"],
  [/pain|baguette|brioche/, "vegetal", "Boulangerie"],
  [/surgel/, "vegetal", "Surgelés"],
];
function devinerFiche(champ) {
  const f = champ.closest(".fiche-ing"), nom = champ.value.toLowerCase();
  const r = DEVINE.find(([re]) => re.test(nom));
  if (!r) return;
  const ty = f.querySelector(".fi-type"), ra = f.querySelector(".fi-rayon");
  if (!ty.dataset.touche) ty.value = r[1];
  if (!ra.dataset.touche) ra.value = r[2];
}
const nombreFr = x => parseFloat(String(x || "").replace(",", "."));

// Lit une fiche ; renvoie null si vide, une erreur (texte) si incomplète
function lireFiche(f) {
  const nom = f.querySelector(".fi-nom").value.trim();
  const conv = nombreFr(f.querySelector(".fi-conv").value);
  if (!nom && isNaN(conv)) return null;
  if (!nom) return "Il manque le nom d'un ingrédient.";
  if (!(conv >= 0)) return `Indique le prix conventionnel de « ${nom} ».`;
  let bio = nombreFr(f.querySelector(".fi-bio").value);
  if (!(bio >= 0)) bio = Math.round(conv * 150) / 100;
  return { nom, unite: f.querySelector(".fi-unite").value, conv, bio, type: f.querySelector(".fi-type").value, rayon: f.querySelector(".fi-rayon").value };
}

// Ajoute l'ingrédient (ou retrouve celui qui porte déjà ce nom). Renvoie { id, existait }
function creerIngredient(v) {
  const deja = [...ingredients().values()].find(i => cleNom(i.nom) === cleNom(v.nom));
  if (deja) return { id: deja.id, nom: deja.nom, existait: true };
  let id = slug(v.nom) || "ingredient"; let n = 2; while (ingredients().has(id)) id = slug(v.nom) + "_" + n++;
  state.mesIngredients.push({ id, nom: v.nom.charAt(0).toUpperCase() + v.nom.slice(1), unite: v.unite, conv: v.conv, bio: v.bio, rayon: v.rayon, prio: 2, type: v.type });
  return { id, nom: v.nom, existait: false };
}

// Dans le formulaire de recette : petite fiche qui s'ouvre sous la ligne
function nouvelIngredient(ligne, nom = "") {
  if (ligne.nextElementSibling && ligne.nextElementSibling.classList.contains("f-nouvel")) return;
  ligne.insertAdjacentHTML("afterend", `<div class="f-nouvel carte-interne"><strong>Nouvel ingrédient</strong>${ficheIngredient({ nom })}
    <div class="btns"><button class="btn petit" data-action="creer-ing-recette">Créer l'ingrédient</button>
    <button class="btn secondaire petit" data-action="annuler-ing-recette">Annuler</button></div></div>`);
  const champ = ligne.nextElementSibling.querySelector(".fi-nom");
  champ.focus(); if (nom) devinerFiche(champ);
}
function validerIngRecette(bouton) {
  const panneau = bouton.closest(".f-nouvel"), ligne = panneau.previousElementSibling;
  const v = lireFiche(panneau);
  if (!v || typeof v === "string") { toast(v || "Donne au moins un nom et un prix."); return; }
  const r = creerIngredient(v);
  sauver();
  remplirLigne(ligne, r.id);
  panneau.remove();
  ligne.querySelector(".f-qte").focus();
  rendreIngredients();
  toast(r.existait ? `« ${r.nom} » existait déjà : il est sélectionné.` : `« ${r.nom} » ajouté à tes ingrédients ✔`);
}
function annulerIngRecette(bouton) {
  bouton.closest(".f-nouvel").remove();
}

// Ajout groupé depuis l'onglet Ingrédients
function formulaireIngredients() {
  ouvrirModale(`<h2>Ajouter des ingrédients</h2>
    <p class="aide">Remplis autant de fiches que tu veux. Le prix bio est facultatif (sinon : prix conventionnel × 1,5). Les fiches vides sont ignorées.</p>
    <div id="fiches">${ficheIngredient()}${ficheIngredient()}${ficheIngredient()}</div>
    <div class="btns"><button class="btn secondaire petit" data-action="fiche-plus">+ une fiche</button></div>
    ${state.serveur ? `<label class="case"><input type="checkbox" id="proposer-tous" checked> Proposer aussi ces ingrédients à toute la communauté (ils deviendront des références après vérification)</label>` : ""}
    <div class="btns"><button class="btn" data-action="enregistrer-ingredients">Enregistrer</button></div>`);
  $("#fiches .fi-nom").focus();
}
function enregistrerIngredients() {
  const lus = [...document.querySelectorAll("#fiches .fiche-ing")].map(lireFiche).filter(x => x !== null);
  const err = lus.find(x => typeof x === "string");
  if (err) { toast(err); return; }
  if (!lus.length) { toast("Remplis au moins une fiche."); return; }
  const res = lus.map(creerIngredient);
  const proposer = $("#proposer-tous") && $("#proposer-tous").checked;
  sauver(); fermerModale();
  if (proposer) { const neufsIds = res.filter(r => !r.existait).map(r => r.id); if (neufsIds.length) proposerIngredients(neufsIds); }
  const neufs = res.filter(r => !r.existait), deja = res.filter(r => r.existait);
  state.ingSurligne = new Set(res.map(r => r.id));
  state.rechercheIng = "";
  rendreIngredients(); rendreSemaine(); rendreCourses();
  state.filtreThemeIng = "tout";
  rendreIngredients();
  const premier = document.querySelector(".ing-ligne.surligne");
  if (premier) premier.scrollIntoView({ behavior: "smooth", block: "center" });
  toast((neufs.length ? `${neufs.length} ingrédient${neufs.length > 1 ? "s" : ""} ajouté${neufs.length > 1 ? "s" : ""} ✔` : "") +
    (deja.length ? `${neufs.length ? " · " : ""}déjà présent${deja.length > 1 ? "s" : ""} : ${deja.map(r => r.nom).join(", ")}` : ""));
  setTimeout(() => { state.ingSurligne = null; document.querySelectorAll(".surligne").forEach(x => x.classList.remove("surligne")); }, 6000);
}
// Propose des ingrédients maison au serveur : après validation, ils deviennent des références pour tous
async function proposerIngredients(ids) {
  if (!state.serveur) { toast("Pas de serveur configuré (onglet Réglages)."); return; }
  const liste = state.mesIngredients.filter(i => ids.includes(i.id)).map(i => Object.assign({}, i,
    state.prix[i.id] && state.prix[i.id].source === "toi" ? { conv: state.prix[i.id].conv ?? i.conv, bio: state.prix[i.id].bio ?? i.bio } : {},
    { theme: classementDe(i)[0], forme: classementDe(i)[1] }));
  if (!liste.length) return;
  try {
    const r = await apiServeur("/api/ingredients", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ingredients: liste }) });
    for (const i of liste) if (!state.proposes.includes(i.id)) state.proposes.push(i.id);
    sauver(); rendreIngredients();
    toast(r.proposes ? `Merci ! ${r.proposes} ingrédient${r.proposes > 1 ? "s" : ""} proposé${r.proposes > 1 ? "s" : ""}, à valider avant de devenir une référence pour tous.` + (r.deja ? ` (${r.deja} déjà connu${r.deja > 1 ? "s" : ""})` : "")
      : "Déjà connu du serveur ou déjà en attente de vérification.");
  } catch (e) { toast("Envoi impossible : " + e.message); }
}

function supprimerIngredient(id) {
  const utilise = state.mesRecettes.filter(r => (r.ingr || []).some(([i]) => i === id));
  if (utilise.length) { toast(`Utilisé dans : ${utilise.map(r => r.nom).join(", ")}. Retire-le d'abord de ces recettes.`); return; }
  const i = state.mesIngredients.find(x => x.id === id); if (!i) return;
  if (!confirm(`Supprimer « ${i.nom} » ?`)) return;
  state.mesIngredients = state.mesIngredients.filter(x => x.id !== id);
  delete state.prix[id];
  sauver(); rendreIngredients(); toast(`« ${i.nom} » supprimé`);
}

// ---------- Rendu : Ingrédients ----------
function rendreIngredients() {
  const el = $("#ingredients");
  const tous = [...ingredients().values()];
  const q = cleNom(state.rechercheIng || "");
  const filtre = q ? "tout" : (state.filtreThemeIng || "tout");
  const dansFiltre = i => filtre === "tout" || (filtre === "__mes" ? i.perso : classementDe(i)[0] === filtre);
  const liste = tous.filter(i => (!q || cleNom(i.nom).includes(q)) && dansFiltre(i));
  const mes = tous.filter(i => i.perso).length;
  const puces = [["tout", "Tous", "", tous.length], ...(mes ? [["__mes", "Mes ingrédients", "⭐", mes]] : []),
    ...THEMES.map(([k, n, e]) => [k, n, e, tous.filter(i => classementDe(i)[0] === k).length])]
    .filter(p => p[3]).map(([k, n, e, nb]) => `<button class="puce ${filtre === k ? "actif" : ""}" data-filtre-ing="${k}">${e} ${esc(n)} <small>${nb}</small></button>`).join("");

  let html = `<div class="carte"><h2>Ingrédients et prix (${tous.length})</h2>
    <div class="rangee"><input type="text" id="recherche-ing" placeholder="🔎 Rechercher un ingrédient…" value="${esc(state.rechercheIng || "")}">
      <button class="btn" data-action="ajouter-ingredients" style="flex:0 0 auto">➕ Ajouter</button></div>
    <div class="puces">${puces}</div>
    <p class="aide">Prix au kg, au litre ou à la pièce : touche un prix pour le corriger.</p>
    <details class="infos-prix"><summary>D'où viennent les prix ?</summary>
      <p class="aide">Les fruits et légumes peuvent être mis à jour avec <strong>${LIEN_OP}</strong> : des prix relevés en magasin par des particuliers (base libre d'${LIEN_OFF}, sans lien avec les enseignes). Les autres sont des estimations, que tu peux corriger.</p>
      ${state.prixServeur ? `<p class="aide">Prix reçus du serveur Panki Popote le ${esc(state.prixServeur.date || "?")} · zone : ${esc(descriptionZone())}. Touche « Open Prices » sous un ingrédient pour voir les relevés magasin par magasin.</p>`
        : `<div class="btns"><button class="btn secondaire" data-action="openprices">🔄 Mettre à jour avec Open Prices</button></div>`}
      <p class="aide" id="op-etat"></p>
      ${blocTicket()}
    </details></div>`;

  if (!liste.length) {
    html += `<div class="carte vide"><p>Aucun ingrédient ne correspond.</p><button class="btn" data-action="ajouter-ingredients">➕ L'ajouter</button></div>`;
  } else {
    // regroupement thème > forme, dans l'ordre du sélecteur
    const ordreTheme = k => k === "__mes" ? -1 : THEMES.findIndex(t => t[0] === k);
    const groupes = new Map();
    for (const i of liste) {
      const [th, fo] = filtre === "__mes" ? ["__mes", ""] : classementDe(i);
      const cle = th + "|" + fo;
      if (!groupes.has(cle)) groupes.set(cle, { th, fo, items: [] });
      groupes.get(cle).items.push(i);
    }
    const tri = [...groupes.values()].sort((a, b) => ordreTheme(a.th) - ordreTheme(b.th) ||
      (THEMES.find(t => t[0] === a.th)?.[3].indexOf(a.fo) ?? 0) - (THEMES.find(t => t[0] === b.th)?.[3].indexOf(b.fo) ?? 0));
    let themeCourant = null;
    for (const g of tri) {
      const t = g.th === "__mes" ? ["__mes", "Mes ingrédients", "⭐", [""]] : THEMES.find(x => x[0] === g.th);
      if (g.th !== themeCourant) {
        if (themeCourant !== null) html += `</div>`;
        themeCourant = g.th;
        html += `<div class="carte groupe-ing"><h3>${t[2]} ${esc(t[1])}</h3>`;
      }
      if (t[3].length > 1 && g.fo) html += `<div class="forme-titre">${esc(g.fo)}</div>`;
      for (const i of g.items.sort((a, b) => a.nom.localeCompare(b.nom))) html += ligneIngredient(i);
    }
    html += `</div>`;
  }
  el.innerHTML = html;
  const champ = $("#recherche-ing");
  champ.oninput = () => { state.rechercheIng = champ.value; rendreIngredients(); const c = $("#recherche-ing"); c.focus(); c.setSelectionRange(c.value.length, c.value.length); };
}

function ligneIngredient(i) {
  const surl = state.ingSurligne && state.ingSurligne.has(i.id);
  const source = i.source === "openprices"
    ? `<a href="#" data-releves="${esc(i.id)}">Open Prices${libelleEchelle(i.echelle)}</a>${i.releves ? ` · ${i.releves.conv + i.releves.bio} relevés` : ""}`
    : i.source === "toi" || i.perso ? "prix saisi par toi" : "estimation";
  return `<div class="ing-ligne${surl ? " surligne" : ""}">
    <div class="ing-nom"><strong>${esc(i.nom)}</strong>${i.perso ? ' <span class="badge perso">maison</span>' : ""}${i.perso && state.proposes.includes(i.id) ? ' <span class="badge">proposé · en attente</span>' : ""}${i.partage ? ' <span class="badge partagee">communauté</span>' : ""}
      ${i.perso && state.serveur && !state.proposes.includes(i.id) ? `<button class="lien proposer" data-proposer-ing="${esc(i.id)}">📤 Proposer à tout le monde</button>` : ""}
      <small class="aide">par ${esc(i.unite)} · ${source}</small></div>
    <label class="ing-prix">conv.<input type="number" step="0.01" min="0" inputmode="decimal" data-prix="${esc(i.id)}" data-type="conv" value="${i.conv}"></label>
    <label class="ing-prix bio">bio<input type="number" step="0.01" min="0" inputmode="decimal" data-prix="${esc(i.id)}" data-type="bio" value="${i.bio}"></label>
    ${i.perso ? `<button class="icone" title="Supprimer" data-supprimer-ing="${esc(i.id)}">🗑️</button>` : `<span class="ing-vide"></span>`}
  </div>`;
}

// ---------- Rendu : Réglages ----------
function rendreReglages() {
  const R = state.reglages;
  $("#reglages").innerHTML = `<div class="carte"><h2>Réglages</h2>
    <div class="rangee"><div><label>Personnes</label><input type="number" min="1" max="12" data-reglage="personnes" value="${R.personnes}"></div>
    <div><label>Jours</label><input type="number" min="1" max="7" data-reglage="jours" value="${R.jours}"></div></div>
    <label>Budget de la semaine (€)</label><input type="number" min="0" step="5" data-reglage="budget" value="${R.budget}">
    <label>Repas à prévoir</label>
    <label class="case"><input type="checkbox" data-repas="midi" ${R.repas.includes("midi") ? "checked" : ""}> Midi</label>
    <label class="case"><input type="checkbox" data-repas="soir" ${R.repas.includes("soir") ? "checked" : ""}> Soir</label>
    <label>Saison (mois)</label><select data-reglage="mois">${NOMS_MOIS.map((m, k) => `<option value="${k + 1}" ${R.mois === k + 1 ? "selected" : ""}>${m}</option>`).join("")}</select>
    </div>
    <div class="carte" id="carte-foyer"><h2>🏠 Foyer partagé</h2>${htmlFoyer()}</div>
    <div class="carte"><h2>Régime et goûts</h2>${htmlRegimeGouts()}</div>
    <div class="carte"><h2>Équilibre des menus</h2>
    <p class="aide">Panki Popote estime les calories et les nutriments de chaque plat d'après la ${MENTION_CIQUAL}. Coche un ou plusieurs objectifs : les plats qui vont dans ce sens sortiront plus souvent.</p>
    ${Object.entries(OBJECTIFS).map(([k, o]) => `<label class="case"><input type="checkbox" data-objectif="${k}" ${(R.objectifs || []).includes(k) ? "checked" : ""}> ${o.nom}</label>`).join("")}
    <label class="case"><input type="checkbox" data-suivi-calories ${R.suiviCalories ? "checked" : ""}> Afficher les calories de chaque jour, avec la portion mangée</label>
    ${R.suiviCalories ? `<label class="champ-repere">Repère par jour (facultatif) <input type="number" inputmode="numeric" min="0" step="50" placeholder="ex. 2000" value="${R.repereKcal || ""}" data-repere-kcal> kcal</label>
    <p class="aide">Le total ne compte que les repas du menu (pas le petit-déjeuner ni les en-cas). Le repère dépend de chacun : âge, taille, activité…</p>` : ""}
    <p class="aide">💡 Cholestérol : les conseils portent surtout sur les <strong>graisses saturées</strong> (à réduire) et les <strong>fibres</strong> (à augmenter), plus que sur les glucides.</p>
    <p class="aide">Ce sont des estimations, pas un avis médical : pour un régime prescrit, suis les conseils de ton médecin ou d'un·e diététicien·ne.</p></div>
    <div class="carte"><h2>Serveur Panki Popote</h2>
    <p class="aide">Le serveur partage les recettes entre utilisateurs et fournit les prix ${LIEN_OP} de ta région. Aucune donnée personnelle n'y est envoyée.</p>
    <label>Adresse du serveur</label><input type="text" id="adresse-serveur" placeholder="http://…" value="${esc(state.serveur)}">
    <h3>Où regarder les prix ?</h3>
    <p class="aide">Zone actuelle : <strong>${esc(descriptionZone())}</strong></p>
    <label>Ta ville ou ton code postal</label>
    <div class="rangee"><input type="text" id="zone-recherche" placeholder="ex. Beauvais ou 60000" value="${esc(R.zone ? R.zone.label : "")}">
      <button class="btn secondaire petit" data-action="zone-chercher" style="flex:0 0 auto">Chercher</button></div>
    <div class="btns"><button class="btn secondaire petit" data-action="zone-gps">📍 Me localiser</button>
      ${R.zone ? `<button class="btn secondaire petit" data-action="zone-effacer">Effacer la position</button>` : ""}</div>
    <label>Échelle de recherche</label>
    <select data-echelle>${[["5", "5 km autour"], ["10", "10 km autour"], ["25", "25 km autour"], ["50", "50 km autour"], ["100", "100 km autour"], ["region", "Ma région"], ["france", "France entière"]]
      .map(([v, n]) => `<option value="${v}" ${R.echelle === v ? "selected" : ""} ${!R.zone && !["region", "france"].includes(v) ? "disabled" : ""}>${n}</option>`).join("")}</select>
    ${R.echelle === "region" && !R.zone ? `<label>Ta région</label><select data-region>${(state.regions.length ? state.regions : [{ code: "france", nom: "France entière" }])
      .map(r => `<option value="${esc(r.code)}" ${R.region === r.code ? "selected" : ""}>${esc(r.nom)}</option>`).join("")}</select>` : ""}
    <p class="aide">S'il n'y a pas assez de relevés (au moins 3) dans la zone, Panki Popote élargit à la région, puis à la France. Ta position est arrondie à environ 1 km et n'est pas enregistrée sur le serveur.</p>
    <p class="aide">${esc(state.etatServeur)}</p>
    <div class="btns"><button class="btn secondaire" data-action="synchro">🔄 Synchroniser</button></div></div>
    <div class="carte"><h2>Sauvegarde et partage</h2>
    <p class="aide">Exporte tes recettes maison et tes prix pour les garder ou les partager avec quelqu'un qui utilise Panki Popote.</p>
    <div class="btns"><button class="btn secondaire" data-action="exporter">⬇️ Exporter</button>
    <label class="btn secondaire" style="margin:0;color:var(--vert)">⬆️ Importer<input type="file" id="importer" accept=".json" hidden></label>
    <button class="btn danger" data-action="reinitialiser">Tout effacer</button></div></div>`;
  $("#importer").onchange = e => importer(e.target.files[0]);
  $("#zone-recherche").onkeydown = e => { if (e.key === "Enter") chercherZone(); };
  $("#adresse-serveur").onchange = e => { state.serveur = e.target.value.trim().replace(/\/+$/, ""); sauver(); synchroniser(); };
}

function exporter() {
  const data = { app: "panki", version: 1, mesRecettes: state.mesRecettes, mesIngredients: state.mesIngredients, prix: state.prix };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = "panki-recettes.json"; a.click();
}
function importer(fichier) {
  if (!fichier) return;
  fichier.text().then(t => {
    const d = JSON.parse(t);
    let nR = 0, nI = 0;
    for (const i of d.mesIngredients || []) if (!ingredients().has(i.id)) { state.mesIngredients.push(i); nI++; }
    for (const r of d.mesRecettes || []) if (!recette(r.id)) { state.mesRecettes.push(r); nR++; }
    Object.assign(state.prix, d.prix || {});
    sauver(); rendreTout(); toast(`${nR} recette(s) et ${nI} ingrédient(s) importés`);
  }).catch(() => toast("Fichier illisible."));
}

// ---------- Open Prices ----------
// Prix relevés par des particuliers (prices.openfoodfacts.org, licence ODbL).
// On garde les relevés en France des 2 dernières années, et on prend la médiane bio / non bio.
const OP_API = "https://prices.openfoodfacts.org/api/v1/prices";
const OP_MIN_RELEVES = 3;
const mediane = a => { const b = a.slice().sort((x, y) => x - y); const n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
function estEnFrance(loc) {
  if (!loc) return false;
  return (loc.osm_address_country_code || "").toUpperCase() === "FR" || /france/i.test(loc.osm_address_country || "");
}
async function prixOpenPrices(id, unite) {
  const parUnite = unite === "kg" ? "KILOGRAM" : unite === "pièce" ? "UNIT" : null;
  if (!parUnite) return null;
  const limite = new Date(); limite.setFullYear(limite.getFullYear() - 2);
  const conv = [], bio = [];
  for (const tag of OPEN_PRICES_CATEGORIES[id] || []) {
    const url = `${OP_API}?category_tag=${encodeURIComponent(tag)}&currency=EUR&size=100&order_by=-date`;
    const rep = await fetch(url, { headers: { Accept: "application/json" } });
    if (!rep.ok) continue;
    const data = await rep.json();
    for (const p of data.items || []) {
      if (p.price_per !== parUnite || !(p.price > 0) || !estEnFrance(p.location)) continue;
      if (p.date && new Date(p.date) < limite) continue;
      ((p.labels_tags || []).includes("en:organic") ? bio : conv).push(p.price);
    }
  }
  const r = { releves: { conv: conv.length, bio: bio.length } };
  if (conv.length >= OP_MIN_RELEVES) r.conv = Math.round(mediane(conv) * 100) / 100;
  if (bio.length >= OP_MIN_RELEVES) r.bio = Math.round(mediane(bio) * 100) / 100;
  return r;
}
async function majOpenPrices() {
  const etat = $("#op-etat");
  const ing = ingredients();
  const ids = Object.keys(OPEN_PRICES_CATEGORIES).filter(id => ing.has(id));
  let maj = 0, k = 0;
  try {
    for (const id of ids) {
      k++; if (etat) etat.textContent = `Interrogation d'Open Prices… ${k}/${ids.length}`;
      const i = ing.get(id);
      const p = state.prix[id] || {};
      if (p.source === "toi") continue; // on ne touche pas aux prix corrigés à la main
      const r = await prixOpenPrices(id, i.unite);
      if (!r || (r.conv == null && r.bio == null)) continue;
      const n = Object.assign({}, p, { source: "openprices", releves: r.releves, date: new Date().toISOString().slice(0, 10) });
      if (r.conv != null) n.conv = r.conv;
      if (r.bio != null) n.bio = r.bio;
      state.prix[id] = n; maj++;
    }
    sauver(); rendreTout();
    toast(`${maj} prix mis à jour depuis Open Prices`);
  } catch (e) {
    if (etat) etat.textContent = "Le navigateur n'a pas pu joindre Open Prices. Lance plutôt le script maj_prix.py (voir LISEZMOI).";
  }
}

// ---------- Régime et goûts (Réglages + écran d'accueil) ----------
function htmlRegimeGouts() {
  const R = state.reglages, ing = ingredients();
  const regimes = Object.entries(REGIMES).map(([k, g]) =>
    `<label class="choix-regime ${R.regime === k ? "actif" : ""}"><input type="radio" name="regime" data-regime="${k}" ${R.regime === k ? "checked" : ""}>
      <strong>${g.nom}</strong><small>${g.aide}</small></label>`).join("");
  const parRayon = {};
  for (const i of [...ing.values()].sort((a, b) => a.nom.localeCompare(b.nom))) (parRayon[i.rayon] = parRayon[i.rayon] || []).push(i);
  const gouts = RAYONS.filter(r => parRayon[r]).map(rayon => `<h3>${esc(rayon)}</h3><div class="gouts">${parRayon[rayon].map(i => {
    const g = state.gouts[i.id] || 0;
    return `<button class="gout g${g}" data-gout="${esc(i.id)}" title="Clique pour changer">${g === 1 ? "👍 " : g === -1 ? "🚫 " : ""}${esc(i.nom)}</button>`;
  }).join("")}</div>`).join("");
  const dispo = recettes().filter(r => categorie(r) === "plat" && compatible(r, ing)).length;
  return `<label>Ton régime</label><div class="regimes">${regimes}</div>
    ${R.regime === "flexi" ? `<label>Repas avec viande ou poisson par semaine (au maximum)</label><input type="number" min="0" max="14" data-reglage="maxCarnes" value="${R.maxCarnes}">` : ""}
    <label class="case" style="margin-top:12px"><input type="checkbox" data-reglage="sansPorc" ${R.sansPorc || R.casher ? "checked" : ""} ${R.casher ? "disabled" : ""}> Sans porc (ni jambon ni lardons)</label>
    <label class="case"><input type="checkbox" data-reglage="casher" ${R.casher ? "checked" : ""}> Pas de viande avec du lait dans le même plat (casher)</label>
    <p class="aide">Pour une viande halal ou casher, achète-la chez ton boucher habituel : Panki Popote ne connaît pas la certification.</p>
    <label>Tes goûts</label>
    <p class="aide">Clique sur un produit : 👍 = tu aimes (ses recettes sortent plus souvent), 🚫 = tu n'en veux pas (ses recettes ne sont jamais proposées), encore une fois pour revenir à neutre.</p>
    ${gouts}
    <p class="aide" style="margin-top:10px"><strong>${dispo} recette(s)</strong> correspondent à tes choix.${dispo < 7 ? " C'est peu : les menus vont se répéter." : ""}</p>`;
}
function rendreAccueil() {
  const boite = $(".modale-boite"), y = boite.scrollTop;
  ouvrirModale(`<div class="accueil-dessin">${dessin("duo")}</div><h2>Bienvenue sur Panki Popote !</h2>
    <p>Quelques réglages pour que les menus te ressemblent. Tu pourras tout changer ensuite dans l'onglet <strong>Réglages</strong>.</p>
    <div class="rangee"><div><label>Combien de personnes ?</label><input type="number" min="1" max="12" data-reglage="personnes" value="${state.reglages.personnes}"></div>
    <div><label>Budget de la semaine (€)</label><input type="number" min="0" step="5" data-reglage="budget" value="${state.reglages.budget}"></div></div>
    <label>Repas à prévoir</label>
    <label class="case"><input type="checkbox" data-repas="midi" ${state.reglages.repas.includes("midi") ? "checked" : ""}> Midi</label>
    <label class="case"><input type="checkbox" data-repas="soir" ${state.reglages.repas.includes("soir") ? "checked" : ""}> Soir</label>
    ${htmlRegimeGouts()}
    <div class="btns"><button class="btn" data-action="fin-accueil">Enregistrer et créer ma semaine</button></div>`);
  $(".modale-boite").classList.add("accueil");
  boite.scrollTop = y;
}
function rafraichirRegime() {
  sauver();
  if (state.accueilOuvert) rendreAccueil(); else rendreReglages();
  rendreRecettes();
}

// ---------- Zone géographique des prix ----------
const GEO = "https://data.geopf.fr/geocodage";   // géocodage public de l'IGN (Base Adresse Nationale)
const arrondi = x => Math.round(x * 100) / 100;  // ~1 km
function paramsZone() {
  const R = state.reglages, p = new URLSearchParams();
  if (R.zone && R.zone.cp) p.set("cp", R.zone.cp);
  if (R.zone && /^\d+$/.test(R.echelle)) { p.set("lat", arrondi(R.zone.lat)); p.set("lon", arrondi(R.zone.lon)); p.set("rayon", R.echelle); }
  else if (R.echelle === "region" && !R.zone) p.set("region", R.region);
  else if (R.echelle === "france") { p.delete("cp"); }
  return p.toString();
}
function descriptionZone() {
  const R = state.reglages;
  if (R.echelle === "france") return "France entière";
  if (R.echelle === "region") return R.zone ? `région de ${R.zone.label}` : nomRegion(R.region);
  return R.zone ? `${R.echelle} km autour de ${R.zone.label}` : "France entière";
}
function libelleEchelle(e) {
  if (!e) return "";
  const v = [e.conv, e.bio];
  return v.includes("zone") ? " (près de chez toi)" : v.includes("region") ? " (ta région)" : "";
}
async function choisirZone(zone) {
  state.reglages.zone = zone;
  if (!/^\d+$/.test(state.reglages.echelle)) state.reglages.echelle = "25";
  sauver(); await synchroniser(); toast("Zone : " + zone.label);
}
async function chercherZone() {
  const q = ($("#zone-recherche").value || "").trim();
  if (q.length < 2) { toast("Tape une ville ou un code postal."); return; }
  try {
    const r = await fetch(`${GEO}/search?q=${encodeURIComponent(q)}&index=address&type=municipality&limit=1`).then(r => r.json());
    const f = r.features && r.features[0];
    if (!f) { toast("Ville introuvable."); return; }
    const [lon, lat] = f.geometry.coordinates;
    await choisirZone({ label: `${f.properties.city || f.properties.name} (${f.properties.postcode || ""})`, lat, lon, cp: f.properties.postcode || "" });
  } catch (e) { toast("Recherche impossible : " + e.message); }
}
function localiser() {
  if (!navigator.geolocation) { toast("Ton navigateur ne permet pas la localisation."); return; }
  navigator.geolocation.getCurrentPosition(async pos => {
    const lat = pos.coords.latitude, lon = pos.coords.longitude;
    let label = "ma position", cp = "";
    try {
      const r = await fetch(`${GEO}/reverse?lon=${lon}&lat=${lat}&index=address&limit=1`).then(r => r.json());
      const f = r.features && r.features[0];
      if (f) { cp = f.properties.postcode || ""; label = `${f.properties.city || "ma position"} (${cp})`; }
    } catch (e) { /* on garde la position sans nom de ville */ }
    await choisirZone({ label, lat, lon, cp });
  }, () => toast("Localisation refusée ou impossible."), { timeout: 15000, maximumAge: 600000 });
}
function blocTicket() {
  return `<p><strong>🧾 Tu as un ticket de caisse ?</strong></p>
    <p class="aide">Ajoute-le sur ${LIEN_OP} : tes prix enrichissent la base commune (et ceux de Panki Popote pour ta zone dès le lendemain). Il faut un compte ${LIEN_OFF}, gratuit. Prends le ticket en photo en entier, bien à plat.</p>
    <div class="btns"><a class="btn secondaire petit" href="https://prices.openfoodfacts.org/" target="_blank" rel="noopener">Ajouter mon ticket sur Open Prices ↗</a></div>`;
}
async function voirReleves(id) {
  const i = ingredients().get(id); if (!i || !state.serveur) return;
  ouvrirModale(`<h2>${esc(i.nom)}</h2><p class="aide">Chargement des relevés…</p>`);
  try {
    const d = await apiServeur(`/api/releves?ingredient=${encodeURIComponent(id)}&${paramsZone()}`);
    const portee = { zone: descriptionZone(), region: "ta région", france: "France entière" }[d.echelle] || d.echelle;
    const lignes = d.releves.map(r => `<tr><td>${esc(r.magasin || "?")}<br><small class="aide">${esc(r.ville || "")}${r.distance != null ? ` · ${r.distance} km` : ""}</small></td>
      <td>${euros(r.prix)}${i.unite === "kg" ? "/kg" : ""}</td><td>${r.bio ? '<span class="badge bio">bio</span>' : ""}</td><td><small class="aide">${esc(r.date || "")}</small></td></tr>`).join("");
    ouvrirModale(`<h2>${esc(i.nom)} : prix relevés</h2>
      <p class="aide">${d.total} relevé(s) · ${esc(portee)}${d.echelle !== "zone" && /^\d+$/.test(state.reglages.echelle) ? " (aucun relevé dans ta zone, on a élargi)" : ""}</p>
      <p>Prix retenu : <strong>${euros(i.conv)}</strong> en conventionnel, <strong>${euros(i.bio)}</strong> en bio (médianes).</p>
      <table><tr><th>Magasin</th><th>Prix</th><th></th><th>Date</th></tr>${lignes}</table>
      <p class="aide">Source : ${LIEN_OP} / ${LIEN_OFF} (licence ODbL).</p>${blocTicket()}`);
  } catch (e) { ouvrirModale(`<h2>${esc(i.nom)}</h2><p class="aide">Impossible de charger les relevés (${esc(e.message)}).</p>`); }
}

// ---------- Serveur Panki Popote ----------
const nomRegion = code => (state.regions.find(r => r.code === code) || { nom: code === "france" ? "France entière" : code }).nom;
async function apiServeur(chemin, options) {
  const rep = await fetch(state.serveur + chemin, options);
  const data = await rep.json().catch(() => ({}));
  if (!rep.ok) throw new Error(data.erreur || "erreur " + rep.status);
  return data;
}
async function synchroniser() {
  if (!state.serveur) { state.etatServeur = "Pas de serveur configuré : l'appli fonctionne seule."; rendreReglages(); return; }
  try {
    const [rec, prix, regions] = await Promise.all([
      apiServeur("/api/recettes"),
      apiServeur("/api/prix?" + paramsZone()),
      apiServeur("/api/regions"),
    ]);
    state.partagees = { recettes: rec.recettes || [], ingredients: rec.ingredients || [] };
    // un ingrédient proposé puis validé devient une référence : on retire la copie locale
    const valides = new Set(state.partagees.ingredients.map(i => i.id));
    const devenus = state.mesIngredients.filter(i => valides.has(i.id) && state.proposes.includes(i.id));
    if (devenus.length) {
      state.mesIngredients = state.mesIngredients.filter(i => !devenus.includes(i));
      state.proposes = state.proposes.filter(id => !valides.has(id));
      setTimeout(() => toast(`${devenus.map(i => i.nom).join(", ")} : validé${devenus.length > 1 ? "s" : ""}, c'est maintenant une référence pour tout le monde 🎉`), 800);
    }
    state.prixServeur = prix && prix.prix && Object.keys(prix.prix).length ? prix : null;
    state.regions = regions || [];
    apiServeur("/api/votes").then(v => { state.votes = v.votes || {}; LS.set("votes", state.votes); }).catch(() => {});
    state.etatServeur = `Connecté · ${state.partagees.recettes.length} recette(s) partagée(s) · prix du ${prix.date || "(pas encore calculés)"}`;
    // une recette supprimée du serveur ne doit pas casser le menu
    if (state.plan) state.plan = state.plan.filter(s => recette(s.recette));
  } catch (e) {
    state.etatServeur = "Serveur injoignable (" + e.message + ") : on garde les dernières données reçues.";
  }
  sauver(); rendreTout();
}
function boutonPartage(r) {
  if (!state.serveur) return "";
  const e = state.envois[r.id];
  if (e) return `<span class="aide">📤 Partagée le ${esc(e.date)} — ${state.partagees.recettes.some(x => x.id === e.id) ? "validée et visible par tous ✔" : "en attente de validation"}</span>`;
  return `<button class="btn" data-partager="${esc(r.id)}">📤 Partager</button>`;
}
async function partager(id) {
  const r = state.mesRecettes.find(x => x.id === id); if (!r) return;
  const ids = new Set(r.ingr.map(([i]) => i));
  const nouveaux = state.mesIngredients.filter(i => ids.has(i.id)).map(i => Object.assign({}, i, state.prix[i.id] && state.prix[i.id].source === "toi" ? { conv: state.prix[i.id].conv ?? i.conv, bio: state.prix[i.id].bio ?? i.bio } : {}));
  const recetteEnvoyee = { nom: r.nom, portions: r.portions, temps: r.temps, mois: r.mois, vege: ["vegan", "vege"].includes(regimeRecette(r)), categorie: categorie(r), ingr: r.ingr, etapes: r.etapes };
  try {
    const rep = await apiServeur("/api/recettes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recette: recetteEnvoyee, ingredients: nouveaux }) });
    state.envois[id] = { id: rep.id, date: new Date().toLocaleDateString("fr-FR") };
    sauver(); voirRecette(id); toast("Recette envoyée, elle sera visible après validation ✔");
  } catch (e) { toast("Envoi impossible : " + e.message); }
}

// ---------- Modale ----------
function ouvrirModale(html) { $("#modale-contenu").innerHTML = html; $("#modale").classList.remove("cache"); }
function fermerModale() { $("#modale").classList.add("cache"); fermerChoix(); }

// ---------- Événements ----------
// ---------- Mascottes : un personnage par onglet ----------
const MASCOTTE_ONGLET = {
  semaine: ["chef", "Le chef T-rex a préparé ta semaine."],
  courses: ["courses", "Panier prêt ? On file faire les courses !"],
  placard: ["carrousel", "Voyons ce qu'il reste dans le placard !"],
  recettes: ["cocotte", "Qu'est-ce qu'on mijote aujourd'hui ?"],
  ingredients: ["carrousel", "Des prix citoyens, relevés près de chez toi."],
  reglages: ["reglages", "Dis-nous ce que tu aimes, et ce que tu n'aimes pas."],
  projet: ["calin", "Merci de faire vivre Panki Popote !"],
};
const dessin = cle => (typeof MASCOTTES !== "undefined" && MASCOTTES[cle]) || "";
function afficherMascotte(onglet) {
  const [cle, phrase] = MASCOTTE_ONGLET[onglet] || MASCOTTE_ONGLET.semaine;
  const el = $("#mascotte"); if (!el) return;
  el.innerHTML = `<div class="mascotte-dessin anime" title="Coucou !">${dessin(cle)}</div><p>${esc(phrase)}</p>`;
}
// Toucher la mascotte rejoue son animation
document.addEventListener("click", e => {
  const m = e.target.closest(".mascotte-dessin"); if (!m) return;
  m.classList.remove("anime"); void m.offsetWidth; m.classList.add("anime");
});

function changerOnglet(nom) {
  document.querySelectorAll("#onglets button").forEach(b => b.classList.toggle("actif", b.dataset.onglet === nom));
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("actif", p.id === nom));
  window.scrollTo(0, 0);
  afficherMascotte(nom);
  if (typeof rendreCredits === "function") rendreCredits();
}

document.addEventListener("click", e => {
  const lien = e.target.closest("[data-releves]");
  if (lien) { e.preventDefault(); voirReleves(lien.dataset.releves); return; }
  const t = e.target.closest("button, [data-voir], [data-onglet-lien]");
  if (!t) {
    if (e.target.classList.contains("modale-fond") && !state.accueilOuvert) fermerModale();
    return;
  }
  const d = t.dataset;
  if (d.onglet) changerOnglet(d.onglet);
  else if (d.ongletLien) changerOnglet(d.ongletLien);
  else if (d.mode) { state.reglages.mode = d.mode; sauver(); rendreTout(); }
  else if (d.remplacer !== undefined) remplacer(+d.remplacer);
  else if (d.voir) voirRecette(d.voir);
  else if (d.bio) { if (state.bioChoisis.has(d.bio)) state.bioChoisis.delete(d.bio); else state.bioChoisis.add(d.bio); sauver(); rendreTout(); }
  else if (d.supprimerRecette) { if (confirm("Supprimer cette recette ?")) { state.mesRecettes = state.mesRecettes.filter(r => r.id !== d.supprimerRecette); if (state.plan) state.plan = state.plan.filter(s => recette(s.recette)); sauver(); fermerModale(); rendreTout(); } }
  else if (d.modifierRecette) formulaireRecette(d.modifierRecette);
  else if (d.enregistrerRecette !== undefined) enregistrerRecette(d.enregistrerRecette);
  else if (t.classList.contains("fermer")) { if (state.accueilOuvert) { state.reglages.accueilFait = true; state.accueilOuvert = false; $(".modale-boite").classList.remove("accueil"); sauver(); rendreTout(); } fermerModale(); }
  else if (d.action === "generer") generer();
  else if (d.action === "ajouter-recette") formulaireRecette(null);
  else if (d.action === "creer-ing-recette") validerIngRecette(t);
  else if (d.action === "annuler-ing-recette") annulerIngRecette(t);
  else if (d.action === "ajouter-ingredients") { e.preventDefault(); formulaireIngredients(); }
  else if (d.action === "fiche-plus") { $("#fiches").insertAdjacentHTML("beforeend", ficheIngredient()); $("#fiches .fiche-ing:last-child .fi-nom").focus(); }
  else if (d.action === "enregistrer-ingredients") enregistrerIngredients();
  else if (d.supprimerIng) supprimerIngredient(d.supprimerIng);
  else if (d.proposerIng) proposerIngredients([d.proposerIng]);
  else if (d.action === "envoyer-message") envoyerMessage();
  else if (d.action === "aller-idees") { changerOnglet("projet"); setTimeout(() => { const b = $("#boite-idees"); if (b) { b.scrollIntoView({ behavior: "smooth" }); $("#msg-texte").focus(); } }, 100); }
  else if (d.filtreIng) { state.filtreThemeIng = d.filtreIng; rendreIngredients(); }
  else if (d.action === "ligne-ingr") { $("#f-ingr").insertAdjacentHTML("beforeend", ligneIngr()); ouvrirChoix($("#f-ingr .f-ligne:last-child")); }
  else if (d.action === "choisir-ing") ouvrirChoix(t.closest(".f-ligne"));
  else if (d.action === "retirer-ligne") { const l = t.closest(".f-ligne"); if (l.nextElementSibling && l.nextElementSibling.classList.contains("f-nouvel")) l.nextElementSibling.remove(); l.remove(); }
  else if (d.action === "choix-fermer") fermerChoix();
  else if (d.action === "choix-creer") { const l = choix.ligne, n = choix.q.trim(); fermerChoix(); nouvelIngredient(l, n); }
  else if (d.ciTheme) { choix.theme = d.ciTheme; choix.forme = null; rendreChoix(); }
  else if (d.ciForme) { choix.forme = d.ciForme; rendreChoix(); }
  else if (d.ciRetour) { if (d.ciRetour === "racine") choix.theme = null; choix.forme = null; rendreChoix(); }
  else if (d.ciIng) choisirIng(d.ciIng);
  else if (d.avis) changerAvis(d.avis, d);
  else if (d.action === "ranger-achats") rangerAchats();
  else if (d.action === "foyer-creer") creerFoyer();
  else if (d.action === "foyer-rejoindre") rejoindreFoyer($("#code-foyer").value);
  else if (d.action === "foyer-quitter") quitterFoyer();
  else if (d.action === "foyer-copier") navigator.clipboard.writeText(lienFoyer()).then(() => toast("Lien copié ✔"), () => toast("Copie impossible"));
  else if (d.action === "foyer-inviter") { if (navigator.share) navigator.share({ title: "Rejoins notre foyer Panki Popote", text: "Pour partager nos menus et notre liste de courses :", url: lienFoyer() }).catch(() => {}); else navigator.clipboard.writeText(lienFoyer()).then(() => toast("Lien copié ✔")); }
  else if (d.cuisine !== undefined) basculerCuisine(+d.cuisine);
  else if (d.action === "placard-choisir") choisirPourPlacard();
  else if (d.action === "placard-annuler") { $("#placard-qte-choix").innerHTML = ""; }
  else if (d.placardAjout) ajouterDepuisChoix(d.placardAjout, d.q !== undefined ? +d.q : undefined);
  else if (d.placardPas) { const i = ingredients().get(d.placardPas); if (i) { ajouterPlacard(i.id, (+d.sens) * (PAS_PLACARD[i.unite] || 1)); sauver(); rendrePlacard(); rendreCourses(); } }
  else if (d.placardRetirer) { delete state.placard[d.placardRetirer]; sauver(); rendrePlacard(); rendreCourses(); }
  else if (d.action === "placard-vider") { if (confirm("Vider tout le placard ?")) { state.placard = {}; sauver(); rendrePlacard(); rendreCourses(); } }
  else if (d.action === "enregistrer-semaine") enregistrerSemaine();
  else if (d.action === "semaine-suivante") semaineSuivante();
  else if (d.action === "imprimer") imprimerSemaine();
  else if (d.action === "agenda") exporterAgenda();
  else if (d.semaineOuvrir) ouvrirSemaine(d.semaineOuvrir);
  else if (d.semainePdf) imprimerSemaine(d.semainePdf);
  else if (d.semaineAgenda) exporterAgenda(d.semaineAgenda);
  else if (d.semaineSuppr) { if (confirm("Supprimer cette semaine enregistrée ?")) { state.semaines = state.semaines.filter(x => x.id !== d.semaineSuppr); sauver(); rendreSemaine(); } }
  else if (d.action === "copier") { navigator.clipboard.writeText(texteListe()).then(() => toast("Liste copiée ✔"), () => toast("Copie impossible")); }
  else if (d.action === "exporter") exporter();
  else if (d.action === "openprices") majOpenPrices();
  else if (d.action === "synchro") synchroniser();
  else if (d.action === "fermer-banniere") { state.reglages.banniereFermee = true; sauver(); rendreSemaine(); }
  else if (d.action === "partage-natif") { navigator.share({ title: "Panki Popote", text: MESSAGE_PARTAGE, url: urlProjet() }).catch(() => {}); }
  else if (d.filtreCat) { state.filtreCat = d.filtreCat; rendreRecettes(); }
  else if (d.action === "zone-chercher") chercherZone();
  else if (d.action === "zone-gps") localiser();
  else if (d.action === "zone-effacer") { state.reglages.zone = null; if (/^\d+$/.test(state.reglages.echelle)) state.reglages.echelle = "region"; sauver(); synchroniser(); }
  else if (d.gout) { const g = state.gouts[d.gout] || 0; const n = g === 0 ? 1 : g === 1 ? -1 : 0; if (n) state.gouts[d.gout] = n; else delete state.gouts[d.gout]; rafraichirRegime(); }
  else if (d.action === "fin-accueil") { state.reglages.accueilFait = true; state.accueilOuvert = false; $(".modale-boite").classList.remove("accueil"); fermerModale(); sauver(); generer(); }
  else if (d.partager) partager(d.partager);
  else if (d.action === "reinitialiser") { if (confirm("Effacer tes recettes maison, tes prix et ton menu ?")) { localStorage.clear(); location.reload(); } }
});

document.addEventListener("keydown", e => { if (e.key === "Escape" && choix) { fermerChoix(); e.stopPropagation(); } });
document.addEventListener("input", e => {
  if (e.target.classList.contains("fi-nom")) { devinerFiche(e.target); return; }
  const t = e.target, k = t.dataset.curseur;
  if (!k) return;
  const v = +t.value;
  state.reglages[k] = v;
  const lab = document.getElementById("val-" + k); if (lab) lab.textContent = v;
  if (k === "budget" || k === "personnes") majDirect();
  sauver();
});

document.addEventListener("change", e => {
  const t0 = e.target;
  if (t0.dataset.curseur) {
    // au relâchement : les curseurs qui changent le nombre de repas refont la semaine
    if (["jours", "maxCarnes"].includes(t0.dataset.curseur)) generer();
    else { rendreSemaine(); rendreCourses(); rendreReglages(); }
    return;
  }

  const t = e.target, d = t.dataset;
  if (t.classList.contains("fi-type") || t.classList.contains("fi-rayon")) { t.dataset.touche = "1"; return; }
  if (d.achete) { t.checked ? state.achetes.add(d.achete) : state.achetes.delete(d.achete); sauver(); rendreCourses(); }
  else if (d.prix) {
    const v = parseFloat(t.value); if (isNaN(v)) return;
    state.prix[d.prix] = Object.assign({}, state.prix[d.prix], { [d.type]: v, source: "toi" });
    const perso = state.mesIngredients.find(i => i.id === d.prix); if (perso) perso[d.type] = v;
    sauver(); rendreSemaine(); rendreCourses(); rendreCredits();
  }
  else if (t.matches("[data-echelle]")) { state.reglages.echelle = t.value; sauver(); synchroniser(); }
  else if (d.regime) { state.reglages.regime = d.regime; rafraichirRegime(); }
  else if (d.region !== undefined && t.matches("[data-region]")) { state.reglages.region = t.value; sauver(); synchroniser(); }
  else if (d.repas) {
    const s = new Set(state.reglages.repas); t.checked ? s.add(d.repas) : s.delete(d.repas);
    state.reglages.repas = ["midi", "soir"].filter(m => s.has(m)); sauver();
    if (state.accueilOuvert) rendreAccueil();
  }
  else if (d.placardQte) {
    const i = ingredients().get(d.placardQte); if (!i) return;
    const v = parseFloat(t.value.replace(",", "."));
    if (isNaN(v)) { rendrePlacard(); return; }
    if (v <= 0) delete state.placard[i.id]; else state.placard[i.id] = v / uniteSaisie(i.unite)[1];
    sauver(); rendrePlacard(); rendreCourses();
  }
  else if (t.hasAttribute("data-debut")) { if (t.value) { state.debut = t.value; sauver(); rendreSemaine(); } }
  else if (t.hasAttribute("data-suivi-calories")) { state.reglages.suiviCalories = t.checked; sauver(); rendreReglages(); rendreSemaine(); }
  else if (t.hasAttribute("data-repere-kcal")) { const v = parseInt(t.value, 10); state.reglages.repereKcal = v > 0 ? v : 0; sauver(); rendreSemaine(); }
  else if (d.portion !== undefined) { const sl = state.plan[+d.portion]; if (sl) { const k = cleRepas(sl); if (+t.value === 1) delete state.portions[k]; else state.portions[k] = +t.value; sauver(); rendreSemaine(); } }
  else if (d.objectif) {
    const s = new Set(state.reglages.objectifs || []); t.checked ? s.add(d.objectif) : s.delete(d.objectif);
    state.reglages.objectifs = Object.keys(OBJECTIFS).filter(o => s.has(o)); sauver(); rendreSemaine();
    toast("Objectif pris en compte à la prochaine génération du menu.");
  }
  else if (d.reglage) {
    const k = d.reglage;
    state.reglages[k] = t.type === "checkbox" ? t.checked : (k === "budget" ? Math.max(0, +t.value) : Math.max(1, +t.value));
    if (k === "jours") state.reglages.jours = Math.min(7, state.reglages.jours);
    if (k === "maxCarnes") state.reglages.maxCarnes = Math.max(0, +t.value || 0);
    sauver(); rendreSemaine(); rendreCourses(); rendreRecettes();
    if (["sansPorc", "casher", "maxCarnes"].includes(k)) rafraichirRegime();
  }
});

// Mention de la source dès qu'un prix Open Prices est utilisé (obligation de la licence ODbL)
function rendreCredits() {
  const utilise = [...ingredients().values()].some(i => i.source === "openprices");
  const surProjet = document.querySelector("#projet.actif");
  $("#credits").classList.toggle("cache", !utilise || !!surProjet);
}
// ---------- Partage et réseaux ----------
const urlProjet = () => (typeof PROJET !== "undefined" && PROJET.url) || location.origin;
// Sans emoji : certaines applis (WhatsApp sur ordinateur notamment) les reçoivent mal par lien et affichent « �� »
const MESSAGE_PARTAGE = "J'utilise Panki Popote pour mes menus de la semaine : gratuit, bio ou pas, sans pub et sans les grandes surfaces !";
function liensPartage() {
  const u = encodeURIComponent(urlProjet()), t = encodeURIComponent(MESSAGE_PARTAGE), tu = encodeURIComponent(MESSAGE_PARTAGE + " " + urlProjet());
  return [
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`, "#1877f2"],
    ["X / Twitter", `https://x.com/intent/post?text=${t}&url=${u}`, "#111"],
    ["Threads", `https://www.threads.net/intent/post?text=${tu}`, "#333"],
    ["Bluesky", `https://bsky.app/intent/compose?text=${tu}`, "#0a7aff"],
    ["WhatsApp", `https://wa.me/?text=${tu}`, "#1fa855"],
    ["E-mail", `mailto:?subject=${encodeURIComponent("Panki Popote")}&body=${tu}`, "#8a6d3b"],
  ];
}
function liensReseaux() {
  const R = (typeof PROJET !== "undefined" && PROJET.reseaux) || {};
  const noms = { instagram: ["Instagram", "#d6249f"], facebook: ["Facebook", "#1877f2"], twitch: ["Twitch", "#9146ff"], x: ["X / Twitter", "#111"],
    threads: ["Threads", "#333"], bluesky: ["Bluesky", "#0a7aff"], mastodon: ["Mastodon", "#6364ff"], youtube: ["YouTube", "#e00"], tiktok: ["TikTok", "#111"] };
  return Object.entries(R).filter(([k, v]) => v && noms[k]).map(([k, v]) => [noms[k][0], v, noms[k][1]]);
}
const puceReseau = ([n, u, c]) => `<a class="reseau" style="--c:${c}" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`;
function banniereFete(fermable) {
  const suivre = liensReseaux();
  return `<div class="banniere-fete">
    ${fermable ? `<button class="fermer-banniere" data-action="fermer-banniere" aria-label="Fermer">✕</button>` : ""}
    <div class="confettis anime">${dessin("calin")}</div>
    <h2>Panki Popote te plaît ? Dis-le !</h2>
    <p>Un petit mot sur tes réseaux, c'est le meilleur coup de pouce : ça fait connaître l'appli, et ça ne coûte rien.</p>
    <div class="reseaux">
      ${navigator.share ? `<button class="reseau" style="--c:#c0392b" data-action="partage-natif">📤 Partager…</button>` : ""}
      ${liensPartage().map(puceReseau).join("")}
    </div>
    ${suivre.length ? `<p class="suivre">Et pour nous suivre :</p><div class="reseaux">${suivre.map(puceReseau).join("")}</div>` : ""}
  </div>`;
}

// ---------- Rendu : le projet et les dons ----------
function rendreProjet() {
  const D = (typeof PROJET !== "undefined" && PROJET.dons) || {};
  const plateformes = [
    ["liberapay", "Don régulier sur Liberapay", "Quelques euros par mois, sans commission de la plateforme."],
    ["kofi", "Don ponctuel sur Ko-fi", "Un coup de pouce une fois, quand tu veux."],
    ["helloasso", "Don sur HelloAsso", "Plateforme française des associations, 100 % reversé."],
  ].filter(([k]) => D[k]);
  const boutons = plateformes.length
    ? plateformes.map(([k, n, a]) => `<a class="btn" href="${esc(D[k])}" target="_blank" rel="noopener">♥ ${n}</a><p class="aide">${a}</p>`).join("")
    : `<p class="aide"><em>La page de dons arrive bientôt.</em></p>`;
  const couts = ((typeof PROJET !== "undefined" && PROJET.couts) || []).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${esc(v)}</td></tr>`).join("");
  const brouillon = $("#msg-texte") ? { g: $("#msg-genre").value, t: $("#msg-texte").value, c: $("#msg-contact").value } : null;
  $("#projet").innerHTML = `
  <div class="carte projet-intro">
    <h2>Panki Popote, c'est quoi ?</h2>
    <p>Une appli pour préparer les menus de la semaine, faire ses courses et <strong>manger bien sans se ruiner</strong>, en bio, en conventionnel ou un peu des deux.</p>
    <p>Elle est née d'une envie simple : une appli de menus <strong>gratuite</strong>, qui laisse vraiment le choix du bio et qui ne dépend pas des grandes surfaces.</p>
  </div>
  <div class="carte">
    <h2>Nos engagements</h2>
    <ul class="engagements">
      <li><strong>Gratuite</strong> : toutes les fonctions sont et resteront accessibles à tous.</li>
      <li><strong>Sans publicité</strong>, et sans partenariat avec les enseignes.</li>
      <li><strong>Sans revente de données</strong> : tes menus, tes goûts et tes réglages restent sur ton téléphone. Pas de compte, pas de pistage : le serveur ne tient que des compteurs anonymes (nombre de visites, région choisie), sans cookie ni adresse IP.</li>
      <li><strong>Des prix citoyens</strong> : ils viennent d'${LIEN_OP}, une base libre alimentée par des particuliers.</li>
      <li><strong>Des recettes partagées</strong> par les utilisateurs, relues avant publication.</li>
    </ul>
  </div>
  <div class="carte">
    <h2>♥ Soutenir le projet</h2>
    <p>Panki Popote vit uniquement de dons. Quelques euros suffisent à payer le serveur, puis à développer de nouveaux services, toujours gratuits autant que possible.</p>
    <div class="dons">${boutons}</div>
    ${couts ? `<h3>Où va l'argent ?</h3><table class="couts">${couts}</table>
    <p class="aide">Les comptes seront publiés régulièrement ici. Ce qui dépasse les frais servira à améliorer l'appli.</p>` : ""}
  </div>
  ${banniereFete(false)}
  <div class="carte">
    <h2>Aider sans donner d'argent</h2>
    <ul class="engagements">
      <li>🧾 <strong>Ajoute tes tickets de caisse</strong> sur ${LIEN_OP} : les prix de ta région deviennent plus justes pour tout le monde.</li>
      <li>📤 <strong>Partage tes recettes</strong> depuis l'onglet Recettes.</li>
      <li>💬 <strong>Parles-en</strong> autour de toi, et dis-nous ce qui manque.</li>
    </ul>
    ${PROJET && PROJET.contact ? `<p>Contact : <a href="mailto:${esc(PROJET.contact)}">${esc(PROJET.contact)}</a></p>` : ""}
  </div>
  ${state.serveur ? `<div class="carte" id="boite-idees"><h2>💬 Une idée, un avis, un souci ?</h2>
    <p class="aide">Écris-nous ici : chaque message est lu. Tu peux rester anonyme.</p>
    <label>C'est plutôt…</label><select id="msg-genre"><option value="idee">💡 Une idée</option><option value="avis">⭐ Un avis</option><option value="probleme">🐞 Un problème</option><option value="autre">💬 Autre chose</option></select>
    <label>Ton message</label><textarea id="msg-texte" maxlength="3000" placeholder="Ce qui te plaît, ce qui manque, ce qui ne marche pas…"></textarea>
    <label>Ton e-mail (facultatif, seulement si tu veux une réponse)</label><input type="text" id="msg-contact" maxlength="120" inputmode="email" placeholder="ex. prenom@exemple.fr">
    <p class="aide">Ton e-mail n'est utilisé que pour te répondre, et il est effacé avec le message.</p>
    <div class="btns"><button class="btn" data-action="envoyer-message">Envoyer</button></div></div>` : ""}
  <div class="carte"><h2>Sources et licences</h2>
    <p class="aide">Prix : ${LIEN_OP} / ${LIEN_OFF} (licence ODbL) · Géolocalisation : <a href="https://geoservices.ign.fr/" target="_blank" rel="noopener">IGN</a> / <a href="https://adresse.data.gouv.fr" target="_blank" rel="noopener">Base Adresse Nationale</a> · Code : licence AGPL v3 · Recettes : CC BY-SA 4.0</p></div>`;
  if (brouillon && $("#msg-texte")) { $("#msg-genre").value = brouillon.g; $("#msg-texte").value = brouillon.t; $("#msg-contact").value = brouillon.c; }
}

async function envoyerMessage() {
  const texte = $("#msg-texte").value.trim();
  if (texte.length < 3) { toast("Écris d'abord ton message 🙂"); return; }
  const bouton = document.querySelector('[data-action="envoyer-message"]'); bouton.disabled = true;
  try {
    await apiServeur("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ genre: $("#msg-genre").value, texte, contact: $("#msg-contact").value.trim() }) });
    $("#msg-texte").value = ""; $("#msg-contact").value = "";
    toast("Merci, ton message est bien arrivé 💚");
  } catch (e) { toast("Envoi impossible : " + e.message); }
  bouton.disabled = false;
}

// ---------- Placard ----------
function uniteSaisie(u) { return u === "kg" ? ["g", 1000] : u === "L" ? ["cl", 100] : ["pièce(s)", 1]; }
function ajouterPlacard(id, q) {
  const v = (state.placard[id] || 0) + q;
  if (v > 1e-6) state.placard[id] = Math.round(v * 1000) / 1000; else delete state.placard[id];
}
function rangerAchats() {
  const { lignes } = listeCourses();
  let n = 0;
  for (const l of lignes) {
    if (!state.achetes.has(l.i.id) || l.q < 1e-6) continue;
    ajouterPlacard(l.i.id, l.i.unite === "pièce" ? Math.ceil(l.q - 0.001) : l.q); n++;
  }
  state.achetes.clear(); sauver(); rendreCourses(); rendrePlacard();
  toast(n ? `${n} article${n > 1 ? "s" : ""} rangé${n > 1 ? "s" : ""} dans le placard ✔` : "Coche d'abord ce que tu as acheté.");
}
function basculerCuisine(i) {
  const s = state.plan && state.plan[i], r = s && recette(s.recette);
  if (!r) return;
  if (!s.cuisine) {
    const pris = {};
    for (const [id, q] of besoinsRecette(r)) {
      const t = Math.min(state.placard[id] || 0, q);
      if (t > 1e-6) { pris[id] = t; ajouterPlacard(id, -t); }
    }
    s.cuisine = true; s.pris = pris;
    toast(Object.keys(pris).length ? "Bon appétit ! Les ingrédients sont sortis du placard." : "Repas noté comme cuisiné.");
  } else {
    for (const [id, q] of Object.entries(s.pris || {})) ajouterPlacard(id, q);
    s.cuisine = false; delete s.pris;
    toast("Repas remis à cuisiner : ingrédients rendus au placard.");
  }
  sauver(); rendreSemaine(); rendreCourses(); rendrePlacard();
}
function rendrePlacard() {
  const el = $("#placard"); if (!el) return;
  const ing = ingredients();
  const besoins = besoinsPlan((state.plan || []).filter(s => !s.cuisine));
  const ids = Object.keys(state.placard).filter(id => ing.get(id));
  const parRayon = {};
  for (const id of ids) { const i = ing.get(id); (parRayon[i.rayon] = parRayon[i.rayon] || []).push(i); }
  let html = `<div class="carte"><h2>🥫 Mon placard</h2>
    <p class="aide">Ce que tu as chez toi. Les achats rangés depuis la liste de courses arrivent ici ; les repas marqués 🍳 cuisinés en retirent leurs ingrédients. La liste de courses déduit ce que tu as déjà.</p>
    <div class="btns"><button class="btn" data-action="placard-choisir">➕ Ajouter un ingrédient</button></div>
    <div id="placard-qte-choix"></div></div>`;
  if (!ids.length) html += `<div class="carte vide"><p>Ton placard est vide pour l'instant.</p><p class="aide">Ajoute ce que tu as déjà, ou range tes achats depuis la liste de courses.</p></div>`;
  const ordre = Object.keys(parRayon).sort((a, b) => (RAYONS.indexOf(a) + 99) % 99 - (RAYONS.indexOf(b) + 99) % 99);
  for (const rayon of ordre) {
    html += `<div class="carte"><h3>${esc(rayon)}</h3>`;
    for (const i of parRayon[rayon].sort((a, b) => a.nom.localeCompare(b.nom))) {
      const [u, f] = uniteSaisie(i.unite), q = state.placard[i.id], besoin = besoins.get(i.id) || 0;
      const v = Math.round(q * f * 10) / 10;
      html += `<div class="ligne-placard">
        <span class="nom">${esc(i.nom)}${besoin > 1e-6 ? `<small class="${besoin > q + 1e-6 ? "manque" : "ok"}">${besoin > q + 1e-6 ? "il en faudra" : "prévu au menu :"} ${formatQte(besoin, i.unite)}</small>` : ""}</span>
        <button class="icone moins" title="Moins" data-placard-pas="${esc(i.id)}" data-sens="-1">−</button>
        <input type="text" inputmode="decimal" value="${String(v).replace(".", ",")}" data-placard-qte="${esc(i.id)}" aria-label="Quantité de ${esc(i.nom)}"><span class="unite">${u}</span>
        <button class="icone plus" title="Plus" data-placard-pas="${esc(i.id)}" data-sens="1">+</button>
        <button class="icone" title="Retirer du placard" data-placard-retirer="${esc(i.id)}">✕</button></div>`;
    }
    html += `</div>`;
  }
  if (ids.length) html += `<div class="btns"><button class="btn secondaire petit" data-action="placard-vider">Vider le placard</button></div>`;
  el.innerHTML = html;
}
// quantités proposées d'un toucher, selon l'unité
const QTES_RAPIDES = { kg: [[0.25, "250 g"], [0.5, "500 g"], [1, "1 kg"], [2, "2 kg"]], L: [[0.25, "25 cl"], [0.5, "50 cl"], [1, "1 L"], [2, "2 L"]], "pièce": [[1, "1"], [2, "2"], [4, "4"], [6, "6"], [12, "12"]] };
const PAS_PLACARD = { kg: 0.1, L: 0.1, "pièce": 1 };
function choisirPourPlacard() {
  ouvrirChoix(id => {
    const i = ingredients().get(id); if (!i) return;
    const zone = $("#placard-qte-choix"); if (!zone) return;
    const [u] = uniteSaisie(i.unite);
    zone.innerHTML = `<div class="qte-rapide"><p><strong>${esc(i.nom)}</strong> : combien en as-tu ?</p>
      <div class="puces">${(QTES_RAPIDES[i.unite] || QTES_RAPIDES["pièce"]).map(([q, t]) => `<button class="puce" data-placard-ajout="${esc(id)}" data-q="${q}">${t}</button>`).join("")}</div>
      <div class="ajout-placard"><input id="placard-qte" type="text" inputmode="decimal" placeholder="autre quantité"><span class="aide">${u}</span>
      <button class="btn petit" data-placard-ajout="${esc(id)}">OK</button><button class="btn secondaire petit" data-action="placard-annuler">Annuler</button></div></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}
function ajouterDepuisChoix(id, q) {
  const i = ingredients().get(id); if (!i) return;
  if (q === undefined) {
    const v = parseFloat((($("#placard-qte") || {}).value || "").replace(",", "."));
    if (!(v > 0)) { toast("Choisis ou indique une quantité."); return; }
    q = v / uniteSaisie(i.unite)[1];
  }
  ajouterPlacard(id, q); sauver(); rendrePlacard(); rendreCourses();
  toast(`${i.nom} ajouté au placard ✔`);
}

// ---------- Semaines enregistrées ----------
function htmlSemainesEnregistrees() {
  if (!state.semaines.length) return "";
  const ing = ingredients();
  return `<div class="carte"><h2>📚 Mes semaines enregistrées</h2>
    ${state.semaines.slice().sort((a, b) => b.debut.localeCompare(a.debut)).map(w => {
      const actuelle = w.debut === state.debut && JSON.stringify(w.plan.map(x => x.recette)) === JSON.stringify((state.plan || []).map(x => x.recette));
      const c = cout(besoinsPlan(w.plan), new Set(), ing);
      return `<div class="semaine-enreg ${actuelle ? "actuelle" : ""}">
        <div><strong>${esc(w.nom)}</strong>${actuelle ? ' <span class="badge">affichée</span>' : ""}<br><span class="aide">${w.plan.length} repas · ${w.personnes} pers. · ≈ ${euros(c)} en conventionnel</span></div>
        <div class="btns-mini">
          ${actuelle ? "" : `<button class="btn secondaire petit" data-semaine-ouvrir="${w.id}">Ouvrir</button>`}
          <button class="icone" title="PDF" data-semaine-pdf="${w.id}">🖨️</button>
          <button class="icone" title="Ajouter à l'agenda" data-semaine-agenda="${w.id}">📅</button>
          <button class="icone" title="Supprimer" data-semaine-suppr="${w.id}">🗑</button></div></div>`;
    }).join("")}</div>`;
}
function enregistrerSemaine(silencieux) {
  if (!state.plan || !state.plan.length) return;
  const debut = debutMenu();
  const w = { id: debut, nom: `Semaine du ${libelleJour(0, debut).toLowerCase()}`, debut, personnes: state.reglages.personnes,
    plan: state.plan.map(({ jour, moment, recette }) => ({ jour, moment, recette })) };
  const k = state.semaines.findIndex(x => x.id === w.id);
  if (k >= 0) state.semaines[k] = w; else state.semaines.push(w);
  sauver(); rendreSemaine();
  if (!silencieux) toast("Semaine enregistrée ✔");
}
function semaineSuivante() {
  if (state.plan && state.plan.length) enregistrerSemaine(true);
  state.debut = plusJours(debutMenu(), 7);
  generer();
  toast(`Semaine enregistrée. Voici le menu à partir du ${dateCourte(state.debut)}`);
}
function ouvrirSemaine(id) {
  const w = state.semaines.find(x => x.id === id); if (!w) return;
  if (state.plan && state.plan.length && !state.semaines.some(x => x.id === state.debut) && !confirm("Le menu affiché n'est pas enregistré. Le remplacer quand même ?")) return;
  state.plan = w.plan.map(x => ({ ...x })); state.debut = w.debut;
  if (w.personnes) state.reglages.personnes = w.personnes;
  state.achetes.clear(); sauver(); rendreTout(); window.scrollTo(0, 0);
  toast(`${w.nom} ouverte`);
}

const cleRepas = s => `${debutMenu()}|${s.jour}|${s.moment}`;
const portionDe = s => state.portions[cleRepas(s)] || 1;

// ---------- Foyer partagé ----------
// Plusieurs appareils partagent menu, placard, courses, semaines et recettes maison. Chaque donnée est rangée par
// « partie/clé » avec l'heure de sa dernière modification : à la synchronisation, la plus récente l'emporte, clé par clé.
// Restent personnels : calories, portions, objectifs, affichage.
const REGLAGES_FOYER = ["personnes", "jours", "repas", "mode", "budget", "regime", "maxCarnes"];
var foyerApplication = false, foyerMinuteur = null, foyerRenduEnAttente = false;
function partiesLocales() {
  const p = { plan: { _: state.plan || null }, debut: { _: state.debut || null }, placard: {}, achetes: {}, semaines: {}, recettes: {}, ingredients: {}, reglages: {} };
  for (const [id, q] of Object.entries(state.placard)) p.placard[id] = q;
  for (const id of state.achetes) p.achetes[id] = true;
  for (const w of state.semaines) p.semaines[w.id] = w;
  for (const r of state.mesRecettes) p.recettes[r.id] = r;
  for (const i of state.mesIngredients) p.ingredients[i.id] = i;
  for (const k of REGLAGES_FOYER) if (state.reglages[k] !== undefined) p.reglages[k] = state.reglages[k];
  return p;
}
function noterChangementsFoyer() {
  const F = state.foyer;
  if (!F || foyerApplication) return;
  const parts = partiesLocales(), vus = new Set(), t = Date.now();
  let n = 0;
  for (const [p, cles] of Object.entries(parts)) for (const [k, v] of Object.entries(cles)) {
    const cle = p + "/" + k, j = JSON.stringify(v === undefined ? null : v);
    vus.add(cle);
    if (F.inst[cle] !== j) { F.inst[cle] = j; F.horo[cle] = t; F.attente[cle] = 1; n++; }
  }
  for (const cle of Object.keys(F.inst)) if (!vus.has(cle) && F.inst[cle] !== "null") { F.inst[cle] = "null"; F.horo[cle] = t; F.attente[cle] = 1; n++; }
  if (n) { clearTimeout(foyerMinuteur); foyerMinuteur = setTimeout(envoyerFoyer, 1200); }
}
function reconstruireDepuisFoyer() {
  const F = state.foyer, val = cle => F.inst[cle] === undefined ? undefined : JSON.parse(F.inst[cle]);
  const cles = p => Object.keys(F.inst).filter(c => c.startsWith(p + "/")).map(c => [c.slice(p.length + 1), val(c)]).filter(([, v]) => v !== null && v !== undefined);
  if (val("plan/_") !== undefined) state.plan = val("plan/_");
  if (val("debut/_") !== undefined) state.debut = val("debut/_");
  state.placard = Object.fromEntries(cles("placard"));
  state.achetes = new Set(cles("achetes").map(([k]) => k));
  state.semaines = cles("semaines").map(([, v]) => v);
  state.mesRecettes = cles("recettes").map(([, v]) => v);
  state.mesIngredients = cles("ingredients").map(([, v]) => v);
  for (const [k, v] of cles("reglages")) if (REGLAGES_FOYER.includes(k)) state.reglages[k] = v;
}
function appliquerFoyer(rep) {
  const F = state.foyer; if (!F || !rep || !rep.etat) return;
  let change = false;
  for (const [p, cles] of Object.entries(rep.etat)) for (const [k, e] of Object.entries(cles || {})) {
    const cle = p + "/" + k;
    if (F.attente[cle] || (F.horo[cle] || 0) >= e.t) continue;
    F.horo[cle] = e.t; F.inst[cle] = JSON.stringify(e.d === undefined ? null : e.d); change = true;
  }
  F.version = rep.version; F.vu = Date.now(); F.erreur = "";
  if (change) {
    reconstruireDepuisFoyer();
    foyerApplication = true; sauver(); foyerApplication = false;
    rendreApresFoyer();
  } else LS.set("foyer", F);
}
function rendreApresFoyer() {
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && !$("#reglages").contains(a)) {
    if (!foyerRenduEnAttente) { foyerRenduEnAttente = true; a.addEventListener("blur", () => { foyerRenduEnAttente = false; rendreTout(); }, { once: true }); }
    return;
  }
  rendreTout();
}
const enteteFoyer = () => ({ "Content-Type": "application/json", "X-Foyer": state.foyer.code });
async function envoyerFoyer() {
  const F = state.foyer; if (!F || !state.serveur) return;
  const cles = Object.keys(F.attente); if (!cles.length) return lireFoyer();
  const parties = {}, envoyes = {};
  for (const cle of cles) {
    const i = cle.indexOf("/"), p = cle.slice(0, i), k = cle.slice(i + 1);
    (parties[p] = parties[p] || {})[k] = { t: F.horo[cle], d: JSON.parse(F.inst[cle]) };
    envoyes[cle] = F.horo[cle];
  }
  try {
    const rep = await apiServeur("/api/foyer", { method: "PUT", headers: enteteFoyer(), body: JSON.stringify({ parties }) });
    for (const [cle, t] of Object.entries(envoyes)) if (F.horo[cle] === t) delete F.attente[cle];
    appliquerFoyer(rep);
  } catch (e) { erreurFoyer(e); }
}
async function lireFoyer() {
  const F = state.foyer; if (!F || !state.serveur) return;
  if (Object.keys(F.attente).length) return envoyerFoyer();
  try {
    const rep = await apiServeur("/api/foyer", { headers: enteteFoyer() });
    if (rep.version !== F.version) appliquerFoyer(rep); else { F.vu = Date.now(); F.erreur = ""; LS.set("foyer", F); }
  } catch (e) { erreurFoyer(e); }
  majEtatFoyer();
}
function erreurFoyer(e) {
  if (!state.foyer) return;
  state.foyer.erreur = /inconnu/.test(e.message) ? "Ce foyer n'existe plus sur le serveur." : "Hors ligne : les changements seront envoyés au retour du réseau.";
  LS.set("foyer", state.foyer); majEtatFoyer();
}
function majEtatFoyer() { const el = $("#etat-foyer"); if (el && state.foyer) el.textContent = texteEtatFoyer(); }
function texteEtatFoyer() {
  const F = state.foyer; if (!F) return "";
  if (F.erreur) return "⚠️ " + F.erreur;
  if (!F.vu) return "Synchronisation…";
  const s = Math.round((Date.now() - F.vu) / 1000);
  return `✔ Synchronisé ${s < 60 ? "à l'instant" : `il y a ${Math.round(s / 60)} min`}`;
}
const nouveauFoyer = code => ({ code, version: -1, horo: {}, inst: {}, attente: {}, vu: 0, erreur: "" });
async function creerFoyer() {
  if (!state.serveur) { toast("Il faut le serveur Panki Popote pour partager un foyer."); return; }
  try {
    const rep = await apiServeur("/api/foyers", { method: "POST" });
    state.foyer = nouveauFoyer(rep.code);
    sauver(); await envoyerFoyer(); rendreReglages();
    toast("Foyer créé ✔ Invite les autres avec le lien ou le QR code.");
  } catch (e) { toast("Création impossible : " + e.message); }
}
async function rejoindreFoyer(code) {
  code = (code || "").trim();
  const m = code.match(/foy_[0-9a-f]{32}/i);
  if (!m) { toast("Ce code de foyer n'est pas valable."); return; }
  if (!state.serveur) { toast("Il faut le serveur Panki Popote pour rejoindre un foyer."); return; }
  if (state.foyer && state.foyer.code === m[0]) { toast("Tu fais déjà partie de ce foyer."); return; }
  if (!confirm("Rejoindre ce foyer ? Ton menu, ton placard, ta liste de courses et tes semaines seront remplacés par ceux du foyer. Tes recettes maison seront partagées avec lui.")) return;
  const F = nouveauFoyer(m[0]);
  try {
    const rep = await apiServeur("/api/foyer", { headers: { "X-Foyer": F.code } });
    // les recettes et ingrédients maison de cet appareil rejoignent le foyer
    const t = Date.now(), loc = partiesLocales();
    for (const p of ["recettes", "ingredients"]) for (const [k, v] of Object.entries(loc[p])) { const cle = p + "/" + k; F.inst[cle] = JSON.stringify(v); F.horo[cle] = t; F.attente[cle] = 1; }
    state.foyer = F;
    state.plan = null; state.placard = {}; state.achetes = new Set(); state.semaines = [];
    appliquerFoyer(rep);
    reconstruireDepuisFoyer();
    foyerApplication = true; sauver(); foyerApplication = false;
    await envoyerFoyer();
    rendreTout(); changerOnglet("semaine");
    toast("Bienvenue dans le foyer ✔");
  } catch (e) { toast("Impossible de rejoindre : " + e.message); }
}
function quitterFoyer() {
  if (!confirm("Quitter le foyer ? Tu gardes une copie de tout sur cet appareil, mais elle ne sera plus synchronisée.")) return;
  state.foyer = null; sauver(); rendreReglages(); toast("Tu as quitté le foyer.");
}
const lienFoyer = () => `${state.serveur || location.origin}/#foyer=${state.foyer.code}`;
function htmlFoyer() {
  const F = state.foyer;
  if (!state.serveur) return `<p class="aide">Le partage entre appareils passe par le serveur Panki Popote (voir plus bas).</p>`;
  if (!F) return `<p class="aide">Partage le menu, le placard, la liste de courses et les semaines enregistrées avec les autres membres du foyer, sans compte ni mot de passe. Les calories et les portions restent personnelles.</p>
    <div class="btns"><button class="btn" data-action="foyer-creer">🏠 Créer un foyer</button></div>
    <label>Ou rejoindre avec un lien ou un code</label>
    <div class="ajout-placard"><input type="text" id="code-foyer" placeholder="foy_… ou lien d'invitation" autocomplete="off"><button class="btn secondaire petit" data-action="foyer-rejoindre">Rejoindre</button></div>`;
  let qr = "";
  try { const q = qrcode(0, "M"); q.addData(lienFoyer()); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) {}
  return `<p><strong>Tu fais partie d'un foyer.</strong> Menu, placard, courses et semaines sont partagés.</p>
    <p class="aide" id="etat-foyer">${texteEtatFoyer()}</p>
    <p class="aide">Pour inviter quelqu'un : fais-lui scanner ce QR code, ou envoie-lui le lien. Garde-le pour le foyer : toute personne qui l'a peut voir et modifier vos menus.</p>
    ${qr ? `<div class="qr-foyer">${qr}</div>` : ""}
    <div class="btns"><button class="btn secondaire petit" data-action="foyer-inviter">📤 Envoyer le lien</button>
    <button class="btn secondaire petit" data-action="foyer-copier">📋 Copier le lien</button>
    <button class="btn secondaire petit" data-action="foyer-quitter">Quitter le foyer</button></div>`;
}
// lien d'invitation : panki-popote.fr/#foyer=foy_…
function verifierLienFoyer() {
  const mr = location.hash.match(/recette=([\w-]+)/);
  if (mr) { history.replaceState(null, "", location.pathname + location.search); setTimeout(() => { if (recette(mr[1])) voirRecette(mr[1]); }, 700); return; }
  const m = location.hash.match(/foyer=(foy_[0-9a-f]{32})/i);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  setTimeout(() => rejoindreFoyer(m[1]), 600);
}
window.addEventListener("hashchange", verifierLienFoyer);
setInterval(() => { if (state.foyer && document.visibilityState === "visible") lireFoyer(); }, 15000);
document.addEventListener("visibilitychange", () => { if (state.foyer && document.visibilityState === "visible") lireFoyer(); });
window.addEventListener("online", () => { if (state.foyer) envoyerFoyer(); });

// ---------- PDF (impression) et agenda ----------
function semaineOuActuelle(id) {
  const w = id && state.semaines.find(x => x.id === id);
  return w ? { plan: w.plan, debut: w.debut, nom: w.nom, personnes: w.personnes } :
    { plan: state.plan || [], debut: debutMenu(), nom: `Semaine du ${libelleJour(0).toLowerCase()}`, personnes: state.reglages.personnes };
}
function imprimerSemaine(id) {
  const w = semaineOuActuelle(id);
  if (!w.plan.length) return;
  const persoSauve = state.reglages.personnes; state.reglages.personnes = w.personnes;
  const { lignes, bioSet } = listeCourses(w.plan.map(x => ({ ...x, cuisine: false })), !id);
  let h = `<h1>🧺 Panki Popote — ${esc(w.nom)}</h1><p>${w.personnes} personne${w.personnes > 1 ? "s" : ""}</p><h2>Menu</h2><table class="imp-menu">`;
  const jours = [...new Set(w.plan.map(s => s.jour))].sort((a, b) => a - b);
  for (const j of jours) h += `<tr><th>${libelleJour(j, w.debut)}</th><td>${w.plan.filter(s => s.jour === j).map(s => { const r = recette(s.recette); return r ? `<b>${s.moment}</b> : ${esc(r.nom)}` : ""; }).join("<br>")}</td></tr>`;
  h += `</table><h2>Liste de courses${id ? "" : " (placard déduit)"}</h2><ul class="imp-courses">`;
  for (const l of lignes.filter(l => l.q > 1e-6).sort((a, b) => a.i.rayon.localeCompare(b.i.rayon) || a.i.nom.localeCompare(b.i.nom)))
    h += `<li>☐ ${esc(l.i.nom)}${bioSet.has(l.i.id) ? " (bio)" : ""} : ${formatQte(l.q, l.i.unite)}</li>`;
  h += `</ul><h2>Recettes</h2>`;
  const vues = new Set();
  for (const s of w.plan) {
    const r = recette(s.recette); if (!r || vues.has(r.id)) continue; vues.add(r.id);
    const f = w.personnes / (r.portions || 4), ing = ingredients();
    const ingr = r.lignes ? r.lignes.map(esc) : r.ingr.map(([iid, q]) => { const i = ing.get(iid); return i ? `${esc(i.nom)} : ${formatQte(q * f, i.unite)}` : ""; }).concat((r.extras || []).map(esc));
    h += `<div class="imp-recette"><h3>${esc(r.nom)}</h3><p class="imp-ingr">${ingr.filter(Boolean).join(" · ")}</p><ol>${(r.etapes || []).map(e => `<li>${esc(e)}</li>`).join("")}</ol></div>`;
  }
  h += `<p class="imp-pied">panki-popote.fr — menus de la semaine à petit prix</p>`;
  state.reglages.personnes = persoSauve;
  let zone = $("#impression");
  if (!zone) { zone = document.createElement("div"); zone.id = "impression"; document.body.appendChild(zone); }
  zone.innerHTML = h;
  document.body.classList.add("imprimer");
  const fin = () => { document.body.classList.remove("imprimer"); window.removeEventListener("afterprint", fin); };
  window.addEventListener("afterprint", fin);
  setTimeout(() => window.print(), 50);
}
const icsTexte = t => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
function icsPlier(ligne) {
  const out = []; let l = ligne;
  while (l.length > 70) { out.push(l.slice(0, 70)); l = " " + l.slice(70); }
  out.push(l); return out.join("\r\n");
}
function exporterAgenda(id) {
  const w = semaineOuActuelle(id);
  if (!w.plan.length) return;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Panki Popote//Menus//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Panki Popote"];
  const ing = ingredients();
  w.plan.forEach((s, k) => {
    const r = recette(s.recette); if (!r) return;
    const ymd = plusJours(w.debut, s.jour).replace(/-/g, "");
    const [h1, h2] = s.moment === "midi" ? ["120000", "130000"] : ["193000", "203000"];
    const f = w.personnes / (r.portions || 4);
    const liste = r.lignes ? r.lignes.join("\n") : r.ingr.map(([iid, q]) => { const i = ing.get(iid); return i ? `- ${i.nom} : ${formatQte(q * f, i.unite)}` : ""; }).filter(Boolean).join("\n");
    L.push("BEGIN:VEVENT", `UID:panki-${w.debut}-${k}@panki-popote.fr`, `DTSTAMP:${stamp}`, `DTSTART:${ymd}T${h1}`, `DTEND:${ymd}T${h2}`,
      `SUMMARY:${icsTexte("🍽 " + r.nom)}`, `DESCRIPTION:${icsTexte(`Pour ${w.personnes} :\n${liste}\n\nRecette complète sur panki-popote.fr`)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsTexte("À préparer : " + r.nom)}`, "TRIGGER:-PT1H", "END:VALARM", "END:VEVENT");
  });
  L.push("END:VCALENDAR");
  const texte = L.map(icsPlier).join("\r\n") + "\r\n";
  const nomFichier = `panki-${w.debut}.ics`;
  const fichier = new File([texte], nomFichier, { type: "text/calendar" });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    navigator.share({ files: [fichier], title: w.nom }).catch(() => telecharger(fichier, nomFichier));
  } else telecharger(fichier, nomFichier);
}
function telecharger(blob, nom) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nom;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast("Fichier agenda téléchargé : ouvre-le pour ajouter les repas et leurs rappels.");
}

function rendreTout() { rendrePlacard(); rendreSemaine(); rendreCourses(); rendreRecettes(); rendreIngredients(); rendreReglages(); rendreCredits(); rendreProjet(); }
rendreTout();
// le duo recadré au plus près des personnages, pour qu'ils remplissent le petit cadre
{ const l = $("#logo-entete"); if (l) l.innerHTML = dessin("duo").replace('viewBox="0 0 200 200"', 'viewBox="8 38 178 178"'); }
afficherMascotte("semaine");
synchroniser();
if (state.foyer) lireFoyer();
verifierLienFoyer();
if (!state.reglages.accueilFait) { state.accueilOuvert = true; rendreAccueil(); }

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
