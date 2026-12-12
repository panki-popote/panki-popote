# Mettre Panki Popote en ligne, en sécurité

Ce guide installe Panki Popote sur un petit serveur Linux (Debian 12 ou 13), loué ou à la maison (Raspberry Pi).
Résultat : `https://ton-domaine.fr`, HTTPS automatique, serveur cloisonné, sauvegardes quotidiennes.

Le principe :

```
Internet ──HTTPS──▶ Caddy (ports 80/443, certificat automatique)
                      └──▶ serveur Panki (127.0.0.1:8080, invisible de l'extérieur)
                             └──▶ base SQLite (/var/lib/panki-popote)
```

## Ce qui protège quoi

| Menace | Protection |
| --- | --- |
| Écoute du trafic, Wi-Fi public | HTTPS partout (Caddy + Let's Encrypt), HSTS |
| Accès direct au serveur Panki | Il n'écoute que `127.0.0.1` en mode proxy ; pare-feu : seuls 22, 80, 443 ouverts |
| Téléchargement de la base, du code, de `.git` | Le serveur ne sert qu'une **liste blanche** de 11 fichiers |
| Injection de code dans une recette (XSS) | Tout texte est échappé à l'affichage + politique de sécurité (CSP) qui interdit tout script étranger |
| Deviner le jeton d'admin | Jeton aléatoire 128 bits, comparaison en temps constant, blocage 15 min après 10 essais, mot de passe Caddy en plus (facultatif) |
| Spam de recettes | 10 envois / heure / adresse, 64 Ko maximum, validation manuelle |
| Requêtes lentes ou énormes | Délai max 20 s, taille max 64 Ko |
| Faille dans le serveur | Utilisateur sans droits, bac à sable systemd (lecture seule partout sauf ses données) |
| Panne, erreur, piratage | Sauvegarde quotidienne de la base, 30 jours d'historique |
| Vie privée | Aucun compte, aucune IP enregistrée, position arrondie à ~1 km et jamais stockée |

## 1. Avant de commencer

- **Un nom de domaine** (ex. `panki-popote.fr`, environ 10 €/an chez Gandi, OVH, Infomaniak…).
- **Un serveur** : petit serveur loué (1 Go de RAM suffit) ou Raspberry Pi 4/5.
- Dans la zone DNS du domaine, un enregistrement **A** (et **AAAA** si IPv6) vers l'adresse IP du serveur, plus `www` vers la même adresse.
- Raspberry Pi à la maison : dans la box, rediriger les ports **80 et 443** vers le Pi (et lui donner une IP fixe sur le réseau local).

## 2. Sécuriser la machine (une seule fois)

Connecté en SSH au serveur :

```sh
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y ufw unattended-upgrades sqlite3 git build-essential curl

# Mises à jour de sécurité automatiques
sudo dpkg-reconfigure -plow unattended-upgrades

# Pare-feu : seulement SSH, HTTP et HTTPS
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

**SSH par clé uniquement** (après avoir copié ta clé avec `ssh-copy-id`) : dans `/etc/ssh/sshd_config`, mettre
`PasswordAuthentication no` et `PermitRootLogin no`, puis `sudo systemctl restart ssh`.
⚠️ Vérifie dans un second terminal que tu peux encore te connecter avant de fermer le premier.

## 3. Installer Panki Popote

Deux utilisateurs séparés : `panki-build` compile le code, `panki` le fait tourner (et ne peut rien modifier).

```sh
sudo adduser --system --group --home /home/panki-build --shell /bin/bash panki-build
sudo adduser --system --group --no-create-home panki

# Rust pour l'utilisateur de compilation
sudo -u panki-build sh -c 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y'

# Code
sudo mkdir -p /opt/panki-popote && sudo chown panki-build:panki-build /opt/panki-popote
sudo -u panki-build git clone https://github.com/panki-popote/panki-popote /opt/panki-popote
cd /opt/panki-popote/serveur
sudo -u panki-build bash -lc 'cargo build --release'
```

Sur un serveur à 1 Go de RAM, si la compilation s'arrête faute de mémoire, ajouter 2 Go de swap
(`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`).

**Jeton d'administration** (fichier lisible par root seulement) :

```sh
echo "PANKI_ADMIN=$(openssl rand -hex 24)" | sudo tee /etc/panki-popote.env
sudo chmod 600 /etc/panki-popote.env
sudo cat /etc/panki-popote.env      # à noter dans ton gestionnaire de mots de passe
```

**Service** :

```sh
sudo cp /opt/panki-popote/deploiement/panki-popote.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now panki-popote
sudo systemctl status panki-popote       # doit afficher « active (running) »
```

## 4. HTTPS avec Caddy

```sh
sudo apt install -y caddy
sudo cp /opt/panki-popote/deploiement/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile           # remplacer panki-popote.fr par ton domaine
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile   # doit finir par « Valid configuration »
sudo systemctl reload caddy
```

Caddy obtient le certificat tout seul en quelques secondes et le renouvelle avant expiration.
Ouvre `https://ton-domaine.fr` : le cadenas doit apparaître.

**Mot de passe en plus sur l'administration** (conseillé) : `caddy hash-password`, puis décommenter le bloc
`@admin` / `basic_auth` du Caddyfile avec le hash obtenu, et `sudo systemctl reload caddy`.

## 5. Sauvegardes

```sh
sudo cp /opt/panki-popote/deploiement/panki-sauvegarde.service /opt/panki-popote/deploiement/panki-sauvegarde.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now panki-sauvegarde.timer
sudo systemctl start panki-sauvegarde     # première sauvegarde tout de suite
ls -l /var/backups/panki-popote
```

Pense à rapatrier de temps en temps une copie chez toi :
`scp ton-serveur:/var/backups/panki-popote/panki-AAAA-MM-JJ.db .`

## 6. Mettre à jour

```sh
sudo /opt/panki-popote/deploiement/mettre-a-jour.sh
```

### Bouton « Mettre à jour le site » dans l'administration (facultatif)

Le bouton ne fait que déposer un fichier `demande-maj` dans `/var/lib/panki-popote`. Un service système séparé
le voit, récupère le code **depuis GitHub uniquement**, le compile (sous `panki-build`, sans droits) et redémarre.
Le serveur Panki ne choisit ni la commande ni la provenance du code. Le script lancé par root est une **copie**
installée dans `/usr/local/sbin` : un changement dans le dépôt ne modifie jamais ce que root exécute.

Installation (une seule fois, après une première mise à jour qui a récupéré ces fichiers) :

```sh
sudo install -o root -g root -m 755 /opt/panki-popote/deploiement/panki-maj.sh /usr/local/sbin/panki-maj
sudo cp /opt/panki-popote/deploiement/panki-maj.service /opt/panki-popote/deploiement/panki-maj.path /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now panki-maj.path
```

Journal d'une mise à jour : `journalctl -u panki-maj -n 50`.
Si `panki-maj.sh` change un jour dans le dépôt, relancer la commande `install` ci-dessus pour l'adopter.
Le point sensible devient le compte GitHub : activer la double authentification.

## 7. Vérifier que tout est bien fermé

Depuis ton PC (remplace le domaine) :

```sh
curl -sI https://ton-domaine.fr | grep -iE "strict-transport|content-security|x-frame"
curl -s -o /dev/null -w "%{http_code}\n" https://ton-domaine.fr/serveur/panki.db   # 404 attendu
curl -s -o /dev/null -w "%{http_code}\n" http://ton-domaine.fr                     # 308 attendu (redirection HTTPS)
```

Et un bilan complet gratuit : https://observatory.mozilla.org (note visée : A ou A+).

## Après la mise en ligne

- Dans `config.js`, renseigner `url: "https://ton-domaine.fr"` pour que les partages pointent au bon endroit.
- Ne jamais publier le jeton d'administration, ni le fichier `/etc/panki-popote.env`, ni la base.
- En cas de doute (jeton divulgué) : changer la valeur dans `/etc/panki-popote.env` puis `sudo systemctl restart panki-popote`.
