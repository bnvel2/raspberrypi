# CielGrab 1.0

Téléchargeur de vidéos YouTube pour Linux Mint 22 (façon ClipGrab) : coller le lien, choisir le format (MP4 1080p/720p/480p/meilleure qualité, MP3, M4A) et le dossier, puis Télécharger.

- Paquet : `../cielgrab_1.0_all.deb` (dépendances : python3-tk, python3-venv, ffmpeg)
- Code : `usr/share/cielgrab/cielgrab.py` (Python 3 + Tkinter)
- `installer-abonnement.sh` : abonnement automatique à une chaîne (timer systemd utilisateur, toutes les heures).
- Moteur yt-dlp (+ deno) installé automatiquement au premier lancement dans `~/.local/share/cielgrab/venv` ; bouton « Mettre à jour le moteur ».
- Reconstruire le paquet : `dpkg-deb --root-owner-group --build . cielgrab_1.0_all.deb` depuis ce dossier.
