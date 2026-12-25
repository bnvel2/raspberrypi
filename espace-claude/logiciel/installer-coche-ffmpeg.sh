#!/bin/bash
# Installe Coche FFmpeg 1.1 (interface à cocher pour ffmpeg) sur Linux Mint, Ubuntu ou Debian.
#   Installer    : bash installer-coche-ffmpeg.sh
#   Désinstaller : bash installer-coche-ffmpeg.sh --desinstaller
set -e

if [ "$(id -u)" -eq 0 ]; then
    echo "Lance ce script SANS sudo : bash installer-coche-ffmpeg.sh"
    echo "(le mot de passe sera demandé seulement si un paquet manque)"
    exit 1
fi

PROG="$HOME/.local/share/coche-ffmpeg"
BIN="$HOME/.local/bin"
MENU="$HOME/.local/share/applications"
ICONES="$HOME/.local/share/icons/hicolor/scalable/apps"

if [ "$1" = "--desinstaller" ]; then
    rm -f "$PROG/coche-ffmpeg.py" "$BIN/coche-ffmpeg" "$MENU/coche-ffmpeg.desktop" "$ICONES/coche-ffmpeg.svg"
    rmdir "$PROG" 2>/dev/null || true
    echo "Coche FFmpeg est désinstallé. Tes vidéos ne sont pas touchées."
    exit 0
fi

echo "1/3  Vérification des paquets nécessaires..."
MANQUE=""
for p in python3 python3-gi gir1.2-gtk-3.0 ffmpeg; do
    dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q "install ok installed" || MANQUE="$MANQUE $p"
done
if [ -n "$MANQUE" ]; then
    echo "     À installer :$MANQUE"
    sudo apt-get update || echo "     (mise à jour des listes incomplète, on continue)"
    sudo apt-get install -y $MANQUE
fi

echo "2/3  Copie du programme..."
mkdir -p "$PROG" "$BIN" "$MENU" "$ICONES"
cat > "$PROG/coche-ffmpeg.py" <<'FIN_DU_PROGRAMME'
#!/usr/bin/python3
# -*- coding: utf-8 -*-
# Coche FFmpeg 1.1 - interface à cocher pour ffmpeg (Linux), en un seul fichier.
# Prérequis : sudo apt install python3-gi gir1.2-gtk-3.0 ffmpeg
# Lancement : python3 coche-ffmpeg.py [fichiers]


# ==================== options ====================
"""Catalogue des cases à cocher. Chaque option = une case + d'éventuels champs."""


def ch(cle, choix, defaut):            # liste déroulante : [(valeur, libellé)]
    return dict(cle=cle, type="choix", choix=choix, defaut=defaut)


def nb(cle, mini, maxi, defaut, pas=1, unite="", dec=0):
    return dict(cle=cle, type="nombre", min=mini, max=maxi, defaut=defaut, pas=pas, unite=unite, dec=dec)


def cu(cle, mini, maxi, defaut, pas=0.05):
    return dict(cle=cle, type="curseur", min=mini, max=maxi, defaut=defaut, pas=pas)


def tps(cle="v", defaut=0):
    return dict(cle=cle, type="temps", defaut=defaut)


def txt(cle="v", defaut="", indice=""):
    return dict(cle=cle, type="texte", defaut=defaut, indice=indice)


def fic(cle, filtre):
    return dict(cle=cle, type="fichier", defaut="", filtre=filtre)


def op(id, titre, aide="", *champs, groupe=None, filtres=(), encodeurs=()):
    return dict(id=id, titre=titre, aide=aide, champs=list(champs), groupe=groupe,
                filtres=filtres, encodeurs=encodeurs)


COINS = [("bd", "en bas à droite"), ("bg", "en bas à gauche"), ("hd", "en haut à droite"),
         ("hg", "en haut à gauche"), ("bc", "en bas au centre"), ("hc", "en haut au centre"), ("c", "au centre")]
COULEURS = [("white", "blanc"), ("black", "noir"), ("yellow", "jaune"), ("red", "rouge"),
            ("cyan", "cyan"), ("lime", "vert"), ("orange", "orange")]
SEC = [(0.5, "½ seconde"), (1, "1 seconde"), (2, "2 secondes"), (3, "3 secondes"), (5, "5 secondes")]

CATEGORIES = [
 ("Format et poids", "video-x-generic-symbolic", [
  op("format", "Convertir la vidéo", "Sans cette case, le format d'origine est gardé.",
     ch("v", [("mp4_h264", "MP4 – H.264 (lisible partout)"), ("mp4_h265", "MP4 – H.265 (deux fois plus léger)"),
              ("mp4_av1", "MP4 – AV1 (le plus léger, récent)"), ("mkv_h264", "MKV – H.264"), ("mkv_h265", "MKV – H.265"),
              ("webm_vp9", "WebM – VP9 (sites web)"), ("mov_h264", "MOV – H.264 (Apple)"),
              ("mov_prores", "MOV – ProRes (montage pro, très lourd)"), ("avi_h264", "AVI – H.264"),
              ("mpg_mpeg2", "MPG – MPEG-2 (vieux lecteurs)"),
              ("wmv_wmv2", "WMV – Windows Media"), ("m4v_h264", "M4V – H.264 (Apple)"), ("flv_h264", "FLV – H.264"),
              ("ts_h264", "TS – H.264 (télévision)"), ("3gp_h264", "3GP – H.264 (anciens téléphones)"), ("ogv_theora", "OGV – Theora (logiciel libre)"),
              ("mp4_copie", "MP4 sans réencoder (instantané)"), ("mkv_copie", "MKV sans réencoder (instantané)"),
              ("mov_copie", "MOV sans réencoder (instantané)")],
        "mp4_h264"), groupe="sortie"),
  op("audio_seul", "Extraire seulement le son", "Crée un fichier audio, sans l'image.",
     ch("v", [("mp3", "MP3"), ("m4a", "M4A (AAC)"), ("ogg", "OGG (Vorbis)"), ("opus", "Opus"),
              ("flac", "FLAC (sans perte)"), ("wav", "WAV (non compressé)")], "mp3"), groupe="sortie"),
  op("gif", "Créer un GIF animé", "Idéal sur un court extrait : pense à couper début et fin.",
     ch("l", [(320, "320 px de large"), (480, "480 px de large"), (640, "640 px de large"), (800, "800 px de large")], 480),
     ch("ips", [(8, "8 images/s"), (12, "12 images/s"), (15, "15 images/s"), (25, "25 images/s")], 12), groupe="sortie"),
  op("images", "Extraire des images", "Range les images dans un nouveau dossier.",
     ch("v", [("1", "1 image par seconde"), ("1/5", "1 image toutes les 5 s"), ("1/10", "1 image toutes les 10 s"),
              ("1/60", "1 image par minute"), ("tout", "toutes les images")], "1/10"),
     ch("ext", [("jpg", "JPG"), ("png", "PNG")], "jpg"), groupe="sortie"),
  op("miniature", "Capturer une seule image", "Choisit l'image à l'instant indiqué.", tps(),
     ch("ext", [("jpg", "JPG"), ("png", "PNG")], "jpg"), groupe="sortie"),
  op("planche", "Créer une planche de vignettes", "Une image qui résume toute la vidéo.",
     ch("v", [("3x3", "3 × 3"), ("4x4", "4 × 4"), ("5x5", "5 × 5"), ("6x6", "6 × 6")], "4x4"), groupe="sortie"),
  op("qualite", "Régler la qualité", "Plus la qualité est haute, plus le fichier est lourd.",
     ch("v", [(16, "presque parfaite"), (20, "haute"), (23, "normale"), (27, "légère"), (32, "très légère")], 23), groupe="poids"),
  op("taille", "Limiter le poids du fichier", "Calcule le débit pour rester sous la limite.",
     ch("v", [(8, "8 Mo"), (16, "16 Mo"), (24, "24 Mo (e-mail)"), (50, "50 Mo"), (100, "100 Mo"),
              (250, "250 Mo"), (700, "700 Mo (CD)"), (4300, "4,3 Go (DVD, clé FAT32)")], 24), groupe="poids"),
  op("vitesse_enc", "Régler la vitesse d'encodage", "Plus c'est lent, plus le fichier est petit à qualité égale.",
     ch("v", [("ultrafast", "la plus rapide"), ("veryfast", "rapide"), ("medium", "normale"), ("slow", "lente"),
              ("veryslow", "très lente")], "veryfast")),
  op("materiel", "Encoder avec la carte graphique", "Beaucoup plus rapide, un peu moins fin."),
  op("web", "Optimiser pour Internet", "La lecture démarre sans attendre le téléchargement complet (MP4, MOV)."),
 ]),
 ("Assembler, découper", "edit-cut-symbolic", [
  op("assembler", "Regrouper tous les fichiers importés en un seul", "Bout à bout, dans l'ordre de la liste. Les flèches ▲ ▼ changent l'ordre. Tailles et formats peuvent être différents."),
  op("morceaux", "Découper en morceaux de même durée", "",
     ch("v", [(10, "de 10 secondes"), (30, "de 30 secondes"), (60, "de 1 minute"), (120, "de 2 minutes"), (300, "de 5 minutes"), (600, "de 10 minutes"),
              (900, "de 15 minutes"), (1800, "de 30 minutes"), (3600, "de 1 heure")], 300), groupe="decoupe"),
  op("parts", "Découper en parts égales", "", ch("v", [(n, f"en {n} parts") for n in (2, 3, 4, 5, 6, 8, 10)], 2), groupe="decoupe"),
  op("instants", "Découper à des instants précis", "Écris les instants séparés par un espace. Exemple : 1:30 4:00 donne 3 fichiers.",
     txt("v", "", "1:30 4:00"), groupe="decoupe"),
  op("coupe_precise", "Découper à l'image près", "Plus long, car l'image est réencodée. Sans cette case, c'est instantané mais la coupe peut se décaler de quelques secondes."),
 ]),
 ("Image", "image-x-generic-symbolic", [
  op("taille_image", "Redimensionner", "Les proportions sont conservées.",
     ch("v", [(2160, "4K (2160p)"), (1440, "1440p"), (1080, "Full HD (1080p)"), (720, "HD (720p)"),
              (480, "480p"), (360, "360p"), (240, "240p")], 720)),
  op("ratio", "Changer le format d'écran", "",
     ch("v", [("16:9", "16:9 (télé, YouTube)"), ("9:16", "9:16 (téléphone vertical)"), ("1:1", "1:1 (carré)"),
              ("4:3", "4:3 (ancien écran)"), ("4:5", "4:5 (portrait)"), ("21:9", "21:9 (cinéma)")], "16:9"),
     ch("m", [("bandes", "avec bandes noires"), ("flou", "avec fond flou"), ("rogner", "en rognant")], "bandes")),
  op("bandes_auto", "Enlever les bandes noires", "Détection automatique dans la vidéo.", filtres=("cropdetect",)),
  op("rogner", "Rogner les bords", "Nombre de pixels à enlever de chaque côté.",
     nb("h", 0, 4000, 0, 2, "haut"), nb("b", 0, 4000, 0, 2, "bas"), nb("g", 0, 4000, 0, 2, "gauche"), nb("d", 0, 4000, 0, 2, "droite")),
  op("rotation", "Pivoter", "",
     ch("v", [("droite", "90° vers la droite"), ("gauche", "90° vers la gauche"), ("180", "180° (à l'envers)")], "droite")),
  op("miroir_h", "Miroir gauche ↔ droite"),
  op("miroir_v", "Miroir haut ↔ bas"),
  op("ips", "Changer le nombre d'images par seconde", "",
     ch("v", [(10, "10"), (15, "15"), (24, "24 (cinéma)"), (25, "25 (Europe)"), (30, "30"), (50, "50"), (60, "60")], 25)),
  op("fluide", "Fluidifier le mouvement", "Invente des images intermédiaires. Très lent.",
     ch("v", [(50, "50 images/s"), (60, "60 images/s")], 60), filtres=("minterpolate",)),
  op("stabiliser", "Stabiliser une vidéo qui tremble", "Analyse la vidéo puis la corrige (deux passages).",
     ch("v", [(10, "un peu"), (20, "moyennement"), (40, "beaucoup")], 20)),
  op("debruiter", "Réduire le grain de l'image", "Utile pour les vidéos sombres ou anciennes.",
     ch("v", [(2, "léger"), (4, "moyen"), (8, "fort")], 4), filtres=("hqdn3d",)),
  op("nettete", "Augmenter la netteté", "", ch("v", [(0.5, "un peu"), (1.0, "moyennement"), (1.8, "beaucoup")], 0.5), filtres=("unsharp",)),
  op("desentrelacer", "Supprimer l'effet de peigne", "Désentrelace les vieux films de caméscope ou de télé.", filtres=("yadif",)),
  op("couleurs_auto", "Corriger les couleurs automatiquement", "Étire les contrastes d'une image terne.", filtres=("normalize",)),
  op("luminosite", "Luminosité", "", cu("v", -0.5, 0.5, 0.1), filtres=("eq",)),
  op("contraste", "Contraste", "", cu("v", 0.5, 2, 1.2), filtres=("eq",)),
  op("saturation", "Saturation des couleurs", "", cu("v", 0, 3, 1.4), filtres=("eq",)),
  op("gamma", "Éclaircir les ombres (gamma)", "", cu("v", 0.5, 2.5, 1.3), filtres=("eq",)),
  op("temperature", "Température des couleurs", "", ch("v", [("chaud", "plus chaude"), ("froid", "plus froide")], "chaud"), filtres=("colorbalance",)),
  op("hdr", "Convertir une vidéo HDR en couleurs normales", "Corrige les vidéos de téléphone trop pâles.", filtres=("zscale", "tonemap")),
  op("nb", "Noir et blanc"),
  op("sepia", "Sépia (photo ancienne)"),
  op("negatif", "Négatif"),
  op("vignettage", "Assombrir les coins"),
  op("flou", "Flouter toute l'image", "", ch("v", [(3, "un peu"), (8, "moyennement"), (20, "beaucoup")], 8)),
  op("grain", "Ajouter du grain de film", "", ch("v", [(8, "un peu"), (18, "moyennement"), (35, "beaucoup")], 18)),
  op("zone_floue", "Masquer une zone (logo, visage fixe, plaque)", "Position et taille de la zone, en pixels.",
     nb("x", 0, 8000, 20, 2, "x"), nb("y", 0, 8000, 20, 2, "y"), nb("l", 8, 8000, 200, 2, "largeur"), nb("h", 8, 8000, 100, 2, "hauteur")),
  op("fondu", "Fondu au noir au début et à la fin", "", ch("v", SEC, 1)),
 ]),
 ("Son", "audio-x-generic-symbolic", [
  op("muet", "Supprimer le son"),
  op("volume", "Changer le volume", "", ch("v", [(0.25, "25 %"), (0.5, "50 %"), (0.75, "75 %"), (1.5, "150 %"), (2, "200 %"), (3, "300 %"), (4, "400 %")], 1.5)),
  op("normaliser", "Égaliser le niveau sonore", "Même volume du début à la fin, au standard choisi.",
     ch("v", [(-14, "Internet (−14 LUFS)"), (-16, "podcast (−16 LUFS)"), (-23, "télévision (−23 LUFS)")], -16), filtres=("loudnorm",)),
  op("compresser", "Rapprocher sons faibles et sons forts", "Pour entendre les dialogues sans sursauter.", filtres=("acompressor",)),
  op("bruit_son", "Réduire le bruit de fond", "Souffle, ventilateur…", ch("v", [(8, "un peu"), (14, "moyennement"), (24, "beaucoup")], 14), filtres=("afftdn",)),
  op("voix", "Mettre la voix en avant", "Coupe les graves et les aigus inutiles à la parole."),
  op("graves", "Régler les graves", "", ch("v", [(-10, "beaucoup moins"), (-5, "moins"), (5, "plus"), (10, "beaucoup plus")], 5)),
  op("aigus", "Régler les aigus", "", ch("v", [(-10, "beaucoup moins"), (-5, "moins"), (5, "plus"), (10, "beaucoup plus")], 5)),
  op("mono", "Passer en mono", "Corrige aussi un son présent d'un seul côté.", groupe="canaux"),
  op("stereo", "Passer en stéréo", "Utile pour un son 5.1.", groupe="canaux"),
  op("inverser_gd", "Inverser gauche et droite", "", groupe="canaux"),
  op("karaoke", "Atténuer la voix (karaoké)", "Fonctionne si la voix est au centre du mixage.", groupe="canaux"),
  op("decalage", "Décaler le son", "Pour resynchroniser l'image et le son.",
     ch("sens", [("retard", "retarder de"), ("avance", "avancer de")], "retard"), nb("v", 0, 20000, 200, 50, "ms")),
  op("silences", "Supprimer les silences", "Seulement si le résultat est un fichier audio.", filtres=("silenceremove",)),
  op("echo", "Ajouter de l'écho"),
  op("hauteur", "Changer la hauteur du son", "Voix plus grave ou plus aiguë, même durée.",
     ch("v", [(0.7, "très grave"), (0.85, "grave"), (1.2, "aiguë"), (1.5, "très aiguë")], 0.85)),
  op("fondu_son", "Fondu du son au début et à la fin", "", ch("v", SEC, 1)),
  op("musique", "Ajouter une musique de fond", "Elle est répétée ou coupée à la bonne durée.", fic("f", "audio"),
     ch("vol", [(0.1, "très discrète"), (0.2, "discrète"), (0.4, "présente"), (0.8, "forte")], 0.2), groupe="son_ext"),
  op("remplacer_son", "Remplacer le son par un autre fichier", "", fic("f", "audio"), groupe="son_ext"),
  op("debit_audio", "Choisir le débit du son", "", ch("v", [(64, "64 kb/s"), (96, "96 kb/s"), (128, "128 kb/s"), (192, "192 kb/s"), (256, "256 kb/s"), (320, "320 kb/s")], 192)),
  op("frequence", "Choisir la fréquence", "", ch("v", [(16000, "16 kHz (voix)"), (22050, "22,05 kHz"), (44100, "44,1 kHz (CD)"), (48000, "48 kHz (vidéo)")], 48000)),
 ]),
 ("Durée et vitesse", "document-open-recent-symbolic", [
  op("debut", "Couper le début", "La vidéo commence à (heures : minutes : secondes) :", tps()),
  op("fin", "Couper la fin", "La vidéo s'arrête à (heures : minutes : secondes) :", tps(defaut=10)),
  op("coupe_rapide", "Couper sans réencoder", "Instantané et sans perte, mais le début peut tomber quelques secondes plus tôt."),
  op("vitesse", "Accélérer ou ralentir", "Le son suit sans changer de hauteur.",
     ch("v", [(0.25, "4 fois plus lent"), (0.5, "2 fois plus lent"), (0.75, "un peu plus lent"), (1.25, "× 1,25"), (1.5, "× 1,5"),
              (2, "× 2"), (4, "× 4"), (8, "× 8"), (16, "× 16")], 2)),
  op("envers", "Lire à l'envers", "Pour de courts extraits seulement."),
  op("boucle", "Répéter la vidéo", "", ch("v", [(2, "2 fois"), (3, "3 fois"), (5, "5 fois"), (10, "10 fois")], 2)),
 ]),
 ("Texte et logo", "insert-text-symbolic", [
  op("texte", "Écrire un texte sur la vidéo", "", txt("t", "", "Ton texte"), ch("pos", COINS, "bc"),
     ch("taille", [(28, "petit"), (18, "moyen"), (11, "grand"), (7, "très grand")], 18), ch("coul", COULEURS, "white"), filtres=("drawtext",)),
  op("chrono", "Afficher le temps qui passe", "", ch("pos", COINS, "hd"), filtres=("drawtext",)),
  op("logo", "Incruster un logo ou une image", "", fic("f", "image"), ch("pos", COINS, "bd"),
     ch("taille", [(0.08, "petit"), (0.15, "moyen"), (0.25, "grand"), (0.5, "très grand")], 0.15),
     ch("op", [(1, "opaque"), (0.6, "transparent"), (0.3, "très transparent")], 1)),
  op("st_incruster", "Incruster des sous-titres dans l'image", "Toujours visibles, impossibles à désactiver.", fic("f", "sous-titres"), filtres=("subtitles",), groupe="st"),
  op("st_piste", "Ajouter des sous-titres désactivables", "", fic("f", "sous-titres"), groupe="st"),
  op("st_extraire", "Extraire les sous-titres dans un fichier", "Récupère la première piste au format .srt.", groupe="sortie"),
 ]),
 ("Infos et vie privée", "dialog-information-symbolic", [
  op("meta_suppr", "Effacer les informations cachées", "Date, appareil, position GPS… À cocher avant de publier."),
  op("titre", "Donner un titre au fichier", "", txt("v", "", "Titre")),
  op("auteur", "Indiquer un auteur", "", txt("v", "", "Auteur")),
  op("annee", "Indiquer l'année", "", nb("v", 1900, 2100, 2026)),
  op("chapitres_suppr", "Supprimer les chapitres"),
  op("pistes", "Garder toutes les pistes", "Toutes les langues et tous les sous-titres, pas seulement la première piste."),
 ]),
 ("Traitement", "preferences-system-symbolic", [
  op("doux", "Garder l'ordinateur disponible", "ffmpeg passe après tes autres logiciels et n'utilise que la moitié du processeur."),
  op("ouvrir", "Ouvrir le résultat à la fin"),
  op("bip", "Émettre un son à la fin"),
 ]),
]
OPTIONS = {o["id"]: o for _, _, l in CATEGORIES for o in l}


