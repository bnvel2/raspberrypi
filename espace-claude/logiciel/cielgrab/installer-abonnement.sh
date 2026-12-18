#!/bin/bash
# =====================================================================
#  CielGrab – abonnement automatique à une chaîne YouTube
#  Usage :  bash installer-abonnement.sh "LIEN_DE_LA_CHAINE" [dossier]
#  Exemple: bash installer-abonnement.sh "https://www.youtube.com/@machaine"
#  Toutes les heures, les nouvelles vidéos de la chaîne sont téléchargées
#  dans le dossier choisi (par défaut ~/Vidéos/<nom de la chaîne>).
#  Désinstaller :  bash installer-abonnement.sh --desinstaller
#  Lister       :  bash installer-abonnement.sh --liste
# =====================================================================
set -e

CONF_DIR="$HOME/.config/cielgrab"
LISTE="$CONF_DIR/abonnements.txt"
ARCHIVE="$CONF_DIR/deja-telecharges.txt"
VENV="$HOME/.local/share/cielgrab/venv"
YTDLP="$VENV/bin/yt-dlp"
BIN="$HOME/.local/bin/cielgrab-abonnements"
UNIT_DIR="$HOME/.config/systemd/user"

vert()  { printf '\033[1;32m%s\033[0m\n' "$*"; }
rouge() { printf '\033[1;31m%s\033[0m\n' "$*"; }

# ---------------------------------------------------------------- options
if [ "$1" = "--desinstaller" ]; then
    systemctl --user disable --now cielgrab-abonnements.timer 2>/dev/null || true
    rm -f "$UNIT_DIR/cielgrab-abonnements.timer" "$UNIT_DIR/cielgrab-abonnements.service" "$BIN"
    systemctl --user daemon-reload
    vert "Abonnements automatiques arrêtés (les vidéos déjà téléchargées sont conservées)."
    exit 0
fi
if [ "$1" = "--liste" ]; then
    [ -s "$LISTE" ] && cat "$LISTE" || echo "Aucun abonnement."
    systemctl --user list-timers cielgrab-abonnements.timer --no-pager 2>/dev/null || true
    exit 0
fi
if [ -z "$1" ]; then
    rouge "Indiquez le lien de la chaîne, par exemple :"
    echo  "  bash $0 \"https://www.youtube.com/@machaine\""
    exit 1
fi

URL="$1"
case "$URL" in
    *youtube.com/watch*|*youtu.be/*)
        rouge "C'est le lien d'une vidéo. Il faut le lien de la CHAÎNE :"
        echo  "sur YouTube, cliquez sur le nom de la chaîne sous la vidéo, puis copiez l'adresse."
        exit 1 ;;
    *youtube.com/*) ;;
    *) rouge "Lien non reconnu : $URL"; exit 1 ;;
esac
# On surveille l'onglet « Vidéos » de la chaîne
URL="${URL%%\?*}"; URL="${URL%/}"
case "$URL" in
    */videos|*/streams|*/shorts|*/playlist*) ;;
    *) URL="$URL/videos" ;;
esac

# ---------------------------------------------------------------- moteur
if [ ! -x "$YTDLP" ]; then
    echo "Installation du moteur yt-dlp (1 à 2 minutes)…"
    mkdir -p "$(dirname "$VENV")"
    python3 -m venv "$VENV"
    "$VENV/bin/pip" install -q --upgrade --disable-pip-version-check "yt-dlp[default]" deno
fi
export PATH="$VENV/bin:$PATH"
mkdir -p "$CONF_DIR"; [ -f "$CONF_DIR/navigateur" ] || echo firefox > "$CONF_DIR/navigateur"
NAV=$(cat "$CONF_DIR/navigateur"); COOK=(); [ -n "$NAV" ] && [ "$NAV" != "aucun" ] && COOK=(--cookies-from-browser "$NAV")

echo "Lecture de la chaîne…"
ERR=$(mktemp)
NOM=$("$YTDLP" --ignore-config "${COOK[@]}" --flat-playlist --playlist-items 1 \
      --print "%(playlist_channel,playlist_uploader,channel,uploader,playlist_title)s" "$URL" 2>"$ERR" | head -n1)
if [ -z "$NOM" ]; then
    rouge "Impossible de lire cette chaîne. Message du moteur :"
    grep -E "ERROR|WARNING" "$ERR" | tail -n 5
    echo "Version du moteur : $("$YTDLP" --version 2>&1)  –  Python : $(python3 --version 2>&1)"
    rm -f "$ERR"; exit 1
fi
rm -f "$ERR"
# si YouTube ne donne pas le nom, on prend celui du lien (@nom)
if [ "$NOM" = "NA" ]; then
    NOM=$(printf '%s' "$URL" | sed -E 's#.*/(@[^/]+).*#\1#; s#^@##')
fi
NOM="${NOM% - Videos}"; NOM="${NOM% - Vidéos}"
NOM_DOSSIER=$(printf '%s' "$NOM" | tr '/' '-')
DOSSIER="${2:-$(xdg-user-dir VIDEOS 2>/dev/null || echo "$HOME/Vidéos")/$NOM_DOSSIER}"
mkdir -p "$DOSSIER" "$CONF_DIR"
touch "$ARCHIVE" "$LISTE"
[ -f "$CONF_DIR/navigateur" ] || echo firefox > "$CONF_DIR/navigateur"

