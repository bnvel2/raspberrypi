#!/usr/bin/env bash
# ProtoLab — installation pour l'utilisateur courant (aucun droit administrateur nécessaire)
set -e
SRC="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/protolab"
BIN="$HOME/.local/bin"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICONS="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/scalable/apps"
mkdir -p "$DEST" "$BIN" "$APPS" "$ICONS"
cp "$SRC/protolab.html" "$SRC/protolab.sh" "$SRC/protolab.svg" "$SRC/LISEZMOI.txt" "$DEST/"
chmod +x "$DEST/protolab.sh"
ln -sf "$DEST/protolab.sh" "$BIN/protolab"
cp "$SRC/protolab.svg" "$ICONS/protolab.svg"
cat > "$APPS/protolab.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=ProtoLab
GenericName=Atelier d'électronique
Comment=Plaque d'essai, schéma, circuit imprimé et simulation de circuits
Exec=$DEST/protolab.sh
Icon=protolab
Terminal=false
Categories=Education;Electronics;Engineering;Science;
Keywords=électronique;breadboard;plaque;schéma;PCB;simulation;Fritzing;
StartupWMClass=ProtoLab
DESK
chmod +x "$APPS/protolab.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" >/dev/null 2>&1 || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor" >/dev/null 2>&1 || true
echo "ProtoLab est installé."
echo " - Menu des applications : rubrique Éducation (ou cherchez « ProtoLab »)"
echo " - Terminal : protolab   (si la commande est introuvable, ajoutez ~/.local/bin au PATH)"
if ! command -v chromium >/dev/null 2>&1 && ! command -v chromium-browser >/dev/null 2>&1 && ! command -v google-chrome >/dev/null 2>&1; then
  echo
  echo "Conseil : installez Chromium pour avoir ProtoLab dans sa propre fenêtre :"
  echo "   sudo apt install chromium     (Debian / Raspberry Pi OS)   ou   sudo apt install chromium-browser (Ubuntu)"
fi
