# Panki Popote — menus de la semaine, bio ou pas

Ouvrir `index.html` dans le navigateur (double-clic). Aucune installation.

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `data.js` : ingrédients (prix conventionnel / bio) et recettes de base
- `manifest.json`, `sw.js`, `icon.svg` : pour l'installer sur téléphone une fois en ligne

## Fonctionnement
- 4 modes : Conventionnel, Tout bio, Mixte (choix par ingrédient), Budget d'abord.
- Recettes filtrées selon la saison (mois choisi dans Réglages).
- Recettes maison : onglet Recettes > « Ajouter une recette ». Enregistrées dans le navigateur.
- Export / import JSON dans Réglages pour sauvegarder ou partager ses recettes.
- Prix : estimations moyennes, modifiables dans l'onglet Ingrédients.

## Référencement et avis
Le serveur publie une page par recette (`/recette/…`, avec données structurées schema.org/Recipe), des pages
thématiques (`/recettes`, `/recettes/de-saison`, `/recettes/vegetariennes`…), `/sitemap.xml` et `/robots.txt`.
Les recettes de base viennent de `recettes.json` : **après toute modification de data.js, recettes_carnet.js ou
nutrition.js, relancer `node outils/exporter_recettes.js`** et committer `recettes.json`.
Avis anonymes : `GET /api/votes`, `PUT /api/votes/{id}` (goût, difficulté, remarques ; le serveur ne garde que
l'empreinte de l'identifiant de vote). « À refaire » / « à éviter » restent sur l'appareil.

## Foyers partagés
Plusieurs appareils peuvent partager menu, placard, courses, semaines et recettes maison (Réglages → Foyer partagé).
Pas de compte : un code secret `foy_…` (le serveur n'en garde que l'empreinte SHA-256), transmis par lien ou QR code.
Routes : `POST /api/foyers` (création), `GET`/`PUT /api/foyer` (en-tête `X-Foyer`). Fusion clé par clé, la modification
la plus récente l'emporte. Calories, portions et objectifs restent sur l'appareil. QR code : qrcode-generator (MIT, Kazuhiko Arase).

## Valeurs nutritionnelles
Les calories et nutriments des plats (par portion) sont **estimés** à partir de la table **Ciqual** de l'Anses
(Licence Ouverte, https://ciqual.anses.fr/). `nutrition.js` est généré par `outils/generer_nutrition.py`
(correspondance ingrédient → code Ciqual + poids d'une unité). Les objectifs d'équilibre (Réglages) pondèrent le tirage des menus.

## Prix Open Prices
Les prix des fruits et légumes peuvent venir d'**Open Prices** (prices.openfoodfacts.org) :
des prix relevés en magasin par des particuliers, base libre gérée par l'association Open Food Facts.
Pas de compte, pas de clé, aucun lien avec les enseignes.

Deux façons de mettre à jour :
1. Dans l'appli : onglet Ingrédients > « Mettre à jour avec Open Prices ».
2. Si le navigateur refuse (fichier ouvert en local) : dans ce dossier, lancer `python maj_prix.py`.
   Le script écrit `prix_openprices.js`, chargé au démarrage.

Méthode : relevés en France des 2 dernières années, médiane séparée bio / non bio, au moins 3 relevés,
sinon on garde l'estimation. Les prix que tu corriges à la main ne sont jamais écrasés.
Priorité : tes prix > Open Prices > estimation.

Licence : données Open Prices sous ODbL — mentionner « Prix : Open Prices / Open Food Facts » si l'appli est diffusée.

## Serveur (recettes partagées, prix par région)
Voir `serveur/LISEZMOI.md`. Avec le serveur lancé, ouvrir l'appli par http://localhost:8080
(et non plus en double-cliquant sur index.html) : elle s'y connecte toute seule.
