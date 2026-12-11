"""Met à jour les prix des fruits et légumes de Panki Popote avec Open Prices.

Open Prices (prices.openfoodfacts.org) est une base libre de prix relevés en magasin
par des particuliers, gérée par l'association Open Food Facts (licence ODbL).
Aucun compte, aucune clé, aucun lien avec les enseignes.

Utilisation (dans le dossier de Panki Popote) :  python maj_prix.py
Le script lit data.js et écrit prix_openprices.js.
"""
import json, re, statistics, time, urllib.parse, urllib.request
from datetime import date, timedelta
from pathlib import Path

DOSSIER = Path(__file__).resolve().parent
API = "https://prices.openfoodfacts.org/api/v1/prices"
MIN_RELEVES = 3
LIMITE = date.today() - timedelta(days=730)
UA = "PankiPopote/0.1 (appli libre de menus de la semaine)"


def lire_data():
    js = (DOSSIER / "data.js").read_text(encoding="utf-8")
    unites = dict(re.findall(r'id:\s*"([^"]+)",\s*nom:\s*"[^"]*",\s*unite:\s*"([^"]+)"', js))
    bloc = js.split("OPEN_PRICES_CATEGORIES", 1)[1]
    bloc = bloc[bloc.index("{"): bloc.index("};") + 1]
    cats = {m[0]: re.findall(r'"([^"]+)"', m[1]) for m in re.findall(r'(\w+):\s*\[([^\]]*)\]', bloc)}
    return unites, cats


def en_france(loc):
    if not loc:
        return False
    return (loc.get("osm_address_country_code") or "").upper() == "FR" or "france" in (loc.get("osm_address_country") or "").lower()


def releves(tag, par_unite):
    url = API + "?" + urllib.parse.urlencode({"category_tag": tag, "currency": "EUR", "size": 100, "order_by": "-date"})
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        items = json.load(r).get("items", [])
    conv, bio = [], []
    for p in items:
        if p.get("price_per") != par_unite or not p.get("price") or not en_france(p.get("location")):
            continue
        if p.get("date") and date.fromisoformat(p["date"][:10]) < LIMITE:
            continue
        (bio if "en:organic" in (p.get("labels_tags") or []) else conv).append(float(p["price"]))
    return conv, bio


def main():
    unites, cats = lire_data()
    resultat = {}
    for ing, tags in cats.items():
        par_unite = {"kg": "KILOGRAM", "pièce": "UNIT"}.get(unites.get(ing))
        if not par_unite:
            continue
        conv, bio = [], []
        for tag in tags:
            try:
                c, b = releves(tag, par_unite)
                conv += c; bio += b
            except Exception as e:
                print(f"  ! {tag} : {e}")
            time.sleep(0.5)  # on reste poli avec le serveur
        entree = {"releves": {"conv": len(conv), "bio": len(bio)}}
        if len(conv) >= MIN_RELEVES:
            entree["conv"] = round(statistics.median(conv), 2)
        if len(bio) >= MIN_RELEVES:
            entree["bio"] = round(statistics.median(bio), 2)
        print(f"{ing:16} conv {entree.get('conv', '-'):>6} ({len(conv)} relevés)   bio {entree.get('bio', '-'):>6} ({len(bio)} relevés)")
        if "conv" in entree or "bio" in entree:
            resultat[ing] = entree
    contenu = ("// Généré par maj_prix.py — prix médians relevés en France sur Open Prices "
               "(prices.openfoodfacts.org, licence ODbL)\n"
               f"const PRIX_OPENPRICES = {json.dumps({'date': date.today().isoformat(), 'prix': resultat}, ensure_ascii=False, indent=1)};\n")
    (DOSSIER / "prix_openprices.js").write_text(contenu, encoding="utf-8")
    print(f"\n{len(resultat)} ingrédients mis à jour dans prix_openprices.js")


if __name__ == "__main__":
    main()
