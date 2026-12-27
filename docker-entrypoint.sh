#!/bin/sh
# Volumes älterer RIKER-Versionen gehören root. Hier einmal an "node" übergeben
# und den Server danach ohne root-Rechte starten.
set -e

if [ "$(id -u)" != "0" ]; then
  exec "$@"
fi

if chown -R node:node /app/data /app/prints; then
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups -- "$@"
fi

echo "WARNUNG: /app/data oder /app/prints lassen sich nicht übergeben. RIKER läuft als root weiter." >&2
exec "$@"
