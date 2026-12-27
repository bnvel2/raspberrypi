# Espace Claude

Travaux réalisés avec Claude pour le bac pro CIEL.

Page d'accueil : `index.html`, à trois onglets (Simulateur, Logiciel, Home Assistant).
Pour la consulter en ligne : activer GitHub Pages sur la branche `main`, puis ouvrir `/espace-claude/`.

## simulateur/

TP Cisco Packet Tracer (pages web), calculatrice IPv4, calculateur d'énergie et simulateur réseau dans le navigateur.
Les énoncés élèves et corrigés enseignant sont dans `simulateur/docs/`.

## logiciel/

| Logiciel | Téléchargement | Code source |
|---|---|---|
| CyberNAS — jeu de cybersécurité façon PIX, à installer sur le NAS | `CyberNAS-windows.zip`, `CyberNAS.exe`, `CyberNAS-linux.tar.gz` | `cybernas/` |
| SimRéseau Serveur V2 — simulateur réseau avec DHCP, DNS et Web | `SimreseauServeurV2.zip`, `SimreseauServeurV2.exe` | — |
| ciel-scan — scanner réseau + vulnérabilités des ports ouverts | v2 Windows : `ciel-scanv2.zip`, `ciel-scanv2.exe` ; v3 Linux avec interface graphique : `installer-ciel-scan.sh` | `ciel-scan/` |
| Scanner Réseau Total v2 — inventaire du réseau, impression et PDF (Linux) | `installer-scanner-reseau-total.sh` | `scanner-reseau-total/` |
| Bastion — pare-feu personnel Windows / Linux | `bastion-windows.zip`, `bastion-linux.zip`, `installer-bastion.sh` (Linux, icône sur le bureau) | `bastion-pare-feu/` |
| ProtoLab v4 — atelier d'électronique façon Fritzing + Arduino | `protolabv4.zip` (Windows), `protolabv4-linux.zip` | `protolab/` |
| SD Rescue — effacement, test et formatage de cartes SD | `sd-rescue.zip` | `sd-rescue/` |
| CielGrab — téléchargeur de vidéos YouTube (Linux) | `cielgrab_1.1_all.deb`, `cielgrab-abonnement.sh` | `cielgrab/` |
| FFmpeg — convertisseur vidéo/audio (logiciel tiers, GPL, build BtbN) | `ffmpeg-win64.zip` | ffmpeg.org |
| Coche FFmpeg 1.1 — interface à cocher pour ffmpeg | `CocheFFmpeg-Windows.zip`, `installer-coche-ffmpeg.sh` et `coche-ffmpeg.deb` (Linux) | `coche-ffmpeg/` |
| Réduction de vidéos en 720p (script PowerShell, utilise FFmpeg) | `reduire-videos-noel.ps1` | — |

Les anciennes versions (ciel-scan.exe, SimreseauV4.exe) ont été retirées ; elles restent dans l'historique Git.

WordCraft, GridCraft et DeckCraft (projet ArtCraft, logiciels tiers) ne sont plus stockés ici : la page renvoie vers leurs pages officielles
(github.com/storytold/wordcraft, gridcraft, deckcraft).