# ---------------------------------------------------------------- liste
if grep -qF "$URL|" "$LISTE"; then
    echo "Chaîne déjà suivie : mise à jour du dossier."
    grep -vF "$URL|" "$LISTE" > "$LISTE.tmp" || true
    mv "$LISTE.tmp" "$LISTE"
fi
echo "$URL|$DOSSIER|$NOM" >> "$LISTE"

# Les vidéos déjà en ligne sont notées comme « vues » : seules les
# NOUVELLES vidéos seront téléchargées.
echo "Repérage des vidéos déjà publiées (elles ne seront pas téléchargées)…"
"$YTDLP" --ignore-config "${COOK[@]}" --flat-playlist --print "youtube %(id)s" "$URL" 2>/dev/null >> "$ARCHIVE" || true
sort -u "$ARCHIVE" -o "$ARCHIVE"

# ---------------------------------------------------------------- script de relève
mkdir -p "$(dirname "$BIN")"
cat > "$BIN" <<'SCRIPT'
#!/bin/bash
# Relève des abonnements CielGrab (lancé toutes les heures par systemd)
CONF_DIR="$HOME/.config/cielgrab"
LISTE="$CONF_DIR/abonnements.txt"
ARCHIVE="$CONF_DIR/deja-telecharges.txt"
JOURNAL="$CONF_DIR/abonnements.log"
VENV="$HOME/.local/share/cielgrab/venv"
export PATH="$VENV/bin:$PATH"
[ -s "$LISTE" ] || exit 0
exec 9>"$CONF_DIR/.verrou"; flock -n 9 || exit 0   # une seule relève à la fois

# mise à jour du moteur une fois par semaine
STAMP="$CONF_DIR/.maj-moteur"
if [ ! -f "$STAMP" ] || [ -n "$(find "$STAMP" -mtime +6 2>/dev/null)" ]; then
    "$VENV/bin/pip" install -q --upgrade --disable-pip-version-check "yt-dlp[default]" deno >/dev/null 2>&1 && touch "$STAMP"
fi

NAV=$(cat "$HOME/.config/cielgrab/navigateur" 2>/dev/null || echo firefox)
COOK=(); [ -n "$NAV" ] && [ "$NAV" != "aucun" ] && COOK=(--cookies-from-browser "$NAV")
echo "=== $(date '+%d/%m/%Y %H:%M') ===" >> "$JOURNAL"
while IFS='|' read -r URL DOSSIER NOM; do
    [ -z "$URL" ] && continue
    mkdir -p "$DOSSIER"
    TMP="$HOME/.cache/cielgrab/abonnements"; mkdir -p "$TMP"
    yt-dlp --ignore-config "${COOK[@]}" --no-colors --newline \
        --download-archive "$ARCHIVE" --break-on-existing \
        --playlist-end 15 --match-filter "!is_live & live_status!=is_upcoming" \
        -f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b" \
        --merge-output-format mp4 \
        -P "$DOSSIER" -P "temp:$TMP" \
        -o "%(upload_date>%Y-%m-%d)s - %(title)s.%(ext)s" \
        --print "after_move:NOUVEAU|%(title)s" --no-simulate \
        "$URL" 2>>"$JOURNAL" | while IFS= read -r L; do
            case "$L" in
                NOUVEAU\|*)
                    T="${L#NOUVEAU|}"
                    echo "Téléchargé : $T" >> "$JOURNAL"
                    notify-send -i cielgrab "CielGrab – $NOM" "Nouvelle vidéo enregistrée :\n$T" 2>/dev/null || true ;;
            esac
        done
done < "$LISTE"
# journal limité aux 500 dernières lignes
tail -n 500 "$JOURNAL" > "$JOURNAL.tmp" && mv "$JOURNAL.tmp" "$JOURNAL"
SCRIPT
chmod +x "$BIN"

# ---------------------------------------------------------------- systemd (utilisateur)
mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/cielgrab-abonnements.service" <<EOF
[Unit]
Description=CielGrab - téléchargement des nouvelles vidéos des chaînes suivies
After=network-online.target

[Service]
Type=oneshot
ExecStart=$BIN
Nice=10
EOF
cat > "$UNIT_DIR/cielgrab-abonnements.timer" <<EOF
[Unit]
Description=CielGrab - relève des abonnements toutes les heures

[Timer]
OnBootSec=5min
OnUnitActiveSec=1h
Persistent=true

[Install]
WantedBy=timers.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now cielgrab-abonnements.timer >/dev/null

echo
vert "✔ Abonnement activé : $NOM"
echo "  Dossier      : $DOSSIER"
echo "  Vérification : toutes les heures (et 5 min après le démarrage du PC)"
echo "  Journal      : $CONF_DIR/abonnements.log"
echo "  Seules les vidéos publiées à partir de maintenant seront téléchargées."
