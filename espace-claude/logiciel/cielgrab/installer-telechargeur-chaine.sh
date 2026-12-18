#!/bin/bash
# =====================================================================
#  CielGrab – téléchargeur des N dernières vidéos d'une chaîne YouTube
#  Installation :  bash installer-telechargeur-chaine.sh
#  Ensuite :
#    - bouton « Télécharger » de la page CielGrab (lien cielgrab://…)
#    - ou en terminal :  cielgrab-chaine "https://www.youtube.com/@chaine" 6
#  Les vidéos vont dans ~/Vidéos/<nom de la chaîne>/
# =====================================================================
set -e
mkdir -p "$HOME/.config/cielgrab"; [ -f "$HOME/.config/cielgrab/navigateur" ] || echo firefox > "$HOME/.config/cielgrab/navigateur"
BIN="$HOME/.local/bin/cielgrab-chaine"
APPS="$HOME/.local/share/applications"
VENV="$HOME/.local/share/cielgrab/venv"

mkdir -p "$(dirname "$BIN")" "$APPS"

cat > "$BIN" <<'SCRIPT'
#!/bin/bash
# cielgrab-chaine  URL_CHAINE  NOMBRE      (ou un lien cielgrab://chaine?url=…&n=…)
VENV="$HOME/.local/share/cielgrab/venv"
YTDLP="$VENV/bin/yt-dlp"
export PATH="$VENV/bin:$PATH"

# --- lien cielgrab:// venant du navigateur : on ouvre un terminal pour voir la progression
if [ "${1#cielgrab:}" != "$1" ]; then
    PARSE=$(python3 - "$1" <<'PY'
import sys, urllib.parse as u
q = u.parse_qs(u.urlsplit(sys.argv[1]).query)
print(q.get("url", [""])[0]); print(q.get("n", [""])[0])
PY
)
    URL=$(printf '%s\n' "$PARSE" | sed -n 1p)
    N=$(printf '%s\n' "$PARSE" | sed -n 2p)
    for T in gnome-terminal mate-terminal xfce4-terminal konsole xterm; do
        if command -v "$T" >/dev/null 2>&1; then
            case "$T" in
                gnome-terminal|mate-terminal) exec "$T" -- "$0" "$URL" "$N" --pause ;;
                xfce4-terminal) exec "$T" -x "$0" "$URL" "$N" --pause ;;
                *) exec "$T" -e "$0" "$URL" "$N" --pause ;;
            esac
        fi
    done
    exec "$0" "$URL" "$N"
fi

URL="$1"; N="$2"; PAUSE="$3"
fin() { [ "$PAUSE" = "--pause" ] && { echo; read -r -p "Appuyez sur Entrée pour fermer…" _; }; exit "${1:-0}"; }

# --- vérifications (le lien vient d'une page web : on n'accepte qu'une chaîne YouTube)
if ! printf '%s' "$URL" | grep -Eq '^https://(www\.|m\.)?youtube\.com/(@[A-Za-z0-9._-]+|channel/[A-Za-z0-9_-]+|c/[A-Za-z0-9._-]+|user/[A-Za-z0-9._-]+)(/(videos|streams|shorts)?)?/?$'; then
    echo "Lien refusé : il faut le lien d'une CHAÎNE YouTube (https://www.youtube.com/@nom)."
    echo "Reçu : $URL"; fin 1
fi
if ! printf '%s' "$N" | grep -Eq '^[0-9]{1,3}$' || [ "$N" -lt 1 ] || [ "$N" -gt 200 ]; then
    echo "Nombre de vidéos invalide (entre 1 et 200) : $N"; fin 1
fi
case "$URL" in */videos|*/streams|*/shorts) ;; *) URL="${URL%/}/videos" ;; esac

if [ ! -x "$YTDLP" ]; then
    echo "Le moteur yt-dlp n'est pas installé : lancez CielGrab une première fois."; fin 1
fi
VIDEOS=$(xdg-user-dir VIDEOS 2>/dev/null); [ -d "$VIDEOS" ] && [ "$VIDEOS" != "$HOME" ] || VIDEOS="$HOME/Vidéos"
mkdir -p "$VIDEOS" "$HOME/.cache/cielgrab/chaine"

NAV=$(cat "$HOME/.config/cielgrab/navigateur" 2>/dev/null || echo firefox)
COOK=(); [ -n "$NAV" ] && [ "$NAV" != "aucun" ] && COOK=(--cookies-from-browser "$NAV")
echo "CielGrab – $N dernière(s) vidéo(s) de $URL"
echo "Destination : $VIDEOS/<nom de la chaîne>/"
echo
"$YTDLP" --ignore-config "${COOK[@]}" -I "1:$N" \
    --match-filter "!is_live & live_status!=is_upcoming" \
    -f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b" \
    --merge-output-format mp4 \
    -P "$VIDEOS" -P "temp:$HOME/.cache/cielgrab/chaine" \
    -o "%(channel)s/%(upload_date>%Y-%m-%d)s - %(title)s.%(ext)s" \
    "$URL"
RC=$?
echo
if [ $RC -eq 0 ]; then
    echo "✔ Terminé. Les vidéos sont dans $VIDEOS/"
    notify-send -i cielgrab "CielGrab" "Téléchargement de la chaîne terminé" 2>/dev/null || true
else
    echo "✖ Il y a eu une erreur (voir ci-dessus). Essayez « Mettre à jour le moteur » dans CielGrab."
fi
fin $RC
SCRIPT
chmod +x "$BIN"

# --- gestionnaire des liens cielgrab:// pour le bouton de la page
cat > "$APPS/cielgrab-chaine.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=CielGrab – chaîne
Comment=Télécharger les dernières vidéos d'une chaîne YouTube
Exec=$BIN %u
Icon=cielgrab
Terminal=false
NoDisplay=true
MimeType=x-scheme-handler/cielgrab;
EOF
update-desktop-database "$APPS" 2>/dev/null || true
xdg-mime default cielgrab-chaine.desktop x-scheme-handler/cielgrab

if [ ! -x "$VENV/bin/yt-dlp" ]; then
    echo "Attention : lancez CielGrab une première fois pour installer le moteur."
fi
printf '\033[1;32m%s\033[0m\n' "✔ Téléchargeur de chaîne installé."
echo "  Bouton de la page CielGrab  : ouvre un terminal et télécharge"
echo "  En terminal                 : cielgrab-chaine \"https://www.youtube.com/@chaine\" 6"
