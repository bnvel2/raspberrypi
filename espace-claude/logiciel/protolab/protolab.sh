#!/usr/bin/env bash
# ProtoLab — lanceur Linux : ouvre l'application dans une fenêtre dédiée.
DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
APP="file://$DIR/protolab.html"
PROFILE="${XDG_CONFIG_HOME:-$HOME/.config}/protolab/navigateur"
mkdir -p "$PROFILE"
for b in chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge vivaldi; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --app="$APP" --user-data-dir="$PROFILE" --class=ProtoLab --window-size=1440,900 \
         --no-first-run --no-default-browser-check "$@" >/dev/null 2>&1
  fi
done
# Flatpak / Snap
if command -v flatpak >/dev/null 2>&1 && flatpak info org.chromium.Chromium >/dev/null 2>&1; then
  exec flatpak run org.chromium.Chromium --app="$APP" --class=ProtoLab --window-size=1440,900
fi
if command -v firefox >/dev/null 2>&1; then exec firefox --new-window "$APP"; fi
exec xdg-open "$APP"
