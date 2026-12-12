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
- `PANKI_PROXY=1` : derrière Caddy (mise en ligne) — n'écoute que 127.0.0.1 et lit l'IP réelle transmise par le proxy
- `PANKI_HSTS=1` : ajoute l'en-tête HSTS (inutile si Caddy l'ajoute déjà)

## Sécurité
- Seuls les fichiers de l'appli sont servis (liste blanche) : jamais la base, le code ni `.git`.
- En-têtes de sécurité sur toutes les réponses (CSP stricte, anti-iframe, nosniff, no-referrer…).
- Administration : jeton comparé en temps constant, blocage 15 min après 10 essais ratés.
- Envois limités (10 recettes/heure/adresse, 64 Ko), délai max 20 s par requête.
- Modérateurs : l'administrateur crée des accès nominatifs (page admin, « Modérateurs »). Un modérateur vérifie, corrige, valide ou refuse recettes et ingrédients ; il ne voit ni statistiques, ni messages, ni mise à jour du site, et ne supprime rien. Seule l'empreinte SHA-256 de son jeton est gardée ; chaque action est notée dans un journal.
- Statistiques anonymes (page admin) : seulement des compteurs par jour (visiteurs, région et département choisis dans l'appli, site d'origine, type d'appareil). Un visiteur est reconnu le temps d'une journée par une empreinte salée gardée en mémoire ; le sel change chaque jour et n'est jamais écrit. Aucune IP ni cookie. Compteurs effacés après 400 jours.
- Mise en ligne avec HTTPS : voir [`../deploiement/DEPLOIEMENT.md`](../deploiement/DEPLOIEMENT.md).

## Routes
- `GET /api/recettes` : recettes validées + ingrédients ajoutés
- `POST /api/recettes` : partager une recette (mise en attente)
- `GET /api/prix?lat=49.43&lon=2.08&rayon=25&cp=60000` : prix médians autour d'un point ; à défaut de 3 relevés, la région (déduite du code postal), puis la France. `?region=hdf` ou sans paramètre fonctionnent aussi
- `POST /api/ingredients` : proposer des ingrédients maison (mis en attente, validés depuis l'administration ; ils deviennent alors des références pour tous)
- `POST /api/messages` : boîte à suggestions (idée, avis, problème ; e-mail facultatif)
- `GET /api/releves?ingredient=carottes&...` : relevés magasin par magasin pour la même zone
- `GET /api/regions` : liste des régions
- `GET /api/admin/stats` : statistiques des 30 derniers jours
- `/admin` et `/api/admin/...` : administration (en-tête `x-panki-admin`)



## Mettre en ligne plus tard
Le même programme tourne sur un Raspberry Pi ou un petit serveur loué (Linux) :
copier le dossier Panki Popote, `cargo build --release`, lancer `target/release/panki-serveur`.
Pour un accès depuis l'extérieur sans ouvrir de port : Cloudflare Tunnel.
