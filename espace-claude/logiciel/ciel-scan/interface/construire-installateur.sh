#!/usr/bin/env bash
# Assemble installer-ciel-scan.sh à partir du moteur compilé et de l'interface.
# Usage : construire-installateur.sh [chemin du moteur compilé]
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
MOTEUR="${1:-$ICI/../target/release/ciel-scan}"
SORTIE="$ICI/../../installer-ciel-scan.sh"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/ciel-scan"
cp "$MOTEUR" "$TMP/ciel-scan/ciel-scan"
cp "$ICI/interface.py" "$ICI/ciel-scan.svg" "$ICI/fabricants.txt" "$ICI/fabricants-LICENCE.txt" "$ICI/../README.md" "$TMP/ciel-scan/"
cp "$ICI/installateur-entete.sh" "$SORTIE"
tar -cz --owner=0 --group=0 -C "$TMP" ciel-scan | base64 >> "$SORTIE"
chmod 755 "$SORTIE"
echo "Créé : $SORTIE"
