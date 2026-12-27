#!/bin/bash
# Installation de Scanner Reseau Total (Linux Mint / Ubuntu / Debian)
# Usage : bash installer.sh            (installation pour tous, demande sudo)
#         bash installer.sh --desinstaller
set -e
ICI="$(cd "$(dirname "$0")" && pwd)"
DEST=/opt/scannerreseautotal

if [ "$1" = "--desinstaller" ] || [ "$1" = "--uninstall" ]; then
  sudo rm -rf "$DEST" /usr/local/bin/scannerreseautotal \
       /usr/share/applications/scannerreseautotal.desktop \
       /usr/share/icons/hicolor/256x256/apps/scannerreseautotal.png
  sudo update-desktop-database 2>/dev/null || true
  echo "Scanner Reseau Total est desinstalle (vos donnees dans ~/.config/ScannerReseau sont conservees)."
  exit 0
fi

echo "==> Installation des dependances (Mono, ping, outils reseau)..."
sudo apt-get update || echo "(mise a jour de la liste des paquets incomplete, on continue)"
sudo apt-get install -y mono-runtime libmono-system-windows-forms4.0-cil libmono-system-drawing4.0-cil \
     libmono-system-core4.0-cil libmono-system4.0-cil libmono-system-numerics4.0-cil libgdiplus \
     iputils-ping net-tools xdg-utils cups-client fonts-liberation

# Ferme l'ancienne version si elle est ouverte
pkill -f "^mono $DEST/ScannerReseauTotal.exe" 2>/dev/null || true

echo "==> Copie des fichiers dans $DEST ..."
sudo mkdir -p "$DEST"
sudo install -m 755 "$ICI/ScannerReseauTotal.exe" "$DEST/ScannerReseauTotal.exe"
sudo install -D -m 644 "$ICI/scannerreseautotal.png" /usr/share/icons/hicolor/256x256/apps/scannerreseautotal.png

sudo tee /usr/local/bin/scannerreseautotal >/dev/null <<'LAUNCH'
#!/bin/sh
exec mono /opt/scannerreseautotal/ScannerReseauTotal.exe "$@"
LAUNCH
sudo chmod 755 /usr/local/bin/scannerreseautotal

sudo tee /usr/share/applications/scannerreseautotal.desktop >/dev/null <<'DESK'
[Desktop Entry]
Type=Application
Name=Scanner Réseau Total
Comment=Inventaire des appareils du réseau : IP, MAC, fabricant, type et ports ouverts
Exec=/usr/local/bin/scannerreseautotal
Icon=scannerreseautotal
Terminal=false
Categories=Network;System;Utility;
Keywords=reseau;scan;ip;mac;ports;
DESK
sudo update-desktop-database 2>/dev/null || true
sudo gtk-update-icon-cache -f /usr/share/icons/hicolor 2>/dev/null || true

echo
echo "Installation terminee."
echo "Lancez « Scanner Réseau Total » depuis le menu (categorie Reseau/Accessoires) ou tapez : scannerreseautotal"
