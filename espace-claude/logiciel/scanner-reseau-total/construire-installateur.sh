#!/bin/bash
# Compile le logiciel, copie ../ScannerReseauTotal.exe (Windows) puis assemble ../installer-scanner-reseau-total.sh (un seul fichier à distribuer).
set -e
cd "$(dirname "$0")"
bash compiler.sh
cp ScannerReseauTotal.exe ../ScannerReseauTotal.exe
S=../installer-scanner-reseau-total.sh
cat > "$S" <<'T'
#!/bin/bash
# Scanner Réseau Total 2 - installateur Linux (Mint / Ubuntu / Debian)
# Usage : bash installer-scanner-reseau-total.sh [--desinstaller]     (sans sudo devant : il le demande lui-même)
set -e
D="$(mktemp -d)"
trap 'rm -rf "$D"' EXIT
sed '1,/^__ARCHIVE__$/d' "$0" | base64 -d | tar xz -C "$D"
bash "$D/installer.sh" "$@"
# Icône sur le bureau
B="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
if [ -n "$B" ] && [ -d "$B" ] && [ "$B" != "$HOME" ]; then
  if [ "$1" = "--desinstaller" ] || [ "$1" = "--uninstall" ]; then
    rm -f "$B/scannerreseautotal.desktop"
  else
    cp /usr/share/applications/scannerreseautotal.desktop "$B/" && chmod +x "$B/scannerreseautotal.desktop"
  fi
fi
exit 0
__ARCHIVE__
T
tar cz --owner=0 --group=0 ScannerReseauTotal.exe installer.sh scannerreseautotal.png LISEZMOI.txt | base64 >> "$S"
chmod +x "$S"
