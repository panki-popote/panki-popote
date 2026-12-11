# Serveur Panki Popote

Petit serveur (un seul programme + un fichier SQLite) qui :
- sert l'appli Panki Popote (dossier parent) à l'adresse http://localhost:8080 ;
- reçoit les recettes partagées par les utilisateurs, qui restent **en attente** jusqu'à validation ;
- diffuse les recettes validées à toutes les applis ;
- récupère une fois par jour les prix Open Prices et calcule les médianes bio / non bio,
  et garde chaque relevé avec la position du magasin, pour calculer les prix autour d'un point,
  par région ou pour la France entière.

Aucun compte utilisateur, aucune donnée personnelle stockée. Seule l'adresse IP sert,
en mémoire uniquement, à limiter les envois à 10 recettes par heure.

## Lancer
Double-clic sur `lancer.bat` (ou `cargo run --release` dans ce dossier).
Le premier lancement compile le programme (quelques minutes).
Au démarrage, la console affiche :
- l'adresse de l'appli : http://localhost:8080
- l'adresse d'administration : http://localhost:8080/admin et le **jeton** à y saisir.

Le jeton est créé au premier lancement et gardé dans `panki.db`.

## Administration
Sur /admin : valider, refuser ou supprimer les recettes, relancer la mise à jour des prix.

## Réglages (variables d'environnement, facultatives)
- `PANKI_ADRESSE` : adresse d'écoute (défaut `0.0.0.0:8080`)
- `PANKI_APP` : dossier de l'appli (défaut `..`)
- `PANKI_BASE` : fichier de base (défaut `panki.db`)
- `PANKI_ADMIN` : jeton d'administration imposé
- `PANKI_SANS_PRIX=1` : ne pas interroger Open Prices (tests)

## Routes
- `GET /api/recettes` : recettes validées + ingrédients ajoutés
- `POST /api/recettes` : partager une recette (mise en attente)
- `GET /api/prix?lat=49.43&lon=2.08&rayon=25&cp=60000` : prix médians autour d'un point ; à défaut de 3 relevés, la région (déduite du code postal), puis la France. `?region=hdf` ou sans paramètre fonctionnent aussi
- `GET /api/releves?ingredient=carottes&...` : relevés magasin par magasin pour la même zone
- `GET /api/regions` : liste des régions
- `/admin` et `/api/admin/...` : administration (en-tête `x-panki-admin`)

Le dossier `serveur/` n'est jamais servi aux visiteurs.

## Mettre en ligne plus tard
Le même programme tourne sur un Raspberry Pi ou un petit serveur loué (Linux) :
copier le dossier Panki Popote, `cargo build --release`, lancer `target/release/panki-serveur`.
Pour un accès depuis l'extérieur sans ouvrir de port : Cloudflare Tunnel.
