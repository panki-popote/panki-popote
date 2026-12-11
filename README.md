# 🧺 Panki Popote

**Menus de la semaine, bio ou pas, à petit prix.** Une appli libre et gratuite pour préparer ses repas, faire sa liste de courses et choisir, ingrédient par ingrédient, ce qu'on achète en bio.

## Ce que fait l'appli

- **Menus de la semaine** générés selon la saison, ton budget et le nombre de personnes.
- **Bio, conventionnel, mixte ou « budget d'abord »** : le maximum de bio qui tient dans ton budget, en commençant par les produits où le bio compte le plus.
- **Régimes et goûts** : flexitarien, pescétarien, végétarien, vegan, sans porc, pas de viande avec du lait ; produits aimés ou exclus.
- **Liste de courses** par rayon, avec le prix estimé.
- **Prix citoyens** : prix médians relevés par des particuliers sur [Open Prices](https://prices.openfoodfacts.org), autour de chez toi (5 à 100 km), dans ta région ou en France.
- **Recettes partagées** par les utilisateurs, relues avant publication.
- **Aucun compte, aucune publicité, aucune revente de données** : réglages et menus restent dans le navigateur.

## Lancer en local

Il faut [Rust](https://rustup.rs).

```
cd serveur
cargo run --release
```

Puis ouvrir l'adresse affichée (par défaut http://localhost:8080). La page d'administration (`/admin`) sert à valider les recettes partagées ; son jeton s'affiche au lancement. Détails dans [`serveur/LISEZMOI.md`](serveur/LISEZMOI.md).

Pour une mise en ligne sécurisée (HTTPS automatique, serveur cloisonné, sauvegardes) : [`deploiement/DEPLOIEMENT.md`](deploiement/DEPLOIEMENT.md).

Sans serveur, on peut aussi ouvrir `index.html` directement : l'appli marche seule, sans recettes partagées ni prix par zone.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `index.html`, `style.css`, `app.js` | L'appli (HTML/JS sans dépendance, installable sur téléphone) |
| `data.js` | Ingrédients (prix conventionnel / bio, type) et recettes de base |
| `recettes_carnet.js` | Recettes du carnet familial |
| `config.js` | Liens de dons, coûts affichés, contact |
| `mascottes.js`, `icon*` | Mascottes (T-rex et brocoli) et icônes, générées par `outils/generer_mascottes.py` |
| `serveur/` | Serveur Rust (axum + SQLite) : recettes partagées, prix Open Prices par zone |
| `maj_prix.py` | Mise à jour des prix sans serveur (facultatif) |
| `deploiement/` | Mise en ligne : Caddy (HTTPS), service systemd durci, sauvegardes, guide |

## Contribuer

Toutes les idées sont bienvenues : recettes, corrections de prix, nouvelles fonctions, traductions. Ouvre une *issue* ou une *pull request*.

Le plus simple pour aider sans coder :
- partager des recettes depuis l'appli ;
- ajouter ses tickets de caisse sur [Open Prices](https://prices.openfoodfacts.org) : les prix de ta région deviennent plus justes pour tout le monde.

## Licences

- **Code** : [GNU AGPL v3](LICENSE). Tu peux l'utiliser, le modifier et le redistribuer ; une version modifiée mise en ligne doit rester libre.
- **Recettes** (`data.js`, `recettes_carnet.js`) : [CC BY-SA 4.0](LICENCE-RECETTES.txt).
- **Prix** : données [Open Prices / Open Food Facts](https://prices.openfoodfacts.org), licence ODbL.
- **Géolocalisation** : géocodage IGN / Base Adresse Nationale.
