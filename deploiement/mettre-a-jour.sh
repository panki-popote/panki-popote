#!/bin/sh
# Met à jour Panki Popote depuis GitHub, recompile et redémarre.
# Usage :  sudo /opt/panki-popote/deploiement/mettre-a-jour.sh
set -eu
sudo -u panki-build bash -lc 'cd /opt/panki-popote && git pull --ff-only && cd serveur && cargo build --release'
systemctl restart panki-popote
systemctl --no-pager status panki-popote | head -5
