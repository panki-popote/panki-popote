#!/bin/sh
# Mise à jour demandée depuis la page d'administration de Panki Popote.
#
# Ce script est INSTALLÉ EN COPIE dans /usr/local/sbin/panki-maj (propriété de root) :
# root n'exécute donc jamais un script venu du dépôt. Il ne fait que :
#   1. récupérer le code depuis GitHub et le compiler, sous l'utilisateur sans droits panki-build ;
#   2. noter le résultat pour la page d'administration ;
#   3. redémarrer le service si tout s'est bien passé.
# Après une modification de ce fichier, il faut le réinstaller à la main (voir DEPLOIEMENT.md).
set -u
DOSSIER=/var/lib/panki-popote
DEMANDE="$DOSSIER/demande-maj"
ETAT="$DOSSIER/maj-etat.json"

rm -f "$DEMANDE"
debut=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if journal=$(runuser -u panki-build -- bash -lc 'cd /opt/panki-popote && git pull --ff-only && cd serveur && cargo build --release' 2>&1); then
  resultat=ok
else
  resultat=echec
fi
version=$(runuser -u panki-build -- git -C /opt/panki-popote log -1 --format='%h %s' 2>/dev/null | tr -d '"\\' | tr -cd '[:print:]' | cut -c1-120)

printf '{"date":"%s","resultat":"%s","version":"%s"}\n' "$debut" "$resultat" "$version" > "$ETAT.tmp"
chown panki:panki "$ETAT.tmp"
chmod 640 "$ETAT.tmp"
mv "$ETAT.tmp" "$ETAT"

echo "$journal" | tail -n 20
if [ "$resultat" = ok ]; then
  systemctl restart panki-popote
else
  echo "Échec de la mise à jour : le site continue avec l'ancienne version." >&2
  exit 1
fi