def defauts(id):
    return {c["cle"]: c["defaut"] for c in OPTIONS[id]["champs"]}


RECETTES = [
 ("Alléger pour un e-mail", "Moins de 24 Mo, en 720p", {"format": {}, "taille": {}, "taille_image": {}}),
 ("Lisible partout", "MP4 H.264, prêt pour télé, téléphone et web", {"format": {}, "qualite": {}, "web": {}}),
 ("Diviser le poids par deux", "Même image, codec H.265", {"format": {"v": "mp4_h265"}, "qualite": {"v": 27}}),
 ("Vidéo de cours", "Voix nette, volume égal, 720p", {"format": {}, "taille_image": {}, "bruit_son": {}, "voix": {}, "normaliser": {}, "web": {}}),
 ("Sauver un vieux film", "Caméscope : peigne, grain et couleurs corrigés", {"format": {}, "desentrelacer": {}, "debruiter": {}, "couleurs_auto": {}, "qualite": {"v": 20}}),
 ("Extraire en MP3", "Le son seul, 192 kb/s", {"audio_seul": {}, "debit_audio": {}}),
 ("Vertical pour téléphone", "9:16 avec fond flou", {"format": {}, "ratio": {"v": "9:16", "m": "flou"}, "taille_image": {"v": 1080}}),
 ("GIF animé", "480 px, 12 images/s", {"gif": {}}),
 ("Vidéo qui tremble", "Stabilisée et plus nette", {"format": {}, "stabiliser": {}, "nettete": {}}),
 ("Prête à publier", "Sans GPS ni date, optimisée web", {"format": {}, "meta_suppr": {}, "web": {}}),
]

# Onglet « Convertir » : (format, nom, explication)
CONVERSIONS = [
 ("Vidéo", [("mp4_h264", "MP4", "Lisible partout"), ("mp4_h265", "MP4 léger", "H.265, deux fois moins lourd"), ("mkv_h264", "MKV", "Plusieurs langues, sous-titres"),
            ("webm_vp9", "WebM", "Pour un site web"), ("mov_h264", "MOV", "Mac et iPhone"), ("m4v_h264", "M4V", "Apple TV, iTunes"), ("avi_h264", "AVI", "Anciens logiciels"),
            ("wmv_wmv2", "WMV", "Windows Media"), ("mpg_mpeg2", "MPG", "Vieux lecteurs, DVD"), ("flv_h264", "FLV", "Ancien Flash"), ("ts_h264", "TS", "Télévision"),
            ("3gp_h264", "3GP", "Anciens téléphones"), ("ogv_theora", "OGV", "Format libre")]),
 ("Son seul", [("mp3", "MP3", "Lisible partout"), ("m4a", "M4A", "Apple, bonne qualité"), ("wav", "WAV", "Montage, non compressé"), ("flac", "FLAC", "Sans perte"),
               ("ogg", "OGG", "Format libre"), ("opus", "Opus", "Très léger")]),
 ("Images", [("gif", "GIF animé", "480 px, sans son"), ("images", "Images JPG", "Une toutes les 10 s"), ("planche", "Planche", "Un résumé en 16 vignettes")]),
]


def etat_conversion(cle):
    if cle in ("gif", "images", "planche"): return cle, {}
    return ("format", {"v": cle}) if "_" in cle else ("audio_seul", {"v": cle})


# ==================== moteur ====================
"""Transforme les cases cochées en commandes ffmpeg. Aucun code graphique ici."""
import json, os, re, shutil, subprocess



class Erreur(Exception):
    pass


# ---------------------------------------------------------------- ffmpeg installé
def capacites():
    def lire(a):
        try:
            return subprocess.run(["ffmpeg", "-hide_banner", a], capture_output=True, text=True, errors="replace").stdout
        except OSError:
            return ""
    filtres = {}
    for l in lire("-filters").splitlines():
        m = re.match(r"^\s*[TSC.]{2,3}\s+(\w+)\s+([AVN|]+->[AVN|]+)\s+(.*)$", l)
        if m:
            filtres[m[1]] = (m[2], m[3])
    enc = {}
    for l in lire("-encoders").splitlines():
        m = re.match(r"^\s*([VAS])[A-Z.]{5}\s+(\S+)\s+(.*)$", l)
        if m and m[2] != "=":
            enc[m[2]] = (m[1], m[3])
    return dict(filtres=filtres, encodeurs=enc, hw=None)


def tester_materiel(caps):
    """Essaie réellement d'encoder quelques images : seule preuve que ça marche."""
    src = ["-f", "lavfi", "-i", "testsrc=s=320x240:r=10", "-frames:v", "5"]
    essais = []
    if "h264_nvenc" in caps["encodeurs"]:
        essais.append(("nvenc", [*src, "-pix_fmt", "yuv420p", "-c:v", "h264_nvenc"]))
    if "h264_vaapi" in caps["encodeurs"]:
        for d in range(128, 131):
            dev = f"/dev/dri/renderD{d}"
            if os.path.exists(dev):
                essais.append((dev, ["-vaapi_device", dev, *src, "-vf", "format=nv12,hwupload", "-c:v", "h264_vaapi", "-qp", "24"]))
    for nom, a in essais:
        try:
            if subprocess.run(["ffmpeg", "-v", "error", "-nostdin", *a, "-f", "null", "-"], capture_output=True, timeout=20).returncode == 0:
                return nom
        except (OSError, subprocess.TimeoutExpired):
            pass
    return None


# ---------------------------------------------------------------- lecture du fichier
def _f(x, d=0.0):
    try:
        if isinstance(x, str) and "/" in x:
            a, b = x.split("/")
            return float(a) / float(b)
        return float(x)
    except (ValueError, TypeError, ZeroDivisionError):
        return d


def sonder(chemin):
    r = subprocess.run(["ffprobe", "-v", "error", "-of", "json", "-show_format", "-show_streams", "-show_data_hash", "md5", chemin],
                       capture_output=True, text=True, errors="replace")
    try:
        d = json.loads(r.stdout)
    except ValueError:
        d = {}
    if not d.get("streams"):
        raise Erreur("Ce fichier n'est pas une vidéo, un son ou une image lisible par ffmpeg.")
    fmt = d.get("format", {})
    # deux fichiers de même empreinte peuvent être mis bout à bout sans réencoder
    sig = [tuple(str(x.get(k)) for k in ("codec_type", "codec_name", "width", "height", "pix_fmt", "r_frame_rate", "time_base", "sample_rate", "channels", "extradata_hash", "side_data_list"))
           for x in d["streams"] if x.get("codec_type") in ("video", "audio")]
    s = dict(signature=sig, chemin=chemin, duree=_f(fmt.get("duration")), taille=int(_f(fmt.get("size"))), video=None, vcodec=None, w=0, h=0,
             ips=0, audio=[], subs=[], hdr=False, entrelace=False, image=False)
    for x in d["streams"]:
        t = x.get("codec_type")
        if t == "video" and not x.get("disposition", {}).get("attached_pic") and s["video"] is None:
            w, h = x.get("width", 0), x.get("height", 0)
            rot = next((int(_f(y["rotation"])) for y in x.get("side_data_list", []) if "rotation" in y), 0)
            if abs(rot) % 180 == 90:
                w, h = h, w
            s.update(video=x["index"], vcodec=x.get("codec_name"), w=w, h=h,
                     ips=_f(x.get("avg_frame_rate")) or _f(x.get("r_frame_rate")) or 25,
                     hdr=x.get("color_transfer") in ("smpte2084", "arib-std-b67"),
                     entrelace=x.get("field_order") in ("tt", "bb", "tb", "bt"))
            s["duree"] = s["duree"] or _f(x.get("duration"))
            s["image"] = fmt.get("format_name", "").endswith("_pipe") or fmt.get("format_name") == "image2"
        elif t == "audio":
            s["audio"].append(dict(index=x["index"], codec=x.get("codec_name"), canaux=x.get("channels", 2),
                                   hz=int(_f(x.get("sample_rate"), 48000)), debit=int(_f(x.get("bit_rate")))))
        elif t == "subtitle":
            s["subs"].append(x.get("codec_name"))
    return s


def detecter_bandes(src, debut=0, duree=0):
    """Mesure les bandes noires à plusieurs endroits et garde le cadre le plus large."""
    total = duree or src["duree"]
    cadres = []
    for k in (0.15, 0.4, 0.65, 0.85):
        r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-ss", f"{debut + total * k:.2f}", "-i", src["chemin"], "-map",
                            f"0:{src['video']}", "-frames:v", "40", "-vf", "cropdetect=24:2:0", "-f", "null", "-"],
                           capture_output=True, text=True, errors="replace")
        m = re.findall(r"crop=(\d+):(\d+):(\d+):(\d+)", r.stderr)
        if m:
            cadres.append(tuple(map(int, m[-1])))
    if not cadres:
        return None
    x = min(c[2] for c in cadres); y = min(c[3] for c in cadres)
    x2 = max(c[2] + c[0] for c in cadres); y2 = max(c[3] + c[1] for c in cadres)
    w, h = (x2 - x) // 2 * 2, (y2 - y) // 2 * 2
    if w < 32 or h < 32 or (w >= src["w"] - 2 and h >= src["h"] - 2):
        return None
    return w, h, x, y


# ---------------------------------------------------------------- petits outils
def pair(n):
    return max(2, int(round(n / 2)) * 2)


def libre(chemin):
    """Ne jamais écraser un fichier existant."""
    base, ext = os.path.splitext(chemin)
    n, c = 2, chemin
    while os.path.exists(c):
        c, n = f"{base}_{n}{ext}", n + 1
    return c


def atempo(v):
    r = []
    while v > 2:
        r.append("atempo=2"); v /= 2
    while v < 0.5:
        r.append("atempo=0.5"); v /= 0.5
    if abs(v - 1) > 1e-6:
        r.append(f"atempo={v:g}")
    return r


def place(pos, w, h, W="W", H="H", m=20):
    x = {"g": f"{m}", "d": f"{W}-{w}-{m}", "c": f"({W}-{w})/2"}
    if pos == "c":
        return x["c"], f"({H}-{h})/2"
    return x[pos[1]], (f"{H}-{h}-{m}" if pos[0] == "b" else f"{m}")


CONTENEURS = {".mp4", ".m4v", ".mkv", ".mov", ".webm", ".avi", ".mpg", ".wmv", ".flv", ".ts", ".3gp", ".ogv"}
ENC_V = {"h264": "libx264", "h265": "libx265", "av1": "libsvtav1", "vp9": "libvpx-vp9", "prores": "prores_ks", "mpeg2": "mpeg2video", "wmv2": "wmv2", "theora": "libtheora"}
MUX = {".ts": "mpegts", ".flv": "flv", ".mkv": "matroska", ".webm": "webm", ".avi": "avi", ".mov": "mov"}
# ce que MP4 et MOV acceptent en simple copie
COPIE_V = {"h264", "hevc", "av1", "mpeg4", "mpeg2video", "prores", "mjpeg"}
SANS_ST = (".avi", ".mpg", ".wmv", ".flv", ".ts", ".3gp", ".ogv")
COPIE_A = {"aac", "mp3", "ac3", "eac3", "alac"}
SORTIES = ("audio_seul", "gif", "images", "miniature", "planche", "st_extraire")


class Travail:
    """Résultat : étapes à lancer, fichier produit, remarques pour l'utilisateur."""
    def __init__(self):
        self.etapes, self.sortie, self.notes, self.fichiers = [], "", [], []

    def etape(self, titre, args, duree):
        self.etapes.append((titre, ["ffmpeg", "-hide_banner", "-nostdin", "-y", *args], max(duree, 0.1)))


