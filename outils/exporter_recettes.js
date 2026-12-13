#!/usr/bin/env node
// Exporte les recettes de l'appli (data.js, recettes_carnet.js, nutrition.js) en recettes.json,
// lu par le serveur pour fabriquer les pages publiques /recette/… (référencement) et valider les votes.
// À relancer après toute modification des recettes : node outils/exporter_recettes.js
"use strict";
const fs = require("fs"), path = require("path");
const racine = path.join(__dirname, "..");
const lire = f => fs.readFileSync(path.join(racine, f), "utf8").replace(/^const /gm, "var ");
require("vm").runInThisContext(lire("data.js") + "\n" + lire("recettes_carnet.js") + "\n" + lire("nutrition.js"));

const CATEGORIES = {
  plat: "Plats du quotidien", occasion: "Plats de fête", entree: "Entrées et apéro",
  pain: "Pains et viennoiseries", dessert: "Desserts et douceurs", sauce: "Sauces et condiments", base: "Fait maison",
};
const ING = new Map(INGREDIENTS.map(i => [i.id, i]));

function formatQte(q, unite) {
  if (unite === "kg") return q < 1 ? Math.round(q * 1000 / 10) * 10 + " g" : (Math.round(q * 100) / 100).toLocaleString("fr-FR") + " kg";
  if (unite === "L") return q < 1 ? Math.round(q * 100) + " cl" : (Math.round(q * 100) / 100).toLocaleString("fr-FR") + " L";
  const n = Math.ceil(q - 0.001);
  return n + (n > 1 ? " pièces" : " pièce");
}
function regime(r) {
  if (!r.ingr || !r.ingr.length) return null;
  const t = new Set(r.ingr.map(([id]) => (ING.get(id) || {}).type || "inconnu"));
  if (t.has("viande") || t.has("porc")) return "carne";
  if (t.has("poisson")) return "pesce";
  if (t.has("inconnu")) return null;
  return [...t].every(x => x === "vegetal") ? "vegan" : "vege";
}
function nutrition(r) {
  if (!r.ingr || !r.ingr.length) return null;
  const t = [0, 0, 0, 0, 0, 0, 0, 0]; let manque = 0;
  for (const [id, q] of r.ingr) { const n = NUTRITION[id]; if (!n) { manque++; continue; } n.v.forEach((x, k) => t[k] += x * q * n.g / 100); }
  if (manque === r.ingr.length) return null;
  const p = r.portions || 4;
  return { kcal: Math.round(t[0] / p), proteines: +(t[1] / p).toFixed(1), glucides: +(t[2] / p).toFixed(1), sucres: +(t[3] / p).toFixed(1),
    lipides: +(t[4] / p).toFixed(1), satures: +(t[5] / p).toFixed(1), fibres: +(t[6] / p).toFixed(1), sel: +(t[7] / p).toFixed(2), complet: manque === 0 };
}
const slugDe = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

const vus = new Set();
const recettes = RECETTES.map(r => {
  let slug = slugDe(r.nom), n = 2;
  while (vus.has(slug)) slug = slugDe(r.nom) + "-" + n++;
  vus.add(slug);
  const ingr = r.lignes ? r.lignes.slice() : (r.ingr || []).map(([id, q]) => { const i = ING.get(id); return i ? `${i.nom} : ${formatQte(q, i.unite)}` : null; }).filter(Boolean);
  return {
    id: r.id, slug, nom: r.nom, categorie: r.categorie || "plat", categorieNom: CATEGORIES[r.categorie || "plat"] || "",
    portions: r.lignes ? null : (r.portions || 4), temps: r.temps || null, mois: r.mois || [], carnet: !!r.carnet,
    regime: regime(r), ingredients: ingr, placard: r.extras || [], etapes: r.etapes || [], note: r.note || "",
    nutrition: nutrition(r),
  };
});
const ingredients = Object.fromEntries(INGREDIENTS.map(i => [i.id, [i.nom, i.unite, i.type || ""]]));
const sortie = { genere: new Date().toISOString().slice(0, 10), recettes, ingredients };
fs.writeFileSync(path.join(racine, "recettes.json"), JSON.stringify(sortie));
console.log(`recettes.json : ${recettes.length} recettes`);
