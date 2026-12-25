#!/usr/bin/env bash
# Installe ou réinstalle ciel-scan v3 (scanner réseau avec interface graphique) sur Linux Mint,
# Ubuntu ou Debian 64 bits, avec une icône sur le bureau et une entrée dans le menu.
# Le mot de passe n'est demandé que s'il manque un paquet du système.
#
#   bash installer-ciel-scan.sh                 installer ou réinstaller
#   bash installer-ciel-scan.sh --desinstaller  retirer le logiciel (vos résultats sont gardés)
set -euo pipefail

erreur() { echo "ERREUR : $*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || erreur "lancez ce script sans sudo : bash installer-ciel-scan.sh"
[ "$(uname -m)" = x86_64 ] || erreur "ce programme est prévu pour un PC 64 bits (ici : $(uname -m))."
ACTION="${1:-}"
case "$ACTION" in ""|--desinstaller) ;; *) erreur "option inconnue : $ACTION" ;; esac

DONNEES="${XDG_DATA_HOME:-$HOME/.local/share}"
DEST="$DONNEES/ciel-scan"
BIN="$HOME/.local/bin/ciel-scan"
MENU="$DONNEES/applications/ciel-scan.desktop"

dossier() { # nom XDG, puis noms possibles
  local d; d="$(xdg-user-dir "$1" 2>/dev/null || true)"
  if [ -z "$d" ] || [ "${d%/}" = "$HOME" ]; then
    d="$HOME/$2"; if [ ! -d "$d" ] && [ -d "$HOME/$3" ]; then d="$HOME/$3"; fi
  fi
  echo "$d"
}
RACCOURCI="$(dossier DESKTOP Bureau Desktop)/ciel-scan.desktop"
RESULTATS="$(dossier DOCUMENTS Documents Documents)/Scans réseau"

if [ "$ACTION" = "--desinstaller" ]; then
  rm -rf "$DEST"; rm -f "$BIN" "$MENU" "$RACCOURCI"
  echo "ciel-scan est retiré. Vos résultats restent dans : $RESULTATS"
  exit 0
fi

# Interface graphique : GTK 3 pour Python (déjà présent sur Linux Mint en général)
interface_ok() { /usr/bin/python3 -c 'import gi; gi.require_version("Gtk", "3.0"); from gi.repository import Gtk' 2>/dev/null; }
MANQUE=()
interface_ok || MANQUE+=(python3 python3-gi gir1.2-gtk-3.0)
command -v ping >/dev/null || MANQUE+=(iputils-ping)
command -v ip >/dev/null || MANQUE+=(iproute2)
if [ "${#MANQUE[@]}" -gt 0 ]; then
  echo "Paquets à installer : ${MANQUE[*]} (votre mot de passe peut être demandé)"
  sudo apt-get update || true
  sudo apt-get install -y "${MANQUE[@]}" || erreur "l'installation des paquets a échoué (connexion Internet ?)."
  interface_ok || erreur "GTK 3 pour Python reste introuvable."
fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
sed '1,/^__ARCHIVE__$/d' "$0" | base64 -d | tar -xz -C "$TMP" || erreur "fichier incomplet : téléchargez-le à nouveau."
chmod 755 "$TMP/ciel-scan/ciel-scan"
"$TMP/ciel-scan/ciel-scan" --version >/dev/null || erreur "ciel-scan ne démarre pas sur ce PC."

chmod 755 "$TMP/ciel-scan/interface.py"

rm -rf "$DEST"
mkdir -p "$DEST" "$(dirname "$BIN")" "$(dirname "$MENU")" "$(dirname "$RACCOURCI")"
cp -r "$TMP/ciel-scan/." "$DEST/"
ln -sfn "$DEST/ciel-scan" "$BIN"
cat > "$MENU" <<D
[Desktop Entry]
Type=Application
Version=1.0
Name=ciel-scan
GenericName=Scanner réseau
Comment=Machines, ports ouverts, vulnérabilités possibles et solutions
Exec="$DEST/interface.py"
Icon=$DEST/ciel-scan.svg
Terminal=false
StartupWMClass=ciel-scan
Categories=System;Network;
Keywords=scan;réseau;ports;IP;
D
install -m 755 "$MENU" "$RACCOURCI"
# Autorise l'icône (Xfce et autres bureaux) pour éviter l'avertissement au premier double-clic
if command -v gio >/dev/null; then
  gio set "$RACCOURCI" metadata::trusted true 2>/dev/null || true
  gio set -t string "$RACCOURCI" metadata::xfce-exe-checksum "$(sha256sum "$RACCOURCI" | cut -d' ' -f1)" 2>/dev/null || true
fi

echo
echo "ciel-scan v3 est installé."
echo " - Bureau : double-cliquez sur l'icône « ciel-scan »"
echo " - Menu   : cherchez « ciel-scan »"
echo " - En ligne de commande : ~/.local/bin/ciel-scan --help"
exit 0
__ARCHIVE__