# ---------------------------------------------------------------- construction
def construire(sources, etat, caps, tmp, dossier=None, apercu=None, bandes=None, expert=None, instant=None):
    """sources : liste de sondes (plusieurs seulement pour « assembler »).
    apercu : None, "image" (une image fixe) ou "extrait" (10 s)."""
    o = {k: {**defauts(k), **(v if isinstance(v, dict) else {})} for k, v in etat.items() if k in OPTIONS}
    ex = expert or {}
    a = lambda k: k in o
    v = lambda k, c="v": o[k][c]
    t = Travail()
    src = dict(sources[0])
    nom = os.path.splitext(os.path.basename(src["chemin"]))[0]
    ext0 = os.path.splitext(src["chemin"])[1].lower()
    dossier = dossier or os.path.dirname(src["chemin"])
    hw = caps.get("hw") if a("materiel") else None

    for k in ("musique", "remplacer_son", "logo", "st_incruster", "st_piste"):
        if a(k) and not os.path.isfile(o[k]["f"]):
            t.notes.append(f"« {OPTIONS[k]['titre']} » : choisis le fichier à utiliser.")
            del o[k]
    for k, c in (("texte", "t"), ("titre", "v"), ("auteur", "v")):
        if a(k) and not o[k][c].strip():
            t.notes.append(f"« {OPTIONS[k]['titre']} » : le texte est vide.")
            del o[k]

    # -- assemblage préalable, en qualité quasi parfaite
    if a("assembler") and len(sources) > 1 and apercu != "image":
        src = _assembler(t, sources, tmp)
        ext0 = os.path.splitext(src["chemin"])[1].lower()
        nom += "_assemblé"
    elif a("assembler") and len(sources) < 2:
        t.notes.append("Assembler : importe au moins deux fichiers.")

    vid, son = src["video"] is not None, bool(src["audio"])
    mode = next((k for k in SORTIES if a(k)), None)
    if apercu == "image":
        mode = None
    if not vid and mode in ("gif", "images", "miniature", "planche"):
        raise Erreur(f"« {OPTIONS[mode]['titre']} » a besoin d'une vidéo : ce fichier ne contient que du son.")
    if mode == "st_extraire":
        if not src["subs"]:
            raise Erreur("Ce fichier ne contient pas de sous-titres à extraire.")
        t.sortie = libre(os.path.join(dossier, nom + ".srt"))
        t.etape("Extraction des sous-titres", ["-i", src["chemin"], "-map", "0:s:0", "-c:s", "srt", t.sortie], src["duree"])
        return t
    if mode == "audio_seul" and not son and not a("remplacer_son") and not a("musique"):
        raise Erreur("Ce fichier ne contient pas de son à extraire.")
    if not vid and mode is None:
        mode = "audio_seul"
        if a("format"):
            t.notes.append("Ce fichier ne contient que du son : le résultat sera un fichier audio.")
        o.pop("format", None)
        e = {".mp3": "mp3", ".m4a": "m4a", ".ogg": "ogg", ".opus": "opus", ".flac": "flac", ".wav": "wav"}.get(ext0, "mp3")
        o["audio_seul"] = {"v": e}

    if mode == "audio_seul" and a("muet"):
        raise Erreur("« Supprimer le son » ne laisserait rien : le résultat est un fichier audio.")

    # -- durée
    total = src["duree"]
    debut = v("debut") if a("debut") else 0
    fin = v("fin") if a("fin") else total
    if total and debut >= total:
        raise Erreur("Le début choisi est après la fin de la vidéo.")
    if total and fin > total:
        fin = total
    if a("fin") and fin <= debut:
        raise Erreur("La fin choisie est avant le début.")
    duree = max(fin - debut, 0)
    vit = v("vitesse") if a("vitesse") else 1
    dref = duree / vit                       # durée réelle, pour le calcul du poids
    if apercu == "extrait" and duree > 10 * vit:
        if a("debut") is False and total > 60 and not a("fondu"):
            debut += total * 0.2
        duree = 10 * vit
    dsortie = duree / vit
    coupe = debut > 0 or (duree and duree < total - 0.05)
    ent = (["-ss", f"{debut:g}"] if debut else []) + (["-t", f"{duree:.3f}".rstrip("0").rstrip(".")] if coupe else [])

    inst = instant if instant is not None else v("miniature") if a("miniature") else debut + duree * 0.3
    if total and inst >= total: inst = total * 0.9
    decal = inst if apercu == "image" else debut

    # -- filtres vidéo
    vf, W, H, fic_extra, fc = [], src["w"], src["h"], [], ""
    stab = None
    if vid and mode != "audio_seul":
        if a("desentrelacer"):
            vf.append("yadif")
        elif src["entrelace"] and not apercu:
            t.notes.append("Cette vidéo est entrelacée : coche « Supprimer l'effet de peigne ».")
        if a("bandes_auto"):
            if bandes:
                W, H = bandes[0], bandes[1]
                vf.append("crop=%d:%d:%d:%d" % bandes)
            elif bandes is None and apercu != "image":
                t.notes.append("Aucune bande noire détectée.")
        if a("rogner"):
            r = o["rogner"]
            w2, h2 = (W - int(r["g"] + r["d"])) // 2 * 2, (H - int(r["h"] + r["b"])) // 2 * 2
            if w2 < 16 or h2 < 16:
                raise Erreur("Le rognage enlève toute l'image : diminue les valeurs.")
            if (w2, h2) != (W, H):
                vf.append(f"crop={w2}:{h2}:{int(r['g'])}:{int(r['h'])}")
                W, H = w2, h2
        if a("zone_floue"):
            z = o["zone_floue"]
            x, y = min(int(z["x"]), W - 16), min(int(z["y"]), H - 16)
            l, h = min(int(z["l"]), W - x), min(int(z["h"]), H - y)
            vf.append(f"split[zf1][zf2];[zf2]crop={l}:{h}:{x}:{y},scale={max(2, l // 24)}:{max(2, h // 24)},"
                      f"scale={l}:{h}:flags=neighbor[zf3];[zf1][zf3]overlay={x}:{y}")
        if a("rotation"):
            r = v("rotation")
            vf.append({"droite": "transpose=1", "gauche": "transpose=2", "180": "hflip,vflip"}[r])
            if r != "180":
                W, H = H, W
        if a("miroir_h"): vf.append("hflip")
        if a("miroir_v"): vf.append("vflip")
        if a("hdr"):
            if src["hdr"]:
                vf.append("zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p")
            else:
                t.notes.append("Cette vidéo n'est pas en HDR : la conversion est ignorée.")
        elif src["hdr"]:
            t.notes.append("Vidéo HDR : coche « Convertir une vidéo HDR » pour éviter des couleurs pâles.")
        if a("debruiter"): vf.append(f"hqdn3d={v('debruiter')}")
        if a("stabiliser") and apercu != "image" and mode in (None, "gif"):
            if "vidstabdetect" in caps["filtres"]:
                trf = os.path.join(tmp, "mouvements.trf")
                stab = ",".join(vf + [f"vidstabdetect=shakiness=6:accuracy=12:result={trf}"])
                vf.append(f"vidstabtransform=input={trf}:smoothing={v('stabiliser')}:zoom=1,unsharp=5:5:0.4")
            else:
                vf.append("deshake")
        if a("taille_image") and not a("ratio") and mode != "gif":
            h2 = v("taille_image")
            if H >= W:                                   # vidéo verticale : on compte sur la largeur
                w2, h2 = h2, pair(H * h2 / W)
            else:
                w2 = pair(W * h2 / H)
            if h2 > H:
                t.notes.append("L'image est agrandie : le poids augmente, pas la finesse.")
            vf.append(f"scale={w2}:{h2}:flags=lanczos")
            W, H = w2, h2
        if a("ratio"):
            x, y = map(int, v("ratio").split(":"))
            petit = v("taille_image") if a("taille_image") else None
            m = v("ratio", "m")
            if petit:
                w2, h2 = (pair(petit * x / y), petit) if x >= y else (petit, pair(petit * y / x))
            elif m == "rogner":
                w2, h2 = (pair(H * x / y), H) if W * y > H * x else (W, pair(W * y / x))
            else:
                w2, h2 = (W, pair(W * y / x)) if W * y > H * x else (pair(H * x / y), H)
                if max(w2, h2) > 1920 > 0 and max(w2, h2) > max(W, H):   # évite une image géante
                    k = max(W, H, 1920) / max(w2, h2)
                    w2, h2 = w2 * k, h2 * k
            w2, h2 = pair(w2), pair(h2)
            if m == "bandes":
                vf.append(f"scale={w2}:{h2}:force_original_aspect_ratio=decrease,pad={w2}:{h2}:(ow-iw)/2:(oh-ih)/2,setsar=1")
            elif m == "rogner":
                vf.append(f"scale={w2}:{h2}:force_original_aspect_ratio=increase,crop={w2}:{h2},setsar=1")
            else:
                vf.append(f"split[bf1][bf2];[bf1]scale={w2 // 8 * 2}:{h2 // 8 * 2}:force_original_aspect_ratio=increase,"
                          f"crop={w2 // 8 * 2}:{h2 // 8 * 2},boxblur=12:2,scale={w2}:{h2},setsar=1[bf3];[bf2]scale={w2}:{h2}:"
                          f"force_original_aspect_ratio=decrease,setsar=1[bf4];[bf3][bf4]overlay=(W-w)/2:(H-h)/2")
            W, H = w2, h2
        if a("couleurs_auto"): vf.append("normalize=smoothing=50" if apercu != "image" else "normalize")
        eq = [f"{n}={v(k):.3g}" for k, n in (("luminosite", "brightness"), ("contraste", "contrast"), ("saturation", "saturation"), ("gamma", "gamma")) if a(k)]
        if eq: vf.append("eq=" + ":".join(eq))
        if a("temperature"):
            s = 0.12 if v("temperature") == "chaud" else -0.12
            vf.append(f"colorbalance=rm={s}:bm={-s}:rh={s / 2}:bh={-s / 2}")
        if a("nettete"): vf.append(f"unsharp=5:5:{v('nettete')}")
        if a("nb"): vf.append("hue=s=0")
        if a("sepia"): vf.append("colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131")
        if a("negatif"): vf.append("negate")
        if a("flou"): vf.append(f"boxblur={min(v('flou'), max(1, min(W, H) // 5))}:2")
        if a("vignettage"): vf.append("vignette")
        if a("grain"): vf.append(f"noise=alls={v('grain')}:allf=t")
        if apercu != "image" and mode not in ("miniature", "planche", "images"):
            if a("fluide"): vf.append(f"minterpolate=fps={v('fluide')}:mi_mode=mci")
            elif a("ips") and mode != "gif": vf.append(f"fps={v('ips')}")
        for n, p in ex.get("filtres", {}).items():
            if caps["filtres"].get(n, ("",))[0] == "V->V":
                vf.append(f"{n}={p}" if p else n)
        # Logo : entrée supplémentaire
        if a("logo"):
            l = o["logo"]
            fic_extra.append(["-i", l["f"]])
            x, y = place(l["pos"], "w", "h")
            alpha = f",colorchannelmixer=aa={l['op']}" if l["op"] != 1 else ""
            fc = (f"[{{L}}:v:0]scale={pair(W * l['taille'])}:-2,format=rgba{alpha}[logo];[{{V}}]{{AVANT}}[fond];"
                  f"[fond][logo]overlay={x}:{y}:eof_action=repeat")
        apres = []
        if a("texte"):
            p = os.path.join(tmp, "texte.txt")
            t.fichiers.append((p, "texte", o["texte"]["t"]))
            taille = max(8, H // o["texte"]["taille"])
            x, y = place(o["texte"]["pos"], "tw", "th", "w", "h", max(8, H // 30))
            bord = "white" if o["texte"]["coul"] == "black" else "black"
            apres.append(f"drawtext=font=Sans:textfile={p}:expansion=none:fontsize={taille}:fontcolor={o['texte']['coul']}:"
                         f"borderw={max(1, taille // 14)}:bordercolor={bord}@0.8:x={x}:y={y}")
        if a("chrono"):
            x, y = place(o["chrono"]["pos"], "tw", "th", "w", "h", max(8, H // 30))
            apres.append(f"drawtext=font=Mono:text='%{{pts\\:hms}}':fontsize={max(8, H // 22)}:fontcolor=white:box=1:boxcolor=black@0.5:boxborderw=6:x={x}:y={y}")
        if a("st_incruster"):
            p = os.path.join(tmp, "sous-titres" + os.path.splitext(o["st_incruster"]["f"])[1].lower())
            t.fichiers.append((p, "copie", o["st_incruster"]["f"]))
            if decal:
                apres.append(f"setpts=PTS+{decal:g}/TB,subtitles={p},setpts=PTS-{decal:g}/TB")
            else:
                apres.append(f"subtitles={p}")
        if apercu != "image" and mode not in ("miniature", "planche", "images"):
            if a("envers"):
                poids = W * H * 1.5 * (v("ips") if a("ips") else src["ips"]) * duree
                if poids > 2.5e9:
                    raise Erreur("Lire à l'envers demande de garder toute la vidéo en mémoire : coupe un extrait d'environ "
                                 f"{max(1, int(duree * 2.5e9 / poids))} s au maximum, ou réduis la taille de l'image.")
                apres.append("reverse")
            if vit != 1:
                apres.append(f"setpts=PTS/{vit:g}")
                if vit > 1 and not a("ips"):
                    apres.append(f"fps={round(src['ips'], 3):g}")
            if a("fondu"):
                f = min(v("fondu"), dsortie / 2)
                apres.append(f"fade=t=in:d={f:g}" + (f",fade=t=out:st={max(0, dsortie - f):.3f}:d={f:g}" if dsortie else ""))
        if fc:
            fc = fc.replace("{AVANT}", ",".join(vf) or "null") + ("," + ",".join(apres) if apres else "")
        else:
            vf += apres

    entree = [*ent, "-i", src["chemin"]]

    # -- aperçu : une image fixe
    if apercu == "image":
        if not vid:
            raise Erreur("Pas d'image à montrer.")
        g = ([] if src["image"] else ["-ss", f"{max(0, inst):.2f}"]) + ["-i", src["chemin"]]
        t.sortie = os.path.join(tmp, "apercu.png")
        fin_c = "scale='min(640,iw)':-2"
        if fc:
            args = [*g, *fic_extra[0], "-filter_complex", _lier(fc, src, 1) + f",{fin_c}[v]", "-map", "[v]"]
        else:
            args = [*g, "-map", f"0:{src['video']}", "-vf", ",".join(vf + [fin_c])]
        t.etape("Aperçu", [*args, "-frames:v", "1", "-update", "1", t.sortie], 0)
        return t

    # -- filtres audio
    af, sonsortie = [], (son or a("musique") or a("remplacer_son")) and not a("muet") and mode in (None, "audio_seul")
    if sonsortie:
        if a("mono"): af.append("pan=mono|c0=0.5*c0+0.5*c1" if src["audio"] and src["audio"][0]["canaux"] == 2 else "aformat=channel_layouts=mono")
        elif a("stereo"): af.append("aformat=channel_layouts=stereo")
        elif a("inverser_gd"): af.append("aformat=channel_layouts=stereo,pan=stereo|c0=c1|c1=c0")
        elif a("karaoke"): af.append("aformat=channel_layouts=stereo,pan=stereo|c0=c0-c1|c1=c1-c0")
        if a("decalage"):
            ms = int(v("decalage"))
            af.append(f"adelay={ms}:all=1" if v("decalage", "sens") == "retard" else f"atrim=start={ms / 1000:g},asetpts=PTS-STARTPTS")
        if a("bruit_son"): af.append(f"afftdn=nr={v('bruit_son')}:nf=-35")
        if a("voix"): af.append("highpass=f=90,lowpass=f=9000,equalizer=f=3000:t=q:w=1:g=3")
        if a("graves"): af.append(f"bass=g={v('graves')}")
        if a("aigus"): af.append(f"treble=g={v('aigus')}")
        if a("compresser"): af.append("acompressor=threshold=0.08:ratio=4:attack=10:release=250:makeup=2")
        if a("silences"):
            if mode == "audio_seul":
                af.append("silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.7:stop_threshold=-45dB")
            else:
                t.notes.append("Les silences ne sont supprimés que pour un fichier audio, sinon l'image et le son se décaleraient.")
        if a("hauteur"):
            hz = src["audio"][0]["hz"] if son else 48000
            af += [f"aresample={hz},asetrate={int(hz * v('hauteur'))},aresample={hz}", *atempo(1 / v("hauteur"))]
        if a("volume"): af.append(f"volume={v('volume')}")
        if a("echo"): af.append("aecho=0.8:0.7:400|700:0.35|0.2")
        for n, p in ex.get("filtres", {}).items():
            if caps["filtres"].get(n, ("",))[0] == "A->A":
                af.append(f"{n}={p}" if p else n)
        if a("envers"): af.append("areverse")
        af += atempo(vit)
        if a("normaliser"): af.append(f"loudnorm=I={v('normaliser')}:TP=-1.5:LRA=11,aresample=48000")
        if a("fondu_son") and dsortie:
            f = min(v("fondu_son"), dsortie / 2)
            af.append(f"afade=t=in:d={f:g}")
            if a("silences") and mode == "audio_seul":
                t.notes.append("Pas de fondu final : la durée après suppression des silences n'est pas connue d'avance.")
            else:
                af.append(f"afade=t=out:st={max(0, dsortie - f):.3f}:d={f:g}")

    # -- images et GIF
    if mode in ("gif", "images", "miniature", "planche"):
        base = ",".join(vf) + "," if vf else ""
        suite = ["-map", f"0:{src['video']}"]
        def sortir(chaine, *reste):
            if fc:
                return [*entree, *fic_extra[0], "-filter_complex", _lier(fc, src, 1) + "," + chaine + "[v]", "-map", "[v]", *reste]
            return [*entree, *suite, "-vf", base + chaine, *reste]
        if mode == "gif":
            g = o["gif"]
            if dsortie > 30:
                t.notes.append("GIF de plus de 30 s : il sera très lourd. Coupe un court extrait.")
            t.sortie = libre(os.path.join(dossier, nom + ".gif"))
            if stab: _passe_stab(t, entree, src, stab, duree)
            t.etape("Création du GIF", sortir(f"fps={g['ips']},scale={min(g['l'], W)}:-2:flags=lanczos,split[g1][g2];[g1]palettegen=stats_mode=diff[g3];[g2][g3]paletteuse=dither=bayer:bayer_scale=4",
                                              "-an", "-loop", "0", t.sortie), dsortie)
        elif mode == "miniature":
            e = v("miniature", "ext")
            inst = v("miniature")
            if total and inst >= total:
                raise Erreur("L'instant choisi est après la fin de la vidéo.")
            entree[:] = (["-ss", f"{inst:g}"] if inst else []) + ["-i", src["chemin"]]
            t.sortie = libre(os.path.join(dossier, f"{nom}_image.{e}"))
            t.etape("Capture de l'image", sortir("null", "-frames:v", "1", "-update", "1", "-q:v", "2", t.sortie), 0)
        elif mode == "images":
            e = v("images", "ext")
            t.sortie = libre(os.path.join(dossier, nom + "_images"))
            t.fichiers.append((t.sortie, "dossier", None))
            f = "null" if v("images") == "tout" else f"fps={v('images')}:round=up:start_time=0:eof_action=pass"
            t.etape("Extraction des images", sortir(f, "-an", "-q:v", "2", os.path.join(t.sortie.replace("%", "%%"), f"image_%05d.{e}")), duree)
        else:
            n = int(v("planche")[0])
            t.sortie = libre(os.path.join(dossier, nom + "_planche.jpg"))
            t.etape("Création de la planche", sortir(f"fps={n * n / max(duree, 0.1):.6f},scale=320:-2,tile={n}x{n}:padding=6:margin=6",
                                                     "-frames:v", "1", "-update", "1", "-q:v", "2", t.sortie), duree)
        return t

    # -- conteneur et codecs
    exv, exa = ex.get("venc"), ex.get("aenc")
    copie = False
    if mode == "audio_seul":
        e = v("audio_seul"); ext = "." + e; vcod = None
        acod = {"mp3": "libmp3lame", "m4a": "aac", "ogg": "libvorbis", "opus": "libopus", "flac": "flac", "wav": "pcm_s16le"}[e]
    else:
        if a("format"):
            c, vcod = v("format").split("_"); ext = "." + c
            copie = vcod == "copie"
            if copie: vcod = "h264"
        else:
            ext = ext0 if ext0 in CONTENEURS else ".mp4"
            vcod = "vp9" if ext == ".webm" else "mpeg2" if ext == ".mpg" else "wmv2" if ext == ".wmv" else "theora" if ext == ".ogv" else "h264"
            copie = ext == ext0 or not src["vcodec"]
        acod = {".webm": "libopus", ".avi": "libmp3lame", ".mpg": "mp2", ".wmv": "wmav2", ".ogv": "libvorbis"}.get(ext, "aac")
        if ext == ".mov" and vcod == "prores": acod = "pcm_s16le"

    mp4 = ext in (".mp4", ".mov", ".m4v") and ext != ext0
    codec_ko = copie and mp4 and src["vcodec"] not in COPIE_V
    son_ko = copie and mp4 and son and src["audio"][0]["codec"] not in COPIE_A
    if codec_ko: t.notes.append(f"Le codec {src['vcodec'].upper() if src['vcodec'] else ''} n'entre pas dans ce format : l'image sera réencodée.")
    decoupe = next((k for k in ("morceaux", "parts", "instants") if a(k)), None)
    precis = decoupe and a("coupe_precise")

    reenc_v = mode != "audio_seul" and bool(vf or fc or exv or a("qualite") or a("taille") or (hw and a("format")) or
                                             not copie or codec_ko or precis or (coupe and not a("coupe_rapide")) or src["image"])
    if mode != "audio_seul" and copie and not reenc_v and not (a("assembler") and len(sources) > 1):
        t.notes.append("Image recopiée sans perte : ce sera très rapide.")
    if a("coupe_rapide") and reenc_v:
        t.notes.append("« Couper sans réencoder » est sans effet ici : d'autres cases obligent à réencoder.")
    if a("format") and v("format").endswith("copie") and reenc_v:
        t.notes.append("D'autres cases modifient l'image : elle sera réencodée en H.264.")
    if ext == ".mkv" and ext0 == ".mkv" and not a("format") and a("assembler"):
        ext = ".mp4"
    reenc_a = sonsortie and bool(af or a("debit_audio") or a("frequence") or a("musique") or a("remplacer_son") or exa or
                                 not copie or son_ko or mode == "audio_seul" or a("taille") or (coupe and reenc_v))
    if a("assembler") and len(sources) > 1 and sonsortie: reenc_a = True

    # -- étiquettes, entrées et graphe
    entrees, nent = [*entree], 1
    graphe, amap = [], None
    if a("logo") and vid and mode != "audio_seul":
        entrees += fic_extra[0]
        graphe.append(_lier(fc, src, nent) + ("" if hw is None or hw == "nvenc" else ",format=nv12,hwupload") + "[v]")
        nent += 1
    elif hw and hw != "nvenc" and reenc_v and vcod in ("h264", "h265"):
        vf.append("format=nv12,hwupload")
    if sonsortie and (a("musique") or a("remplacer_son")):
        f = o["musique" if a("musique") else "remplacer_son"]["f"]
        entrees += (["-stream_loop", "-1"] if a("musique") and duree else []) + ["-i", f]
        # borner la durée d'abord : une musique répétée sans fin remplirait la mémoire
        chaine = ",".join(([f"atrim=duration={duree:.3f}"] if duree and not (a("musique") and son) else []) + af)
        if a("musique") and son:
            graphe.append(f"[{nent}:a:0]volume={v('musique', 'vol')},aresample=48000[mus];[0:{src['audio'][0]['index']}]{chaine or 'anull'},aresample=48000[voix];"
                          f"[voix][mus]amix=inputs=2:duration=first:dropout_transition=0,volume=2[a]")
        else:
            graphe.append(f"[{nent}:a:0]{chaine or 'anull'}[a]" if not a("musique") else f"[{nent}:a:0]volume={v('musique', 'vol')},{chaine or 'anull'}[a]")
        amap = "[a]"; nent += 1
        af = []
    st = None
    if a("st_piste") and mode != "audio_seul":
        # décalage si on coupe le début, pour rester synchrone
        p = os.path.join(tmp, "piste" + os.path.splitext(o["st_piste"]["f"])[1].lower())
        t.fichiers.append((p, "copie", o["st_piste"]["f"]))
        entrees += (["-ss", f"{debut:g}"] if debut else []) + ["-i", p]
        st = nent; nent += 1

    s = []
    if mode != "audio_seul":
        s += ["-map", "[v]"] if a("logo") else ["-map", f"0:{src['video']}"]
    toutes = a("pistes") and not amap
    if sonsortie:
        s += ["-map", amap or ("0:a" if toutes else f"0:{src['audio'][0]['index']}")]
        if not toutes and len(src["audio"]) > 1:
            t.notes.append(f"Ce fichier a {len(src['audio'])} pistes audio : coche « Garder toutes les pistes » pour ne pas garder que la première.")
    else:
        s += ["-an"]
    if mode != "audio_seul":
        texte = {".mp4": "mov_text", ".m4v": "mov_text", ".mov": "mov_text", ".webm": "webvtt"}.get(ext)
        if st is not None and ext in SANS_ST:
            t.notes.append("Ce format n'accepte pas les sous-titres désactivables : choisis MP4 ou MKV.")
        elif st is not None:
            s += ["-map", f"{st}:0", "-c:s", texte or "srt", "-metadata:s:s:0", "language=fra"]
        elif a("pistes") and src["subs"] and ext not in SANS_ST:
            image = any(x in ("hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle") for x in src["subs"])
            if ext == ".mkv":
                s += ["-map", "0:s", "-c:s", "srt" if set(src["subs"]) == {"mov_text"} else "copy"]
            elif image:
                t.notes.append("Ces sous-titres sont des images : seul le format MKV peut les garder.")
            else:
                s += ["-map", "0:s", "-c:s", texte]

    if graphe: s = ["-filter_complex", ";".join(graphe), *s]
    if vf and not a("logo") and mode != "audio_seul": s += ["-vf", ",".join(vf)]
    if af: s += ["-af", ",".join(af)]

    # -- instants de découpe, comptés dans la vidéo finale
    coupes = []
    if decoupe and not apercu:
        lg = dsortie * (v("boucle") if a("boucle") else 1)
        if not lg: raise Erreur("Durée inconnue : impossible de découper.")
        if decoupe == "parts": c = [lg * i / v("parts") for i in range(1, v("parts"))]
        elif decoupe == "morceaux": c = [v("morceaux") * i for i in range(1, int(lg / v("morceaux")) + 1)]
        else: c = lire_instants(v("instants"))
        dehors = [x for x in c if x >= lg - 0.05]
        if decoupe == "instants" and dehors: raise Erreur(f"Un instant de découpe dépasse la durée ({lg:.0f} s).")
        coupes = [f"{x:.3f}" for x in c if x < lg - 0.05]
        if not coupes: raise Erreur("La vidéo est plus courte qu'un morceau : il n'y a rien à découper." if decoupe != "instants" else "Écris au moins un instant de découpe, par exemple 1:30.")
        t.notes.append(f"Découpe en {len(coupes) + 1} fichiers, rangés dans un nouveau dossier.")

    # -- encodage vidéo
    deux_passes = False
    codec_args = []
    adebit = v("debit_audio") if a("debit_audio") else None
    if mode != "audio_seul":
        if not reenc_v:
            codec_args = ["-c:v", "copy"]
        elif exv:
            codec_args = ["-c:v", exv]
        else:
            crf = v("qualite") if a("qualite") else 21
            pre = v("vitesse_enc") if a("vitesse_enc") else ("veryfast" if apercu else "medium")
            hwok = hw and vcod in ("h264", "h265")
            if hw and not hwok: t.notes.append("La carte graphique ne sert que pour H.264 et H.265.")
            enc = ENC_V[vcod]
            if hwok:
                fam = "h264" if vcod == "h264" else "hevc"
                enc = f"{fam}_nvenc" if hw == "nvenc" else f"{fam}_vaapi"
            if enc not in caps["encodeurs"]:
                raise Erreur(f"Le ffmpeg installé ne sait pas encoder dans ce format ({enc}).")
            codec_args = ["-c:v", enc]
            debit = None
            if a("taille"):
                if not dref: raise Erreur("Durée inconnue : impossible de calculer le poids.")
                rep = v("boucle") if a("boucle") else 1
                tot = v("taille") * 8000 * 0.95 / (dref * rep)        # kb/s
                if adebit is None: adebit = 128 if tot > 900 else 96 if tot > 400 else 64
                debit = int(tot - (adebit if sonsortie else 0))
                src_kb = src["taille"] * 8 / 1000 / total if total and src["taille"] else 0
                if src_kb and debit > src_kb * 1.1:                   # inutile de gonfler un fichier déjà léger
                    debit = max(100, int(src_kb * 1.1)); t.notes.append("Le fichier est déjà sous cette limite : son poids ne sera pas gonflé.")
                if debit < 40:
                    raise Erreur("Limite trop basse pour cette durée : choisis un poids plus grand ou coupe la vidéo.")
                if debit < W * H * src["ips"] * 0.00003:
                    t.notes.append("Poids très bas pour cette durée : réduis aussi la taille de l'image.")
                codec_args += ["-b:v", f"{debit}k"]
                if enc in ("libx264", "libx265"): codec_args += ["-maxrate", f"{debit * 2}k", "-bufsize", f"{debit * 4}k"]
                deux_passes = enc in ("libx264", "libx265", "libvpx-vp9") and not apercu
            elif enc in ("libx264", "libx265"): codec_args += ["-crf", str(crf + (2 if vcod == "h265" else 0))]
            elif enc == "libsvtav1": codec_args += ["-crf", str(crf + 12)]
            elif enc == "libvpx-vp9": codec_args += ["-crf", str(crf + 10), "-b:v", "0"]
            elif enc.endswith("nvenc"): codec_args += ["-rc", "vbr", "-cq", str(crf + 2), "-b:v", "0"]
            elif enc.endswith("vaapi"): codec_args += ["-qp", str(crf + 2)]
            elif enc == "libtheora": codec_args += ["-q:v", str({16: 10, 20: 9, 23: 8, 27: 6, 32: 4}.get(crf, 8))]
            elif enc in ("mpeg2video", "wmv2"): codec_args += ["-q:v", str({16: 2, 20: 3, 23: 4, 27: 7, 32: 12}.get(crf, 3))]
            elif enc == "prores_ks": codec_args += ["-profile:v", "3"]
            if enc in ("libx264", "libx265"): codec_args += ["-preset", pre]
            elif enc == "libsvtav1": codec_args += ["-preset", {"ultrafast": "12", "veryfast": "10", "medium": "8", "slow": "5", "veryslow": "3"}[pre]]
            elif enc == "libvpx-vp9": codec_args += ["-row-mt", "1", "-cpu-used", {"ultrafast": "6", "veryfast": "5", "medium": "3", "slow": "2", "veryslow": "1"}[pre]]
            if not enc.endswith("vaapi"): codec_args += ["-pix_fmt", "yuv422p10le" if vcod == "prores" else "yuv420p"]
        if vcod == "h265" and reenc_v and ext in (".mp4", ".mov"): codec_args += ["-tag:v", "hvc1"]
        if coupes and reenc_v: codec_args += ["-force_key_frames", ",".join(coupes)]

    # -- encodage audio
    ac = []
    if sonsortie:
        if not reenc_a: ac = ["-c:a", "copy"]
        else:
            enc = exa or acod
            ac = ["-c:a", enc]
            if enc not in ("flac", "pcm_s16le"): ac += ["-b:a", f"{adebit or 192}k"]
            if a("frequence"):
                f = v("frequence")
                if enc == "libopus" and f in (22050, 44100): f = 48000; t.notes.append("Opus n'accepte pas 44,1 kHz : 48 kHz sera utilisé.")
                if ext == ".mpg" and f < 44100: f = 48000; t.notes.append("Le format MPG demande au moins 44,1 kHz : 48 kHz sera utilisé.")
                ac += ["-ar", str(f)]
    fin_args = []
    if amap and dsortie: fin_args += ["-t", f"{dsortie:.3f}"]
    if a("meta_suppr"): fin_args += ["-map_metadata", "-1", "-map_metadata:s", "-1", "-fflags", "+bitexact"]
    if a("meta_suppr") or a("chapitres_suppr"): fin_args += ["-map_chapters", "-1"]
    for k, n in (("titre", "title"), ("auteur", "artist"), ("annee", "date")):
        if a(k): fin_args += ["-metadata", f"{n}={int(v(k)) if k == 'annee' else v(k)}"]
    if a("web") and ext in (".mp4", ".mov", ".m4v", ".m4a"): fin_args += ["-movflags", "+faststart"]
    if a("doux"): fin_args += ["-threads", str(max(1, (os.cpu_count() or 2) // 2))]
    fin_args += ex.get("libre", [])

    if hw and hw != "nvenc" and reenc_v: entrees = ["-vaapi_device", hw, *entrees]
    if src["image"] and mode != "audio_seul":
        raise Erreur("C'est une image fixe : coche « Capturer une seule image » pour la convertir ou la retoucher.")

    # -- étapes
    if stab and reenc_v: _passe_stab(t, entree, src, stab, duree)
    suf = "" if mode == "audio_seul" and ext != ext0 else "_modifié"
    final = os.path.join(dossier, nom + suf + ext) if not apercu else os.path.join(tmp, "extrait" + ext)
    boucle = a("boucle") and not apercu
    morceaux = bool(coupes)
    cible = os.path.join(tmp, "avant-boucle" + ext) if boucle else None
    if deux_passes:
        journal = os.path.join(tmp, "passe")
        x265 = "libx265" in codec_args
        p = lambda n: (["-x265-params", f"pass={n}:stats={journal}.log"] if x265 else ["-pass", str(n), "-passlogfile", journal])
        smin = [x for x in s]
        t.etape("Analyse pour le poids demandé", [*entrees, *_sans_son(smin), *codec_args, *p(1), "-an", "-sn", "-f", MUX.get("" if morceaux else ext, "mp4"), "/dev/null"], dsortie)
        codec_args = codec_args + p(2)
    def ecrire():
        if morceaux:
            t.sortie = libre(os.path.join(dossier, f"{nom}_morceaux"))
            t.fichiers.append((t.sortie, "dossier", None))
            return ["-f", "segment", "-segment_times", ",".join(coupes), "-reset_timestamps", "1",
                    os.path.join(t.sortie.replace("%", "%%"), f"{nom}_partie_".replace("%", "%%") + "%03d" + ext)]
        t.sortie = final if apercu else libre(final)
        return [t.sortie]
    if morceaux and fin_args.count("+faststart"):
        i = fin_args.index("-movflags"); del fin_args[i:i + 2]
    t.etape("Extraction du son" if mode == "audio_seul" else "Encodage" if reenc_v else "Copie",
            [*entrees, *s, *codec_args, *ac, *fin_args, *([cible] if boucle else ecrire())], dsortie)
    if boucle:
        n = v("boucle")
        mvt = ["-movflags", "+faststart"] if a("web") and ext in (".mp4", ".mov") and not morceaux else []
        t.etape(f"Répétition ({n} fois)", ["-stream_loop", str(n - 1), "-i", cible, "-map", "0", "-c", "copy", *mvt, *ecrire()], dsortie * n)
    return t


def _lier(fc, src, i):
    return fc.replace("{L}", str(i)).replace("{V}", f"0:{src['video']}")


def _sans_son(s):
    """Retire son et sous-titres de la première passe (l'image seule compte)."""
    r, i = [], 0
    while i < len(s):
        if s[i] == "-an": i += 1; continue
        if s[i] in ("-af", "-c:s", "-metadata:s:s:0"): i += 2; continue
        if s[i] == "-filter_complex":
            # la sortie [a] doit être branchée quelque part : on la jette
            g = ";".join(x for x in _parties(s[i + 1]) if not _est_son(x))
            if g: r += ["-filter_complex", g]
            i += 2; continue
        if s[i] == "-map" and i > 0 and _premiere_map(s, i) is False: i += 2; continue
        r.append(s[i]); i += 1
    return r


def _premiere_map(s, i):
    return "-map" not in s[:i]


def _parties(g):
    return g.split(";")


def _est_son(x):
    return x.endswith(("[a]", "[mus]", "[voix]"))


def _passe_stab(t, entree, src, stab, duree):
    t.etape("Analyse des tremblements", [*entree, "-map", f"0:{src['video']}", "-vf", stab, "-an", "-f", "null", "-"], duree)


def lire_instants(texte):
    r = []
    for m in re.split(r"[\s;]+", texte.strip()):
        if not m: continue
        p = m.replace(",", ".").strip(".").split(":")
        try:
            x = 0.0
            for q in p: x = x * 60 + float(q)
        except ValueError:
            raise Erreur(f"Instant « {m} » non compris. Écris par exemple 1:30 ou 1:05:00.")
        if len(p) > 3: raise Erreur(f"Instant « {m} » non compris.")
        if x > 0: r.append(x)
    return sorted(set(r))


def propositions(s):
    """Conversions conseillées pour ce fichier : (format, titre, raison)."""
    ext = os.path.splitext(s["chemin"])[1].lower()
    if s["image"]: return []
    if s["video"] is None:
        c = s["audio"][0]["codec"] if s["audio"] else ""
        if c.startswith("pcm") or c == "flac": return [("mp3", "MP3", "Bien plus léger, lisible partout"), ("flac", "FLAC", "Plus léger, sans aucune perte")][:1 if c == "flac" else 2]
        return [("mp3", "MP3", "Lisible partout")] if c != "mp3" else [("wav", "WAV", "Pour un logiciel de montage")]
    r, son = [], s["audio"][0]["codec"] if s["audio"] else "aac"
    simple = s["vcodec"] == "h264" and son in COPIE_A
    if ext not in (".mp4", ".m4v"):
        if s["vcodec"] in COPIE_V and s["vcodec"] in ("h264", "hevc"): r.append(("mp4_copie", "MP4 instantané", "Même image, aucune perte, quelques secondes"))
        if not simple: r.append(("mp4_h264", "MP4", "Le format actuel n'est pas lu partout"))
    elif s["vcodec"] != "h264": r.append(("mp4_h264", "MP4 compatible", f"{(s['vcodec'] or '').upper()} n'est pas lu par tous les appareils"))
    pix = s["w"] * s["h"] * (s["ips"] or 25)
    if s["vcodec"] not in ("hevc", "av1", "vp9") and s["duree"] and s["taille"] * 8 / s["duree"] > pix * 0.06:
        r.append(("mp4_h265", "MP4 léger", "Ce fichier est lourd pour sa taille d'image"))
    if s["audio"]: r.append(("mp3", "MP3", "Garder seulement le son"))
    if s["duree"] and s["duree"] <= 20: r.append(("gif", "GIF animé", "Extrait assez court pour un GIF"))
    return r[:4]


def _assembler(t, sources, tmp):
    if all(s["signature"] == sources[0]["signature"] and len(s["signature"]) <= 2 for s in sources) and not sources[0]["image"]:
        liste, f = os.path.join(tmp, "liste.txt"), os.path.join(tmp, "assemblage" + os.path.splitext(sources[0]["chemin"])[1].lower())
        t.fichiers.append((liste, "texte", "".join("file '%s'\n" % os.path.abspath(s["chemin"]).replace("'", "'\\''") for s in sources)))
        d = sum(s["duree"] for s in sources)
        t.etape("Assemblage sans perte", ["-f", "concat", "-safe", "0", "-i", liste, "-map", "0", "-c", "copy", f], d)
        t.notes.append("Fichiers identiques en format : regroupés sans réencoder.")
        pos = {g[0]: i for i, g in enumerate(sources[0]["signature"])}
        r = dict(sources[0], chemin=f, duree=d, subs=[], taille=sum(s["taille"] for s in sources))
        if r["video"] is not None: r["video"] = pos["video"]
        r["audio"] = [dict(x, index=pos["audio"]) for x in r["audio"]]
        return r
    vid = any(s["video"] is not None for s in sources)
    if vid and not all(s["video"] is not None for s in sources):
        raise Erreur("Impossible d'assembler des vidéos avec des fichiers audio seuls.")
    if any(s["image"] for s in sources):
        raise Erreur("L'assemblage ne prend que des vidéos ou des sons, pas des images fixes.")
    son = any(s["audio"] for s in sources)
    W, H, ips = pair(sources[0]["w"]), pair(sources[0]["h"]), min(60, round(sources[0]["ips"], 3) or 25)
    ent, g, lab = [], [], ""
    for i, s in enumerate(sources):
        ent += ["-i", s["chemin"]]
        if vid:
            g.append(f"[0{i}v]".replace(f"0{i}v", f"{i}:{s['video']}") + f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
                     f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={ips:g},format=yuv420p[v{i}]")
            lab += f"[v{i}]"
        if son:
            fmt = "aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo"
            if s["audio"]:
                g.append(f"[{i}:{s['audio'][0]['index']}]{fmt}[a{i}]")
            else:
                g.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={s['duree']:.3f},{fmt}[a{i}]")
            lab += f"[a{i}]"
    g.append(f"{lab}concat=n={len(sources)}:v={int(vid)}:a={int(son)}" + ("[v]" if vid else "") + ("[a]" if son else ""))
    f = os.path.join(tmp, "assemblage" + (".mkv" if vid else ".flac"))
    d = sum(s["duree"] for s in sources)
    t.etape("Assemblage", [*ent, "-filter_complex", ";".join(g), *(["-map", "[v]", "-c:v", "libx264", "-crf", "18", "-preset", "veryfast"] if vid else []),
                           *(["-map", "[a]", "-c:a", "flac"] if son else []), f], d)
    r = dict(sources[0], chemin=f, duree=d, video=0 if vid else None, w=W, h=H, ips=ips, subs=[], entrelace=False, taille=0,
             audio=[dict(index=int(vid), codec="flac", canaux=2, hz=48000, debit=0)] if son else [])
    return r


def preparer(t):
    """Écrit les petits fichiers dont ffmpeg a besoin, juste avant de lancer."""
    for chemin, genre, contenu in t.fichiers:
        if genre == "texte":
            with open(chemin, "w", encoding="utf-8") as f: f.write(contenu)
        elif genre == "copie":
            brut = open(contenu, "rb").read()                 # les .srt anciens sont souvent en Windows-1252
            try: brut.decode("utf-8")
            except UnicodeDecodeError: brut = brut.decode("cp1252", "replace").encode("utf-8")
            with open(chemin, "wb") as f: f.write(brut)
        elif genre == "dossier":
            os.makedirs(chemin, exist_ok=True)


def nettoyer(t):
    """Après échec ou arrêt : enlève le résultat incomplet."""
    if t.sortie and os.path.isdir(t.sortie): shutil.rmtree(t.sortie, ignore_errors=True)
    elif t.sortie and os.path.exists(t.sortie): os.remove(t.sortie)


# ==================== interface ====================
"""Fenêtre de Coche FFmpeg (GTK 3, déjà présent sur Linux Mint)."""
import json, os, shlex, shutil, signal, subprocess, sys, tempfile, threading, time

import gi
gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, GdkPixbuf, Gio, GLib, Gtk, Pango

moteur = sys.modules[__name__]

NOM, ID = "Coche FFmpeg", "coche-ffmpeg"
REGLAGES = os.path.join(GLib.get_user_config_dir(), ID, "recettes.json")
FILTRES = {"audio": ["audio/*", "video/*"], "image": ["image/*"], "sous-titres": None}
CSS = b"""
@define-color fond #1a1b1e; @define-color panneau #222327; @define-color relief #2d2f34; @define-color trait #37393f;
@define-color clair #dcdee3; @define-color gris #969aa3; @define-color ambre #e9a23b;
window, .fond { background: @fond; color: @clair; }
headerbar { background: @panneau; border-bottom: 1px solid #000; min-height: 44px; padding: 0 8px; box-shadow: none; }
headerbar .title { color: @clair; font-weight: bold; } headerbar .subtitle { color: @gris; }
button { background: @relief; background-image: none; color: @clair; border: 1px solid @trait; border-radius: 4px;
         box-shadow: none; text-shadow: none; padding: 4px 11px; min-height: 22px; }
button:hover { background: #393c43; border-color: #4b4e56; }
button:active, button:checked { background: #17181a; }
button:disabled { background: #242529; color: #63666e; border-color: #2c2e33; }
button:focus { outline: 1px solid @ambre; outline-offset: -2px; }
button.flat { background: transparent; border-color: transparent; padding: 2px 5px; } button.flat:hover { background: #393c43; }
button.suggested-action { background: @ambre; border-color: @ambre; color: #1a1408; font-weight: bold; }
button.suggested-action:hover { background: #f4b454; }
button.suggested-action:disabled { background: #4a3c25; border-color: #4a3c25; color: #968567; }
button.suggested-action .aide { color: #4b3710; }
button.destructive-action { background: #b3392f; border-color: #b3392f; color: #fff; font-weight: bold; } button.destructive-action:hover { background: #cb473c; }
entry, spinbutton { background: #141517; color: @clair; border: 1px solid @trait; border-radius: 4px; box-shadow: none; min-height: 28px; }
entry:focus, spinbutton:focus { border-color: @ambre; box-shadow: none; }
spinbutton entry { border: none; background: transparent; } spinbutton button { border: none; background: transparent; padding: 0 5px; }
entry selection { background: @ambre; color: #1a1408; }
check { background: #141517; background-image: none; border: 1px solid #6a6e78; border-radius: 3px; min-width: 15px; min-height: 15px; box-shadow: none; color: #1a1408; }
check:checked { background: @ambre; border-color: @ambre; } check:disabled { border-color: #3c3e44; }
checkbutton:disabled label { color: #6d717a; }
list, scrolledwindow, viewport, stack { background: transparent; color: @clair; }
separator { background: #000; min-width: 1px; }
.medias { background: #141517; border: 1px solid @trait; border-radius: 4px; }
.medias row { border-bottom: 1px solid #222327; padding: 0 6px; } .medias row:hover { background: #1f2024; }
.medias row:selected { background: #34301f; color: @clair; box-shadow: inset 3px 0 @ambre; }
.menu { background: @panneau; }
.menu row { color: @gris; padding: 1px 6px; } .menu row:hover { background: #2a2c31; color: @clair; }
.menu row:selected { background: @relief; color: #fff; box-shadow: inset 3px 0 @ambre; }
.cote { background: @panneau; }
.titre-cat { font-size: 1.12em; font-weight: bold; color: #fff; }
.ligne { padding: 8px 10px; border-radius: 4px; border: 1px solid transparent; }
.ligne:hover { background: #202125; }
.ligne.cochee { background: @panneau; border-color: @trait; box-shadow: inset 3px 0 @ambre; }
.aide { font-size: 0.88em; color: @gris; }
.vide { border: 1px dashed #5b5f69; border-radius: 6px; padding: 14px; background: #141517; }
.barre { padding: 8px 12px; background: @panneau; border-top: 1px solid #000; }
.commande, .code { font-family: monospace; font-size: 0.86em; } .commande { color: #b9c4a4; }
.code { color: @ambre; }
.compte { font-size: 0.82em; font-weight: bold; padding: 0 6px; border-radius: 3px; background: @ambre; color: #1a1408; }
.note { font-size: 0.9em; color: #b4b8c1; } .erreur { color: #ff8c7d; }
.apercu { background: #000; border: 1px solid @trait; }
progressbar trough { background: #141517; border: none; min-height: 6px; border-radius: 3px; }
progressbar progress { background: @ambre; background-image: none; border: none; min-height: 6px; border-radius: 3px; }
scale trough { background: #3b3e45; border: none; min-height: 4px; } scale highlight { background: @ambre; border: none; }
scale slider { background: #f1f2f4; background-image: none; border: none; box-shadow: none; min-width: 12px; min-height: 16px; border-radius: 3px; }
combobox button { background: #141517; } combobox button:hover { background: #1f2024; }
menu, .menu-deroulant { background: @relief; color: @clair; border: 1px solid #4b4e56; }
menuitem:hover { background: @ambre; color: #1a1408; }
scrollbar { background: transparent; border: none; } scrollbar slider { background: #4d5059; min-width: 6px; border-radius: 4px; }
tooltip { background: #000; color: @clair; }
"""


def lab(t="", *cl, wrap=False, x=0, **k):
    l = Gtk.Label(label=t, xalign=x, **k)
    if wrap:
        l.set_line_wrap(True); l.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR)
    for c in cl: l.get_style_context().add_class(c)
    return l


def boite(vertical=False, esp=6, *enfants):
    b = Gtk.Box(orientation=Gtk.Orientation.VERTICAL if vertical else Gtk.Orientation.HORIZONTAL, spacing=esp)
    for e in enfants: b.pack_start(e, False, False, 0)
    return b


def poids(n):
    return f"{n / 1e9:.2f} Go".replace(".", ",") if n >= 1e9 else f"{n / 1e6:.1f} Mo".replace(".", ",") if n >= 1e5 else f"{n / 1e3:.0f} ko"


def hms(s):
    s = int(round(s)); return f"{s // 3600}:{s // 60 % 60:02}:{s % 60:02}" if s >= 3600 else f"{s // 60}:{s % 60:02}"


class Temps(Gtk.Box):
    """heures : minutes : secondes"""
    def __init__(self, change):
        super().__init__(spacing=3)
        self.s = []
        for maxi, dec, nom in ((99, 0, "Heures"), (59, 0, "Minutes"), (59.9, 1, "Secondes")):
            b = Gtk.SpinButton.new_with_range(0, maxi, 1)
            b.set_digits(dec); b.set_width_chars(4 if dec else 2); b.set_tooltip_text(nom)
            b.connect("value-changed", lambda *_: change())
            if self.s: self.pack_start(Gtk.Label(label=":"), False, False, 0)
            self.pack_start(b, False, False, 0); self.s.append(b)

    def get(self):
        h, m, s = (b.get_value() for b in self.s)
        return round(h * 3600 + m * 60 + s, 1)

    def set(self, v):
        for b, x in zip(self.s, (v // 3600, v // 60 % 60, v % 60)): b.set_value(x)


class Ligne(Gtk.Box):
    """Une case à cocher ; ses choix n'apparaissent que si elle est cochée."""
    def __init__(self, o, app):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        self.o, self.app, self.w = o, app, {}
        self.get_style_context().add_class("ligne")
        self.case = Gtk.CheckButton()
        t = boite(True, 0, lab(o["titre"], wrap=True))
        self.aide = lab(o["aide"], "aide", wrap=True)
        if o["aide"]: t.pack_start(self.aide, False, False, 0)
        self.case.add(t); self.pack_start(self.case, False, False, 0)
        self.champs = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, column_spacing=8, row_spacing=4,
                                  max_children_per_line=4, homogeneous=False, margin_start=28)
        for c in o["champs"]:
            self.w[c["cle"]] = self._champ(c)
        for e in self.champs.get_children(): e.set_can_focus(False)
        self.rev = Gtk.Revealer(transition_type=Gtk.RevealerTransitionType.SLIDE_DOWN, transition_duration=120)
        self.rev.add(self.champs)
        if self.w: self.pack_start(self.rev, False, False, 0)
        self.case.connect("toggled", self._bascule)

    def _bascule(self, *_):
        on = self.case.get_active()
        self.rev.set_reveal_child(on)
        c = self.get_style_context(); (c.add_class if on else c.remove_class)("cochee")
        self.app.coche(self)

    def _champ(self, c):
        chg, t = self.app.change, c["type"]
        if t == "choix":
            w = Gtk.ComboBoxText()
            for i, (_, l) in enumerate(c["choix"]): w.append(str(i), l)
            vals = [x for x, _ in c["choix"]]
            get = lambda: vals[max(0, w.get_active())]
            set_ = lambda v: w.set_active(vals.index(v) if v in vals else 0)
            w.connect("changed", lambda *_: chg()); aff = w
        elif t == "nombre":
            w = Gtk.SpinButton.new_with_range(c["min"], c["max"], c["pas"]); w.set_digits(c["dec"])
            w.connect("value-changed", lambda *_: chg())
            get, set_ = w.get_value, w.set_value
            aff = boite(False, 5, lab(c["unite"]), w) if c["unite"] not in ("", "ms") else boite(False, 5, w, lab(c["unite"]))
        elif t == "curseur":
            w = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, c["min"], c["max"], c["pas"])
            w.set_size_request(260, -1); w.set_value_pos(Gtk.PositionType.RIGHT); w.set_digits(2)
            w.add_mark(0 if c["min"] < 0 else 1, Gtk.PositionType.BOTTOM, None)
            w.connect("value-changed", lambda *_: chg())
            # la molette sert à faire défiler la page, pas à dérégler le curseur
            w.connect("scroll-event", lambda w, e: self.app.defiler(e))
            get, set_, aff = (lambda: round(w.get_value(), 3)), w.set_value, w
        elif t == "temps":
            w = Temps(chg); get, set_, aff = w.get, w.set, w
        elif t == "texte":
            w = Gtk.Entry(placeholder_text=c["indice"], width_chars=28); w.connect("changed", lambda *_: chg())
            get, set_, aff = w.get_text, w.set_text, w
        else:
            w = Gtk.FileChooserButton(title="Choisir un fichier", action=Gtk.FileChooserAction.OPEN); w.set_width_chars(24)
            f = Gtk.FileFilter(); f.set_name(c["filtre"].capitalize())
            if FILTRES[c["filtre"]]:
                for m in FILTRES[c["filtre"]]: f.add_mime_type(m)
            else:
                for e in ("srt", "ass", "ssa", "vtt"): f.add_pattern("*." + e); f.add_pattern("*." + e.upper())
            w.add_filter(f); w.connect("file-set", lambda *_: chg())
            get = lambda: w.get_filename() or ""
            set_ = lambda v: w.set_filename(v) if v else w.unselect_all()
            aff = w
        if t in ("choix", "nombre"):
            (w).connect("scroll-event", lambda w, e: self.app.defiler(e))
        set_(c["defaut"]); aff.set_halign(Gtk.Align.START); self.champs.add(aff)
        return get, set_

    def valeurs(self): return {k: g() for k, (g, _) in self.w.items()}

    def regler(self, d):
        for k, v in d.items():
            if k in self.w: self.w[k][1](v)


class Fenetre(Gtk.ApplicationWindow):
    def __init__(self, app, fichiers):
        super().__init__(application=app, title=NOM, icon_name=ID)
        ecran = Gdk.Display.get_default()
        m = ecran.get_primary_monitor() or ecran.get_monitor(0)
        g = m.get_workarea()
        self.set_default_size(min(1240, g.width - 40), min(760, g.height - 60))
        r = Gtk.Settings.get_default()          # même rendu quel que soit le thème du bureau
        r.set_property("gtk-theme-name", "Adwaita"); r.set_property("gtk-application-prefer-dark-theme", True)
        p = Gtk.CssProvider(); p.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), p, 600)
        self.sources, self.lignes, self.bloque, self.proc, self.stop = [], {}, True, None, False
        self.bandes, self.exp, self.min_apercu, self.gen, self.en_cours = {}, {}, 0, 0, False
        self.tmp = tempfile.mkdtemp(prefix="coche-ffmpeg-")
        self.caps = moteur.capacites()
        self.dossier = None
        self._construire()
        self.connect("delete-event", self._fermer)
        self.connect("key-press-event", self._touche)
        self.drag_dest_set(Gtk.DestDefaults.ALL, [], Gdk.DragAction.COPY); self.drag_dest_add_uri_targets()
        self.connect("drag-data-received", lambda w, c, x, y, d, i, t: self.ajouter(
            [Gio.File.new_for_uri(u).get_path() for u in d.get_uris()]))
        self.show_all(); self.prog.hide(); self.b_pause.hide(); self.b_stop.hide(); self.b_result.hide()
        self.menu.select_row(self.menu.get_row_at_index(0))
        self.bloque = False
        if not self.caps["encodeurs"]:
            self.message("ffmpeg n'est pas installé", "Ouvre un terminal et tape : sudo apt install ffmpeg")
        threading.Thread(target=self._materiel, daemon=True).start()
        self.change()
        if fichiers: self.ajouter(fichiers)

    # ------------------------------------------------------------ construction
    def _construire(self):
        tout = boite(True, 0); self.add(tout)
        h = Gtk.HeaderBar(show_close_button=True, title=NOM); self.set_titlebar(h); self.entete = h
        bi = Gtk.Button(); bi.add(boite(False, 6, Gtk.Image.new_from_icon_name("list-add-symbolic", Gtk.IconSize.MENU), lab("Importer")))
        bi.set_tooltip_text("Ajouter des fichiers (Ctrl+O)"); bi.connect("clicked", self.importer); h.pack_start(bi); self.b_import = bi
        # fichiers
        self.pile_f = Gtk.Stack(); tout.pack_start(self.pile_f, False, False, 0)
        d = boite(False, 12); d.get_style_context().add_class("vide"); d.set_property("margin", 10)
        b = Gtk.Button(label="Importer un fichier…"); b.get_style_context().add_class("suggested-action")
        b.connect("clicked", self.importer); d.set_center_widget(boite(False, 12, b, lab("ou glisse ici une ou plusieurs vidéos, ou des fichiers audio")))
        self.pile_f.add_named(d, "vide")
        r = boite(False, 8); r.set_property("margin", 10)
        self.combo = Gtk.ListBox(); self.combo.connect("row-selected", lambda *_: self._selection())
        sc = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER, propagate_natural_height=True, max_content_height=112)
        sc.get_style_context().add_class("medias"); sc.add(self.combo); r.pack_start(sc, True, True, 0)
        b2 = Gtk.Button.new_from_icon_name("edit-clear-all-symbolic", Gtk.IconSize.MENU); b2.set_tooltip_text("Vider la liste"); b2.set_valign(Gtk.Align.START); b2.connect("clicked", lambda *_: self.vider())
        self.b_ajout = (bi, b2)
        r.pack_end(b2, False, False, 0); self.pile_f.add_named(r, "liste")

        # milieu : catégories | cases | aperçu
        mil = boite(False, 0); self.milieu = mil; tout.pack_start(mil, True, True, 0)
        self.menu = Gtk.ListBox(); self.menu.set_size_request(205, -1)
        g = boite(True, 6); g.get_style_context().add_class("menu")
        self.cherche = Gtk.SearchEntry(placeholder_text="Chercher une option", margin=8, margin_bottom=0)
        self.cherche.connect("search-changed", self._chercher)
        g.pack_start(self.cherche, False, False, 0)
        sm = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER); sm.add(self.menu); g.pack_start(sm, True, True, 0)
        mil.pack_start(g, False, False, 0); mil.pack_start(Gtk.Separator(orientation=Gtk.Orientation.VERTICAL), False, False, 0)
        self.pile = Gtk.Stack(); mil.pack_start(self.pile, True, True, 0)
        self.comptes, self.pages = {}, {}
        self._page_convertir()
        self._page_recettes()
        for i, (nom, ic, opts) in enumerate(CATEGORIES):
            p = self._page(f"c{i}", nom, ic)
            for o in opts:
                l = Ligne(o, self); self.lignes[o["id"]] = l; p.pack_start(l, False, False, 0)
                if any(f not in self.caps["filtres"] for f in o["filtres"]):
                    l.set_sensitive(False); l.set_tooltip_text("Absent du ffmpeg installé sur cet ordinateur")
        self.lignes["materiel"].set_sensitive(False)
        self.lignes["materiel"].aide.set_text("Vérification de la carte graphique…")
        self._page_expert()
        self.p_ch = boite(True, 2); self.p_ch.set_property("margin", 14)
        s = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER); s.add(self.p_ch); self.pile.add_named(s, "recherche")
        self.menu.connect("row-selected", self._aller)

        mil.pack_start(Gtk.Separator(orientation=Gtk.Orientation.VERTICAL), False, False, 0)
        dr = boite(True, 8); dr.set_border_width(12); dr.set_size_request(384, -1); dr.get_style_context().add_class("cote")
        self.img = Gtk.Image(); self.img.set_size_request(360, 203)
        cadre = Gtk.EventBox(); cadre.get_style_context().add_class("apercu"); cadre.add(self.img); dr.pack_start(cadre, False, False, 0)
        self.leg = lab("L'aperçu apparaîtra ici", "aide", wrap=True); self.leg.set_max_width_chars(38)
        self.avant = Gtk.CheckButton(label="Voir l'original"); self.avant.connect("toggled", lambda *_: self.apercevoir())
        self.tete = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0, 1, 0.1); self.tete.set_draw_value(False)
        self.tete.connect("value-changed", self._tete); self.code = lab("0:00.0", "code")
        l = boite(False, 6); l.pack_start(self.tete, True, True, 0); l.pack_end(self.code, False, False, 0)
        reps = boite(False, 5)
        for t, info, f in (("Début ici", "La vidéo commencera à cette image", lambda *_: self._repere("debut")), ("Fin ici", "La vidéo s'arrêtera à cette image", lambda *_: self._repere("fin")),
                           ("Couper ici", "Ajoute un point de découpe : un nouveau fichier commencera ici", lambda *_: self._repere("instants"))):
            b = Gtk.Button(label=t); b.set_tooltip_text(info); b.connect("clicked", f); reps.pack_start(b, True, True, 0)
        self.lecteur = boite(True, 6, l, reps); dr.pack_start(self.lecteur, False, False, 0); self.lecteur.set_sensitive(False)
        dr.pack_start(self.avant, False, False, 0); dr.pack_start(self.leg, False, False, 0)
        self.resume = boite(True, 3)
        s = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER); s.add(self.resume); dr.pack_start(s, True, True, 0)
        mil.pack_start(dr, False, False, 0)

        # bas
        bas = boite(True, 6); bas.get_style_context().add_class("barre"); tout.pack_start(bas, False, False, 0)
        self.cmd = Gtk.Entry(editable=False); self.cmd.get_style_context().add_class("commande")
        self.cmd.set_placeholder_text("La commande ffmpeg correspondante s'affichera ici")
        bc = Gtk.Button(label="Copier la commande"); bc.connect("clicked", self._copier); self.b_copier = bc
        l1 = boite(False, 6); l1.pack_start(self.cmd, True, True, 0); l1.pack_start(bc, False, False, 0); bas.pack_start(l1, False, False, 0)
        l2 = boite(False, 8); bas.pack_start(l2, False, False, 0)
        self.c_dos = Gtk.CheckButton(label="Enregistrer ailleurs"); self.c_dos.connect("toggled", self._dossier)
        self.f_dos = Gtk.FileChooserButton(title="Dossier de destination", action=Gtk.FileChooserAction.SELECT_FOLDER)
        self.f_dos.set_sensitive(False); self.f_dos.connect("file-set", self._dossier)
        self.c_dos.set_tooltip_text("Sinon, le résultat est rangé à côté du fichier d'origine")
        l2.pack_start(self.c_dos, False, False, 0); l2.pack_start(self.f_dos, False, False, 0)
        self.barre = Gtk.ProgressBar(); self.p_txt = lab(""); self.p_txt.set_ellipsize(Pango.EllipsizeMode.END)
        self.prog = boite(True, 3, self.p_txt, self.barre); self.prog.set_valign(Gtk.Align.CENTER)
        self.prog.set_text, self.prog.set_fraction, self.prog.get_text, self.prog.get_fraction = self.p_txt.set_text, self.barre.set_fraction, self.p_txt.get_text, self.barre.get_fraction
        l2.pack_start(self.prog, True, True, 0)
        self.b_go = Gtk.Button(label="Lancer"); self.b_go.get_style_context().add_class("suggested-action"); self.b_go.connect("clicked", lambda *_: self.lancer())
        self.b_ext = Gtk.Button(label="Essayer sur 10 s"); self.b_ext.connect("clicked", lambda *_: self.lancer("extrait"))
        self.b_ext.set_tooltip_text("Traite 10 secondes et ouvre le résultat, sans rien enregistrer")
        self.b_stop = Gtk.Button(label="Arrêter"); self.b_stop.get_style_context().add_class("destructive-action"); self.b_stop.connect("clicked", self.arreter)
        self.b_pause = Gtk.Button(label="Pause"); self.b_pause.connect("clicked", self.pause)
        self.b_result = Gtk.Button(label="Ouvrir le dossier"); self.b_result.connect("clicked", self._voir)
        for b in (self.b_go, self.b_ext, self.b_stop, self.b_pause): h.pack_end(b)
        l2.pack_end(self.b_result, False, False, 0)

    def _page(self, id, nom, ic):
        r = Gtk.ListBoxRow(); r.id = id
        b = boite(False, 8, Gtk.Image.new_from_icon_name(ic, Gtk.IconSize.MENU), lab(nom)); b.set_property("margin", 8)
        c = lab("", "compte"); c.set_no_show_all(True); b.pack_end(c, False, False, 0); self.comptes[id] = c
        r.add(b); self.menu.add(r)
        p = boite(True, 2); p.set_property("margin", 14); p.pack_start(lab(nom, "titre-cat"), False, False, 6)
        s = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER); s.add(p); self.pile.add_named(s, id)
        self.pages[id] = p
        return p

    def _page_convertir(self):
        p = self._page("convertir", "Convertir", "view-refresh-symbolic")
        p.pack_start(lab("Un clic lance tout de suite la conversion. Le fichier d'origine est conservé, et les cases cochées ailleurs s'appliquent aussi.", "aide", wrap=True), False, False, 0)
        self.p_prop = boite(True, 4); p.pack_start(self.p_prop, False, False, 6)
        self.b_conv = {}
        for titre, l in CONVERSIONS:
            p.pack_start(lab(titre, "titre-cat"), False, False, 4); g = self._grille(4); p.pack_start(g, False, False, 0)
            for cle, nom, aide in l: g.add(self._bouton(cle, nom, aide))
            for e in g.get_children(): e.set_can_focus(False)

    def _grille(self, n):
        return Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=n, min_children_per_line=2, homogeneous=True, column_spacing=4, row_spacing=4)

    def _bouton(self, cle, nom, aide):
        t = lab(""); t.set_markup(f"<b>{GLib.markup_escape_text(nom)}</b>")
        a = lab(aide, "aide", wrap=True); a.set_max_width_chars(20)
        b = Gtk.Button(); b.add(boite(True, 1, t, a)); b.connect("clicked", lambda *_: self.convertir(cle)); return b

    def _proposer(self):
        for e in self.p_prop.get_children(): e.destroy()
        s = self._courant(); l = moteur.propositions(s) if s else []
        if l:
            n = lab(f"Proposé pour « {os.path.basename(s['chemin'])} »", "titre-cat"); n.set_ellipsize(Pango.EllipsizeMode.MIDDLE); self.p_prop.pack_start(n, False, False, 2)
            g = self._grille(4); self.p_prop.pack_start(g, False, False, 0)
            for i, x in enumerate(l):
                b = self._bouton(*x); g.add(b)
                if i == 0: b.get_style_context().add_class("suggested-action")
            for e in g.get_children(): e.set_can_focus(False)
        self.p_prop.show_all()

    def convertir(self, cle):
        if self.en_cours: return
        if not self.sources: self.importer()
        if not self.sources: return
        id, v = etat_conversion(cle); l = self.lignes[id]
        l.regler({**defauts(id), **v}); l.case.set_active(True); self.change()
        if self.b_go.get_sensitive(): self.lancer()
        else: self.message("Conversion impossible avec ces réglages", self.erreur or "Vérifie les cases cochées dans la colonne de droite.")

    def _deplacer(self, r, sens):
        i = r.get_index(); j = i + sens
        if self.en_cours or not 0 <= j < len(self.sources): return
        self.sources[i], self.sources[j] = self.sources[j], self.sources[i]
        self.combo.remove(r); self.combo.insert(r, j); self.combo.select_row(r); self.change()

    def _page_recettes(self):
        p = self._page("recettes", "Recettes rapides", "starred-symbolic")
        p.pack_start(lab("Un clic coche les bonnes cases à ta place. Tu peux ensuite les modifier.", "aide", wrap=True), False, False, 0)
        self.g_rec = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=3, min_children_per_line=2, homogeneous=True, column_spacing=6, row_spacing=6)
        p.pack_start(self.g_rec, False, False, 8)
        b = Gtk.Button(label="Enregistrer les cases cochées comme recette…", halign=Gtk.Align.START); b.connect("clicked", self._garder)
        p.pack_start(b, False, False, 0)
        try: self.perso = json.load(open(REGLAGES, encoding="utf-8"))
        except (OSError, ValueError): self.perso = {}
        self._maj_recettes()

    def _maj_recettes(self):
        for e in self.g_rec.get_children(): e.destroy()
        for nom, aide, d in RECETTES + [(n, None, d) for n, d in self.perso.items()]:
            b = Gtk.Button(); t = lab(nom, wrap=True); t.set_markup(f"<b>{GLib.markup_escape_text(nom)}</b>")
            v = boite(True, 2, t, lab(aide or "Ta recette (clic droit pour supprimer)", "aide", wrap=True)); v.set_property("margin", 4); b.add(v)
            b.connect("clicked", lambda _, d=d: self.appliquer(d))
            if aide is None:
                b.connect("button-press-event", lambda _, e, n=nom: self._suppr_recette(n) if e.button == 3 else False)
            self.g_rec.add(b)
        for e in self.g_rec.get_children(): e.set_can_focus(False)
        self.g_rec.show_all()

    def _page_expert(self):
        p = self._page("expert", "Expert", "utilities-terminal-symbolic")
        p.pack_start(lab("Tout le reste de ffmpeg, lu directement dans la version installée sur cet ordinateur.", "aide", wrap=True), False, False, 0)
        enc = self.caps["encodeurs"]
        self.xenc = {}
        for cle, t, titre in (("venc", "V", "Imposer un encodeur vidéo"), ("aenc", "A", "Imposer un encodeur audio")):
            noms = sorted(n for n, (g, _) in enc.items() if g == t)
            c = Gtk.CheckButton(label=titre); m = Gtk.ComboBoxText(sensitive=False)
            for n in noms: m.append(n, n)
            m.set_active(0); m.connect("scroll-event", lambda w, e: self.defiler(e))
            c.connect("toggled", lambda c, m=m: (m.set_sensitive(c.get_active()), self.change())); m.connect("changed", lambda *_: self.change())
            p.pack_start(boite(False, 8, c, m), False, False, 2); self.xenc[cle] = (c, m)
        self.x_c = Gtk.CheckButton(label="Ajouter des paramètres libres"); self.x_e = Gtk.Entry(placeholder_text="-crf 18 -tune film", sensitive=False)
        self.x_c.connect("toggled", lambda c: (self.x_e.set_sensitive(c.get_active()), self.change())); self.x_e.connect("changed", lambda *_: self.change())
        l = boite(False, 8, self.x_c); l.pack_start(self.x_e, True, True, 0); p.pack_start(l, False, False, 2)
        self.x_f = {}
        fs = sorted((n, *x) for n, x in self.caps["filtres"].items() if x[0] in ("V->V", "A->A"))
        p.pack_start(lab(f"Tous les filtres ({len(fs)})", "titre-cat"), False, False, 6)
        ch = Gtk.SearchEntry(placeholder_text="Chercher un filtre (nom ou description, en anglais)"); p.pack_start(ch, False, False, 0)
        p.pack_start(lab("« ? » affiche ses paramètres. Exemple pour « rotate » : angle=0.2", "aide", wrap=True), False, False, 0)
        self.lf = Gtk.ListBox(selection_mode=Gtk.SelectionMode.NONE); p.pack_start(self.lf, True, True, 4)
        self.lf.set_filter_func(lambda r: ch.get_text().lower() in r.cle or r.case.get_active())
        ch.connect("search-changed", lambda *_: self.lf.invalidate_filter())
        self.fs = fs

    def _remplir_filtres(self):
        for n, genre, desc in self.fs:
            r = Gtk.ListBoxRow(activatable=False); r.cle = f"{n} {desc}".lower()
            c = Gtk.CheckButton(); c.add(boite(True, 0, lab(f"{n}  ({'image' if genre[0] == 'V' else 'son'})"), lab(desc, "aide", wrap=True)))
            e = Gtk.Entry(placeholder_text="paramètres", width_chars=18, valign=Gtk.Align.CENTER, no_show_all=True)
            q = Gtk.Button(label="?", valign=Gtk.Align.CENTER, relief=Gtk.ReliefStyle.NONE); q.connect("clicked", lambda _, n=n: self._aide_filtre(n))
            c.connect("toggled", lambda c, e=e: (e.set_visible(c.get_active()), self.change())); e.connect("changed", lambda *_: self.change())
            b = boite(False, 6); b.set_property("margin", 3); b.pack_start(c, True, True, 0); b.pack_end(q, False, False, 0); b.pack_end(e, False, False, 0)
            r.add(b); r.case = c; self.x_f[n] = (c, e); self.lf.add(r)
        self.lf.show_all(); self.fs = None

    # ------------------------------------------------------------ navigation
    def _aller(self, _, r):
        if not r: return
        if self.cherche.get_text(): self.cherche.set_text(""); self._chercher()
        if r.id == "expert" and self.fs: self._remplir_filtres()
        self.pile.set_visible_child_name(r.id)

    def _chercher(self, *_):
        import unicodedata
        n = lambda s: "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")
        q = n(self.cherche.get_text().strip())
        for id, l in self.lignes.items():          # remettre chaque case à sa place
            if l.get_parent() is self.p_ch: self.p_ch.remove(l)
        for i, (_, _, opts) in enumerate(CATEGORIES):
            p = self.pages[f"c{i}"]
            for j, o in enumerate(opts):
                l = self.lignes[o["id"]]
                if l.get_parent() is None: p.pack_start(l, False, False, 0)
                p.reorder_child(l, j + 1)
        for e in self.p_ch.get_children(): e.destroy()
        if not q:
            r = self.menu.get_selected_row()
            if r: self.pile.set_visible_child_name(r.id)
            return
        trouve = 0
        for l in list(self.lignes.values()):
            o = l.o
            if all(m in n(o["titre"] + " " + o["aide"] + " " + o["id"] + " " + " ".join(x[1] for c in o["champs"] if c["type"] == "choix" for x in c["choix"])) for m in q.split()):
                l.get_parent().remove(l); self.p_ch.pack_start(l, False, False, 0); trouve += 1
        if not trouve: self.p_ch.pack_start(lab("Aucune option trouvée. Essaie un autre mot, ou cherche dans l'onglet Expert.", wrap=True), False, False, 0)
        self.p_ch.show_all(); self.pile.set_visible_child_name("recherche")

    def defiler(self, e):
        """Molette au-dessus d'un réglage : fait défiler la page sans changer la valeur."""
        s = self.pile.get_visible_child()
        if isinstance(s, Gtk.ScrolledWindow):
            a = s.get_vadjustment(); ok, _, dy = e.get_scroll_deltas()
            if not ok: dy = {Gdk.ScrollDirection.UP: -1, Gdk.ScrollDirection.DOWN: 1}.get(e.direction, 0)
            a.set_value(a.get_value() + dy * 50)
        return True

    # ------------------------------------------------------------ fichiers
    def importer(self, *_):
        d = Gtk.FileChooserNative.new("Importer des fichiers", self, Gtk.FileChooserAction.OPEN, "Importer", "Annuler")
        d.set_select_multiple(True)
        for nom, mi in (("Vidéos et sons", ("video/*", "audio/*", "image/gif", "application/mxf", "application/vnd.rn-realmedia")), ("Images", ("image/*",)), ("Tous les fichiers", ())):
            f = Gtk.FileFilter(); f.set_name(nom)
            for m in mi: f.add_mime_type(m)
            if not mi: f.add_pattern("*")
            d.add_filter(f)
        if d.run() == Gtk.ResponseType.ACCEPT: self.ajouter(d.get_filenames())
        d.destroy()

    def ajouter(self, chemins):
        if self.en_cours: return
        self.prog.hide(); self.b_result.hide()
        rates = []
        for c in chemins:
            if not c or os.path.isdir(c) or any(s["chemin"] == c for s in self.sources): continue
            try: s = moteur.sonder(c)
            except (moteur.Erreur, OSError): rates.append(os.path.basename(c)); continue
            self.sources.append(s)
            i = []
            if s["video"] is not None: i.append(f"{s['w']} × {s['h']}"); i.append(s["vcodec"].upper())
            if s["image"]: i.append("image fixe")
            else:
                i.insert(0, hms(s["duree"]))
                if s["ips"]: i.append(f"{s['ips']:.3g} images/s")
                i.append(f"son {s['audio'][0]['codec'].upper()}" if s["audio"] else "sans son")
            i.append(poids(s["taille"]))
            r = Gtk.ListBoxRow(); r.s = s
            n = lab(os.path.basename(c)); n.set_ellipsize(Pango.EllipsizeMode.MIDDLE)
            x = Gtk.Button.new_from_icon_name("window-close-symbolic", Gtk.IconSize.MENU); x.set_relief(Gtk.ReliefStyle.NONE); x.set_tooltip_text("Retirer de la liste")
            x.connect("clicked", lambda _, r=r: self._retirer(r))
            b = boite(False, 10); b.set_property("margin", 2); b.pack_start(n, True, True, 0)
            b.pack_end(x, False, False, 0)
            for fl, sens, info in (("go-down-symbolic", 1, "Descendre"), ("go-up-symbolic", -1, "Monter")):
                m = Gtk.Button.new_from_icon_name(fl, Gtk.IconSize.MENU); m.set_relief(Gtk.ReliefStyle.NONE); m.set_tooltip_text(info)
                m.connect("clicked", lambda _, r=r, s=sens: self._deplacer(r, s)); b.pack_end(m, False, False, 0)
            b.pack_end(lab("  ·  ".join(i), "aide"), False, False, 0); r.add(b); r.show_all(); self.combo.add(r)
        self.entete.set_subtitle(f"{len(self.sources)} fichier" + ("s" if len(self.sources) > 1 else "") if self.sources else None)
        if self.sources:
            self.pile_f.set_visible_child_name("liste")
            if not self.combo.get_selected_row(): self.combo.select_row(self.combo.get_row_at_index(0))
            if not self.lignes["fin"].case.get_active() and self.sources[0]["duree"]:
                self.bloque = True; self.lignes["fin"].regler({"v": round(self.sources[0]["duree"], 1)}); self.bloque = False
        if rates: self.message("Fichier non reconnu", "ffmpeg ne sait pas lire : " + ", ".join(rates))
        self.change()

    def _retirer(self, r):
        if self.en_cours: return
        self.sources.remove(r.s); r.destroy()
        if self.sources: self.combo.select_row(self.combo.get_row_at_index(0))
        else: self.vider()
        self.change()

    def vider(self):
        if self.en_cours: return
        self.sources = []; self.gen += 1; self.p_prop.foreach(lambda x: x.destroy())
        for r in self.combo.get_children(): r.destroy()
        self.entete.set_subtitle(None); self.pile_f.set_visible_child_name("vide"); self.img.clear(); self.leg.set_text("L'aperçu apparaîtra ici"); self.change()

    def _dossier(self, *_):
        on = self.c_dos.get_active(); self.f_dos.set_sensitive(on)
        self.dossier = self.f_dos.get_filename() if on else None; self.change()

    # ------------------------------------------------------------ état des cases
    def coche(self, l):
        if l.case.get_active() and l.o["groupe"] and not self.bloque:            # cases qui s'excluent
            for a in self.lignes.values():
                if a is not l and a.o["groupe"] == l.o["groupe"] and a.case.get_active(): a.case.set_active(False)
        if l.o["id"] == "bandes_auto" and l.case.get_active(): self._chercher_bandes()
        self.change()

    def etat(self): return {k: l.valeurs() for k, l in self.lignes.items() if l.case.get_active() and l.get_sensitive()}

    def expert(self):
        d = {"filtres": {n: e.get_text().strip() for n, (c, e) in self.x_f.items() if c.get_active()}}
        for k, (c, m) in self.xenc.items():
            if c.get_active() and m.get_active_id(): d[k] = m.get_active_id()
        if self.x_c.get_active():
            try: d["libre"] = shlex.split(self.x_e.get_text())
            except ValueError: raise moteur.Erreur("Paramètres libres : il manque un guillemet.")
        return d

    def appliquer(self, d):
        self.bloque = True
        for l in self.lignes.values(): l.case.set_active(False)
        for c, _ in [*self.x_f.values(), *self.xenc.values(), (self.x_c, None)]: c.set_active(False)
        for k, v in d.items():
            if k in self.lignes and self.lignes[k].get_sensitive():
                self.lignes[k].regler({**defauts(k), **v}); self.lignes[k].case.set_active(True)
        self.bloque = False; self.change()

    def _garder(self, *_):
        e = self.etat()
        if not e: return self.message("Aucune case cochée", "Coche d'abord les options à garder dans ta recette.")
        d = Gtk.MessageDialog(transient_for=self, modal=True, message_type=Gtk.MessageType.QUESTION, buttons=Gtk.ButtonsType.OK_CANCEL, text="Nom de la recette")
        t = Gtk.Entry(activates_default=True); d.get_message_area().pack_start(t, False, False, 0); d.set_default_response(Gtk.ResponseType.OK); d.show_all()
        if d.run() == Gtk.ResponseType.OK and t.get_text().strip():
            self.perso[t.get_text().strip()] = e; self._ecrire_recettes()
        d.destroy()

    def _suppr_recette(self, n):
        self.perso.pop(n, None); self._ecrire_recettes(); return True

    def _ecrire_recettes(self):
        os.makedirs(os.path.dirname(REGLAGES), exist_ok=True)
        with open(REGLAGES, "w", encoding="utf-8") as f: json.dump(self.perso, f, ensure_ascii=False, indent=1)
        self._maj_recettes()

    def _calcul(self, src, apercu=None):
        e = self.etat()
        ss = self.sources if "assembler" in e and len(self.sources) > 1 else [src]
        return moteur.construire(ss, e, self.caps, self.tmp, self.dossier, apercu, self.bandes.get(src["chemin"]), self.expert())

    def change(self, *_):
        if self.bloque: return
        e = self.etat()
        for i, (_, _, opts) in enumerate(CATEGORIES):
            n = sum(o["id"] in e for o in opts); c = self.comptes[f"c{i}"]; c.set_text(str(n)); c.set_visible(n > 0)
        nx = sum(c.get_active() for c, _ in self.x_f.values()) + sum(c.get_active() for c, _ in self.xenc.values()) + self.x_c.get_active()
        self.comptes["expert"].set_text(str(nx)); self.comptes["expert"].set_visible(nx > 0)
        for w in self.resume.get_children(): w.destroy()
        t, err = None, None
        src = self._courant()
        if src and (e or nx):
            try: t = self._calcul(src)
            except moteur.Erreur as x: err = str(x)
        if e or nx:
            b = Gtk.Button(label="Tout décocher", halign=Gtk.Align.START); b.connect("clicked", lambda *_: self.appliquer({})); self.resume.pack_start(b, False, False, 2)
        for titre, case in [(OPTIONS[k]["titre"], self.lignes[k].case) for k in e] + [(f"Filtre {n}", c) for n, (c, _) in self.x_f.items() if c.get_active()] + \
                [(c.get_label(), c) for c in (*(x for x, _ in self.xenc.values()), self.x_c) if c.get_active()]:
            x = Gtk.Button.new_from_icon_name("window-close-symbolic", Gtk.IconSize.MENU); x.set_relief(Gtk.ReliefStyle.NONE); x.set_tooltip_text("Décocher")
            x.connect("clicked", lambda _, c=case: c.set_active(False))
            l = lab("✓  " + titre); l.set_ellipsize(Pango.EllipsizeMode.END)
            b = boite(False, 4); b.pack_start(l, True, True, 0); b.pack_end(x, False, False, 0); self.resume.pack_start(b, False, False, 0)
        if err:
            w = lab(err, "note", "erreur", wrap=True); w.set_max_width_chars(38); self.resume.pack_start(w, False, False, 4)
        for n in dict.fromkeys(t.notes if t else []):
            w = lab("ℹ  " + n, "note", wrap=True); w.set_max_width_chars(38); self.resume.pack_start(w, False, False, 2)
        if not e and not nx: self.resume.pack_start(lab("Aucune case cochée.", "aide"), False, False, 0)
        self.resume.show_all()
        self.texte_cmd = " && ".join(shlex.join([c[0], *c[4:]]) for _, c, _ in t.etapes) if t else ""
        for f, genre, _ in (t.fichiers if t else []):
            if genre == "dossier": self.texte_cmd = f"mkdir -p {shlex.quote(f)} && " + self.texte_cmd
        self.a_copier = t
        self.cmd.set_text(self.texte_cmd); self.b_copier.set_sensitive(bool(t))
        self.erreur = err
        ok = bool(t) and bool(e or nx) and not self.en_cours
        self.b_go.set_sensitive(ok)
        self.b_ext.set_sensitive(ok and not (set(e) & set(moteur.SORTIES) - {"audio_seul"}))
        n = 1 if "assembler" in e else len(self.sources)
        self.b_go.set_label(f"Lancer sur {n} fichiers" if n > 1 else "Regrouper" if "assembler" in e and len(self.sources) > 1 else "Lancer")
        self.apercevoir()

    def _tete(self, *_):
        t, d = self.tete.get_value(), self._courant()
        self.code.set_text(f"{int(t // 60)}:{t % 60:04.1f} / {hms(d['duree']) if d else '0:00'}")
        if not self.bloque: self.apercevoir()

    def _repere(self, k):
        src, t = self._courant(), round(self.tete.get_value(), 1)
        if not src: return
        l = self.lignes[k]
        if k == "instants":
            e = self.etat(); t -= e["debut"]["v"] if "debut" in e else 0; t /= e["vitesse"]["v"] if "vitesse" in e else 1
            if t <= 0: return
            l.regler({"v": (l.valeurs()["v"] + f" {int(t // 60)}:{t % 60:04.1f}").strip()})
        else: l.regler({"v": t})
        l.case.set_active(True); self.change()

    def _selection(self):
        s = self._courant(); ok = bool(s and s["video"] is not None and s["duree"] > 0.2)
        self.lecteur.set_sensitive(ok)
        if ok:
            b, self.bloque = self.bloque, True
            self.tete.set_range(0, max(0.1, s["duree"] - 2 / max(1, s["ips"]))); self.tete.set_value(s["duree"] * 0.3); self.bloque = b; self._tete()
        self._proposer()
        if not self.en_cours: self.change()

    def _courant(self):
        r = self.combo.get_selected_row(); return r.s if r else None

    def _copier(self, *_):
        for f in self.a_copier.fichiers:         # texte et sous-titres utilisés par la commande
            if f[1] != "dossier":
                x = moteur.Travail(); x.fichiers = [f]; moteur.preparer(x)
        c = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD); c.set_text(self.texte_cmd, -1); c.store()
        self.b_copier.set_label("Copiée"); GLib.timeout_add(1500, lambda: self.b_copier.set_label("Copier la commande") or False)

    # ------------------------------------------------------------ aperçu
    def apercevoir(self):
        if self.min_apercu: GLib.source_remove(self.min_apercu)
        self.min_apercu = GLib.timeout_add(350, self._apercevoir)

    def _apercevoir(self):
        self.min_apercu = 0; src = self._courant()
        if not src or self.en_cours: return False
        if src["video"] is None: self.img.set_from_icon_name("audio-x-generic", Gtk.IconSize.DIALOG); self.leg.set_text("Fichier audio : pas d'image à montrer"); return False
        self.gen += 1; g = self.gen
        d = tempfile.mkdtemp(dir=self.tmp)
        try:
            ex = {} if self.avant.get_active() else self.expert()
            e = self.etat()
            if self.avant.get_active(): e = {k: x for k, x in e.items() if k in ("debut", "fin", "miniature")}
            t = moteur.construire([src], e, self.caps, d, None, "image", self.bandes.get(src["chemin"]), ex, self.tete.get_value())
        except moteur.Erreur as x:
            self.leg.set_text(str(x)); return False
        def f():
            try:
                moteur.preparer(t); r = subprocess.run(t.etapes[0][1], capture_output=True, timeout=40)
                pb = GdkPixbuf.Pixbuf.new_from_file_at_size(t.sortie, 360, 203) if r.returncode == 0 else None
            except Exception: pb = None
            shutil.rmtree(d, ignore_errors=True); GLib.idle_add(fin, pb)
        def fin(pb):
            if g != self.gen: return
            if pb: self.img.set_from_pixbuf(pb); self.leg.set_text("Image d'origine" if self.avant.get_active() else "Résultat sur une image")
            else: self.leg.set_text("Aperçu impossible avec ces réglages. « Essayer sur 10 s » dira pourquoi.")
        threading.Thread(target=f, daemon=True).start(); return False

    def _chercher_bandes(self):
        src = self._courant()
        if not src or src["video"] is None or src["chemin"] in self.bandes: return
        def f():
            b = moteur.detecter_bandes(src); self.bandes[src["chemin"]] = b; GLib.idle_add(self.change)
        threading.Thread(target=f, daemon=True).start()

    def _materiel(self):
        h = moteur.tester_materiel(self.caps)
        def f():
            self.caps["hw"] = h; l = self.lignes["materiel"]; l.set_sensitive(bool(h))
            l.aide.set_text("Testé sur cet ordinateur : beaucoup plus rapide, un peu moins fin." if h else "Aucun encodeur graphique utilisable sur cet ordinateur.")
        GLib.idle_add(f)

    # ------------------------------------------------------------ traitement
    def lancer(self, apercu=None):
        if self.en_cours: return
        e = self.etat()
        ss = [self._courant()] if apercu or "assembler" in e else list(self.sources)
        if apercu:
            for f in os.listdir(self.tmp):
                if f.startswith("extrait"): os.remove(os.path.join(self.tmp, f))
        self.en_cours, self.stop, self.dernier = True, False, None
        self.milieu.set_sensitive(False)
        for b in (self.b_go, self.b_ext, self.b_result): b.hide()
        for b in (self.prog, self.b_stop, self.b_pause): b.show()
        for b in (*self.b_ajout, self.c_dos, self.f_dos): b.set_sensitive(False)
        self.b_pause.set_label("Pause"); self.prog.set_fraction(0); self.prog.set_text("Préparation…")
        ex = self.expert()
        threading.Thread(target=self._travailler, args=(ss, e, ex, apercu), daemon=True).start()

    def _travailler(self, ss, e, ex, apercu):
        faits, rates = [], []
        for i, src in enumerate(ss):
            if self.stop: break
            pre = f"Fichier {i + 1}/{len(ss)} · " if len(ss) > 1 else ""
            t = None
            try:
                if "bandes_auto" in e and src["video"] is not None and src["chemin"] not in self.bandes:
                    GLib.idle_add(self.prog.set_text, pre + "Recherche des bandes noires…")
                    self.bandes[src["chemin"]] = moteur.detecter_bandes(src)
                t = moteur.construire(self.sources if "assembler" in e and len(self.sources) > 1 else [src], e, self.caps, self.tmp, self.dossier, apercu, self.bandes.get(src["chemin"]), ex)
                moteur.preparer(t)
                for j, (titre, cmd, duree) in enumerate(t.etapes):
                    n = f"{pre}{titre}" + (f" ({j + 1}/{len(t.etapes)})" if len(t.etapes) > 1 else "")
                    self._ffmpeg(cmd, duree, n, "doux" in e)
                    if self.stop: break
                if self.stop: moteur.nettoyer(t); break
                faits.append((src, t.sortie))
            except (moteur.Erreur, OSError, RuntimeError) as x:
                if t: moteur.nettoyer(t)
                rates.append((os.path.basename(src["chemin"]), str(x)))
        GLib.idle_add(self._fini, faits, rates, e, apercu)

    def _ffmpeg(self, cmd, duree, titre, doux):
        cmd = [*cmd[:1], "-progress", "pipe:1", "-nostats", "-loglevel", "warning", *cmd[1:]]
        if doux: cmd = ["nice", "-n", "15", *cmd]
        journal = tempfile.TemporaryFile(dir=self.tmp)
        self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=journal, text=True)
        if self.stop: self.proc.terminate()
        t0, vit = time.time(), ""
        for l in self.proc.stdout:
            k, _, v = l.strip().partition("=")
            if k == "out_time_us" and v.lstrip("-").isdigit():
                f = min(1, max(0, int(v) / 1e6 / duree)); p = time.time() - t0
                reste = f" · reste {hms(p / f - p)}" if f > 0.03 and p > 3 else ""
                GLib.idle_add(self._avance, f, f"{titre} · {f * 100:.0f} %{reste}")
        code = self.proc.wait(); self.proc = None
        if code and not self.stop:
            journal.seek(0); lignes = [x for x in journal.read().decode("utf-8", "replace").splitlines() if x.strip()]
            raise RuntimeError("\n".join(lignes[-6:]) or f"ffmpeg s'est arrêté (code {code}).")

    def _avance(self, f, t):
        if self.en_cours: self.prog.set_fraction(f); self.prog.set_text(t)

    def _fini(self, faits, rates, e, apercu):
        self.en_cours = False; self.milieu.set_sensitive(True)
        for b in (self.b_stop, self.b_pause): b.hide()
        for b in (self.b_go, self.b_ext): b.show()
        for b in (*self.b_ajout, self.c_dos): b.set_sensitive(True)
        self.f_dos.set_sensitive(self.c_dos.get_active())
        if faits and not apercu:
            src, s = faits[-1]; self.dernier = s; self.b_result.show()
            if len(faits) > 1: m = f"{len(faits)} fichiers prêts"
            elif os.path.isdir(s): m = f"Prêt : dossier « {os.path.basename(s)} », {len(os.listdir(s))} fichiers"
            else:
                a, b = sum(x["taille"] for x in self.sources) if "assembler" in e else src["taille"], os.path.getsize(s); m = f"Prêt : {os.path.basename(s)} · {poids(b)} (origine : {poids(a)})"
            self.prog.set_fraction(1); self.prog.set_text(m); self.prog.set_tooltip_text(m)
            if not self.is_active():
                n = Gio.Notification.new("Traitement terminé"); n.set_body(m); self.get_application().send_notification("fini", n)
            if "ouvrir" in e: self._ouvrir(s)
        elif faits: self.prog.set_text("Essai prêt"); self._ouvrir(faits[0][1])
        else: self.prog.set_fraction(0); self.prog.set_text("Arrêté, rien n'a été enregistré" if self.stop else "Échec")
        if "bip" in e and not self.stop and not apercu: self.bip()
        self.change()
        if rates: self.message("ffmpeg n'a pas pu traiter " + (f"« {rates[0][0]} »" if len(rates) == 1 else f"{len(rates)} fichiers"),
                               "\n\n".join(f"{n} :\n{x}" if len(rates) > 1 else x for n, x in rates[:4]))

    def bip(self):
        f = os.path.join(self.tmp, "bip.wav")
        def g():
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=880:d=0.35", "-af", "afade=t=out:st=0.1:d=0.25", f], capture_output=True)
            for c in (["paplay", f], ["aplay", "-q", f]):
                if shutil.which(c[0]) and subprocess.run(c, capture_output=True).returncode == 0: return
        threading.Thread(target=g, daemon=True).start()

    def pause(self, *_):
        p = self.proc
        if not p: return
        if self.b_pause.get_label() == "Pause": p.send_signal(signal.SIGSTOP); self.b_pause.set_label("Reprendre")
        else: p.send_signal(signal.SIGCONT); self.b_pause.set_label("Pause")

    def arreter(self, *_):
        self.stop = True; p = self.proc
        if p: p.send_signal(signal.SIGCONT); p.terminate()

    # ------------------------------------------------------------ divers
    def _ouvrir(self, c):
        try: Gio.AppInfo.launch_default_for_uri(Gio.File.new_for_path(c).get_uri(), None)
        except GLib.Error: self.message("Aucun logiciel pour ouvrir ce fichier", c)

    def _voir(self, *_):
        if self.dernier: self._ouvrir(self.dernier if os.path.isdir(self.dernier) else os.path.dirname(self.dernier))

    def _aide_filtre(self, n):
        t = subprocess.run(["ffmpeg", "-hide_banner", "-h", f"filter={n}"], capture_output=True, text=True, errors="replace").stdout
        d = Gtk.Dialog(title=f"Paramètres de {n}", transient_for=self, modal=True); d.set_default_size(760, 460); d.add_button("Fermer", 0)
        v = Gtk.TextView(editable=False, monospace=True, left_margin=8); v.get_buffer().set_text(t)
        s = Gtk.ScrolledWindow(); s.add(v); d.get_content_area().pack_start(s, True, True, 0); d.show_all(); d.run(); d.destroy()

    def message(self, titre, texte):
        d = Gtk.MessageDialog(transient_for=self, modal=True, message_type=Gtk.MessageType.WARNING, buttons=Gtk.ButtonsType.CLOSE, text=titre)
        d.format_secondary_text(texte); d.connect("response", lambda d, _: d.destroy()); d.show_all()

    def _touche(self, _, e):
        if e.state & Gdk.ModifierType.CONTROL_MASK and e.keyval == Gdk.KEY_o: self.importer(); return True
        if e.state & Gdk.ModifierType.CONTROL_MASK and e.keyval == Gdk.KEY_f: self.cherche.grab_focus(); return True
        return False

    def _fermer(self, *_):
        if self.en_cours:
            d = Gtk.MessageDialog(transient_for=self, modal=True, message_type=Gtk.MessageType.QUESTION, text="Un traitement est en cours")
            d.format_secondary_text("Fermer maintenant arrête ffmpeg et efface le résultat incomplet.")
            d.add_buttons("Continuer le traitement", 0, "Arrêter et fermer", 1); r = d.run(); d.destroy()
            if r != 1: return True
            self.arreter(); fin = time.time() + 5
            while self.en_cours and time.time() < fin: Gtk.main_iteration_do(False); time.sleep(0.01)
        shutil.rmtree(self.tmp, ignore_errors=True); return False


