#!/bin/bash
# Installation de ecran-rec sur Linux Mint / Ubuntu
set -e
cd "$(dirname "$(readlink -f "$0")")"
echo "=== Installation de ecran-rec (Linux) ==="
sudo apt update
sudo apt install -y ffmpeg python3 x11-utils pulseaudio-utils alsa-utils
sudo apt install -y python3-pynput || pip3 install --user pynput || pip3 install --user --break-system-packages pynput
chmod +x ecran_rec.py lancer_linux.sh
# Lancement automatique à l'ouverture de session
mkdir -p ~/.config/autostart
cat > ~/.config/autostart/ecran-rec.desktop <<EOD
[Desktop Entry]
Type=Application
Name=ecran-rec
Comment=Enregistreur d'écran (Ctrl+Alt+R / Ctrl+Alt+S)
Exec=python3 "$PWD/ecran_rec.py"
Terminal=false
X-GNOME-Autostart-enabled=true
EOD
echo
echo "Installé ! ecran-rec démarrera tout seul à la prochaine session."
echo "Pour le lancer tout de suite : ./lancer_linux.sh"
