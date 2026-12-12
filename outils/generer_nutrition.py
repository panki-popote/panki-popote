#!/usr/bin/env python3
"""Génère nutrition.js : valeurs nutritionnelles des ingrédients de Panki Popote.

Source : Anses, table de composition nutritionnelle des aliments Ciqual 2025
(https://ciqual.anses.fr/), Licence Ouverte. Lecture d'une conversion JSON de la table
(par ex. https://github.com/LaurentPortefaix/waistline-ciqual, fichier waistline_ciqual.json).

Usage : python3 outils/generer_nutrition.py chemin/vers/waistline_ciqual.json > nutrition.js
"""
import json, sys

# id Panki -> (code Ciqual, grammes par unité) ; unité kg = 1000 g ; L = densité × 1000
CORRESPONDANCE = {
  "pates": (9810, 1000), "riz": (9100, 1000), "semoule": (9610, 1000), "farine": (9435, 1000),
  "lentilles_corail": (20535, 1000), "lentilles_vertes": (20585, 1000), "pois_chiches": (20516, 1000),
  "haricots_rouges": (20525, 1000), "tomates_concassees": (20137, 1000), "lait_coco": (18041, 1010),
  "huile_olive": (17270, 915), "thon": (26039, 1000), "tortillas": (7815, 40), "pain": (7001, 250),
  "oeufs": (22000, 55), "lait": (19041, 1030), "beurre": (16400, 1000), "creme": (19410, 1000),
  "fromage_rape": (12118, 1000), "feta": (12066, 1000), "yaourt": (19593, 125), "jambon": (28900, 1000),
  "lardons": (28501, 1000), "poulet": (36002, 1000), "boeuf_hache": (6254, 1000),
  "pommes_de_terre": (4008, 1000), "carottes": (20009, 1000), "oignons": (20034, 1000), "ail": (11000, 40),
  "poireaux": (20039, 1000), "courgettes": (20020, 1000), "tomates": (20276, 1000), "poivrons": (20087, 1000),
  "aubergines": (20053, 1000), "potiron": (20044, 1000), "chou": (20069, 1000), "epinards": (20059, 1000),
  "champignons": (20056, 1000), "brocoli": (20057, 1000), "haricots_verts": (20061, 1000),
  "salade": (20031, 300), "citron": (13009, 80), "pommes": (13039, 1000), "tofu": (20904, 1000),
  "pois_casses": (20515, 1000), "boisson_vegetale": (18900, 1030), "colin": (26047, 1000),
  "petits_pois": (20084, 1000), "concombre": (20019, 1000), "chou_fleur": (20016, 700),
  "patate_douce": (4101, 1000), "echalotes": (20097, 1000), "betterave": (20003, 1000), "navets": (20064, 1000),
  "celeri_rave": (20055, 1000), "panais": (20181, 1000), "endives": (20026, 1000), "fenouil": (20028, 1000),
  "radis": (20045, 150), "avocat": (13004, 150), "bananes": (13005, 1000), "oranges": (13034, 1000),
  "clementines": (13024, 1000), "poires": (13037, 1000), "kiwis": (13021, 1000), "fraises": (13014, 1000),
  "persil": (11014, 30), "basilic": (11033, 25), "haricots_blancs": (20501, 1000), "flocons_avoine": (32140, 1000),
  "sucre": (31016, 1000), "sauce_soja": (11104, 1150), "vinaigre": (11018, 1010), "huile_tournesol": (17440, 920),
  "moutarde": (11013, 1000), "concentre_tomate": (20068, 1000), "bouillon": (11041, 10), "miel": (31008, 1000),
  "chocolat_noir": (31085, 1000), "noix": (15005, 1000), "amandes": (15000, 1000), "raisins_secs": (13046, 1000),
  "mais": (20066, 1000), "polenta": (9614, 1000), "nouilles": (9863, 1000), "sardines": (26034, 1000),
  "pain_mie": (7200, 500), "pate_feuilletee": (23424, 230), "pate_brisee": (23414, 230),
  "mozzarella": (19590, 1000), "parmesan": (12120, 1000), "chevre": (12812, 1000), "comte": (12110, 1000),
  "ricotta": (19585, 1000), "dinde": (36304, 1000), "saucisses": (30110, 1000), "merguez": (30151, 1000),
  "agneau": (21504, 1000), "chorizo": (30315, 1000), "saumon": (26036, 1000), "cabillaud": (26043, 1000),
  "crevettes": (10007, 1000), "moules": (10014, 1000), "encornets": (10001, 1000), "anchois": (26177, 1000),
  "porc": (28302, 1000), "boeuf_steak": (6103, 1000), "morbier": (12743, 1000), "quinoa": (9340, 1000),
  "boulghour": (9690, 1000), "farine_sarrasin": (9540, 1000), "riz_gluant": (9100, 1000),
  "tahini": (15203, 1000), "beurre_cacahuete": (15202, 1000), "olives": (13186, 1000),
  "feuilles_brick": (51550, 170), "gingembre": (11074, 1000), "coriandre": (11094, 30), "menthe": (11027, 25),
  "citron_vert": (13067, 50), "veau": (6560, 1000), "boudin_noir": (8703, 1000), "ananas": (13002, 600),
}
CHAMPS = ["calories", "proteins", "carbohydrates", "sugars", "fat", "saturated-fat", "fiber", "sodium"]

def main(chemin):
    aliments = {int(x["uniqueId"]): x for x in json.load(open(chemin, encoding="utf-8"))["foodList"]}
    lignes = []
    for id_, (code, grammes) in CORRESPONDANCE.items():
        a = aliments[code]; n = a["nutrition"]
        v = [float(n.get(c) or 0) for c in CHAMPS]
        if v[0] == 0:  # énergie manquante dans la table : recalculée (4 kcal/g P et G, 9 L, 2 fibres)
            v[0] = 4 * v[1] + 4 * v[2] + 9 * v[4] + 2 * v[6]
        sel = v[7] * 2.5 / 1000  # sodium (mg) -> sel (g)
        vals = [round(v[0]), round(v[1], 1), round(v[2], 1), round(v[3], 1), round(v[4], 1), round(v[5], 1), round(v[6], 1), round(sel, 2)]
        lignes.append(f'  {id_}: {{ g: {grammes}, ciqual: {code}, v: {json.dumps(vals)} }}, // {a["name"]}')
    print("// Panki Popote — valeurs nutritionnelles pour 100 g (généré par outils/generer_nutrition.py)")
    print("// Source : Anses, table de composition nutritionnelle des aliments Ciqual 2025, Licence Ouverte.")
    print("// v = [kcal, protéines, glucides, dont sucres, lipides, dont AG saturés, fibres, sel] ; g = grammes par unité de l'ingrédient")
    print("const NUTRITION = {")
    print("\n".join(lignes))
    print("};")

if __name__ == "__main__":
    main(sys.argv[1])
