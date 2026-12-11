#!/bin/sh
# Sauvegarde quotidienne de la base Panki Popote (copie cohérente, même serveur en marche).
# On garde 30 jours. À lancer par le minuteur panki-sauvegarde.timer.
set -eu
DOSSIER=/var/backups/panki-popote
mkdir -p "$DOSSIER"
chmod 700 "$DOSSIER"
sqlite3 /var/lib/panki-popote/panki.db ".backup '$DOSSIER/panki-$(date +%F).db'"
find "$DOSSIER" -name 'panki-*.db' -mtime +30 -delete
