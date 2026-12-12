#!/bin/sh
# Met à jour Panki Popote depuis GitHub, recompile et redémarre.
# Usage :  sudo /opt/panki-popote/deploiement/mettre-a-jour.sh
set -eu
if [ -x /usr/local/sbin/panki-maj ]; then
  # même chemin que le bouton de l'administration (le résultat y sera affiché)
  /usr/local/sbin/panki-maj
else
  sudo -u panki-build bash -lc 'cd /opt/panki-popote && git pull --ff-only && cd serveur && cargo build --release'
  systemctl restart panki-popote
fi
systemctl --no-pager status panki-popote | head -5