class Appli(Gtk.Application):
    def __init__(self): super().__init__(application_id="fr.ciel.CocheFFmpeg", flags=Gio.ApplicationFlags.HANDLES_OPEN | Gio.ApplicationFlags.NON_UNIQUE)
    def do_activate(self): Fenetre(self, []).present()
    def do_open(self, fs, *_): Fenetre(self, [f.get_path() for f in fs]).present()


def main():
    GLib.set_prgname(ID); GLib.set_application_name(NOM)
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    return Appli().run(sys.argv)


if __name__ == "__main__":
    sys.exit(main())
FIN_DU_PROGRAMME
chmod +x "$PROG/coche-ffmpeg.py"
cat > "$ICONES/coche-ffmpeg.svg" <<'FIN_ICONE'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="10" width="56" height="44" rx="8" fill="#22543d"/><g fill="#9ae6b4"><rect x="9" y="15" width="5" height="6" rx="1.5"/><rect x="9" y="29" width="5" height="6" rx="1.5"/><rect x="9" y="43" width="5" height="6" rx="1.5"/><rect x="50" y="15" width="5" height="6" rx="1.5"/><rect x="50" y="29" width="5" height="6" rx="1.5"/><rect x="50" y="43" width="5" height="6" rx="1.5"/></g><rect x="19" y="19" width="26" height="26" rx="5" fill="#fff"/><path d="M25 32l5.5 6L40 26" fill="none" stroke="#2f855a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>
FIN_ICONE
cat > "$BIN/coche-ffmpeg" <<'FIN_LANCEUR'
#!/bin/sh
exec /usr/bin/python3 "$HOME/.local/share/coche-ffmpeg/coche-ffmpeg.py" "$@"
FIN_LANCEUR
chmod +x "$BIN/coche-ffmpeg"

echo "3/3  Ajout au menu..."
cat > "$MENU/coche-ffmpeg.desktop" <<FIN_MENU
[Desktop Entry]
Type=Application
Name=Coche FFmpeg
Comment=Convertir et retoucher vidéos et sons en cochant des cases
Exec="$BIN/coche-ffmpeg" %F
Icon=$ICONES/coche-ffmpeg.svg
Terminal=false
Categories=AudioVideo;AudioVideoEditing;GTK;
Keywords=ffmpeg;vidéo;son;convertir;compresser;mp4;mp3;gif;
MimeType=video/mp4;video/x-matroska;video/webm;video/quicktime;video/x-msvideo;video/mpeg;audio/mpeg;audio/x-wav;audio/flac;audio/mp4;audio/ogg;
StartupWMClass=coche-ffmpeg
FIN_MENU
update-desktop-database "$MENU" 2>/dev/null || true

echo
echo "Coche FFmpeg est installé."
echo " - Menu : rubrique Son et vidéo (ou cherche « Coche »)"
echo " - Terminal : ~/.local/bin/coche-ffmpeg"
