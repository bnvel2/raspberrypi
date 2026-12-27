#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ecran-rec : enregistreur d'écran léger (Windows et Linux)

  Ctrl+Alt+R  -> démarre l'enregistrement (bip aigu)
  Ctrl+Alt+S  -> arrête l'enregistrement  (bip grave)
  Ctrl+Alt+Q  -> quitte ecran-rec

Les réglages (images par seconde, dossier, son) sont dans config.ini.
"""

import configparser
import datetime
import io
import math
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import threading
import wave

WINDOWS = platform.system() == "Windows"
ICI = os.path.dirname(os.path.abspath(__file__))

# Modules fournis dans le zip (pynput, six, ffmpeg) : aucun téléchargement nécessaire
if WINDOWS:
    sys.path.insert(0, os.path.join(ICI, "lib_windows"))


def _installer_modules():
    """Installe pynput (et imageio-ffmpeg sous Windows) dans CE Python."""
    paquets = ["pynput"] + (["imageio-ffmpeg"] if platform.system() == "Windows" else [])
    print("Installation des modules manquants :", ", ".join(paquets), "...")
    print("Python utilisé :", sys.executable)
    base = [sys.executable, "-m", "pip", "install", "--user"] + paquets
    for cmd in (base, base + ["--break-system-packages"]):
        if subprocess.call(cmd) == 0:
            return True
    return False


try:
    from pynput import keyboard
except ImportError:
    if _installer_modules():
        import site, importlib
        try:
            site.addsitedir(site.getusersitepackages())
        except Exception:
            pass
        importlib.invalidate_caches()
    try:
        from pynput import keyboard
    except ImportError:
        print("ERREUR : impossible d'installer 'pynput'.")
        print("Python utilisé :", sys.executable)
        print("Essaie dans une invite de commandes :")
        print(f'  "{sys.executable}" -m pip install pynput imageio-ffmpeg')
        input("Appuie sur Entrée pour fermer...")
        sys.exit(1)

CONFIG = os.path.join(ICI, "config.ini")


# ------------------------------------------------------------------ réglages
def lire_config():
    cfg = configparser.ConfigParser()
    cfg.read(CONFIG, encoding="utf-8")
    s = cfg["ecran-rec"] if cfg.has_section("ecran-rec") else {}
    fps = int(s.get("images_par_seconde", "15") or 15)
    dossier = (s.get("dossier", "") or "").strip()
    if not dossier:
        dossier = os.path.join(os.path.expanduser("~"), "Videos" if WINDOWS else "Vidéos", "ecran-rec")
        if not WINDOWS and not os.path.isdir(os.path.dirname(dossier)):
            dossier = os.path.join(os.path.expanduser("~"), "Videos", "ecran-rec")
    son = (s.get("son", "oui") or "oui").strip().lower() in ("oui", "yes", "1", "true")
    micro_windows = (s.get("peripherique_audio_windows", "auto") or "auto").strip()
    qualite = int(s.get("qualite", "28") or 28)
    fmt = (s.get("format", "mkv") or "mkv").strip().lower().lstrip(".")
    if fmt not in ("mkv", "mp4"):
        fmt = "mkv"
    return fps, os.path.expanduser(dossier), son, micro_windows, qualite, fmt


def trouver_ffmpeg():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    for essai in range(2):
        try:
            import imageio_ffmpeg
            return imageio_ffmpeg.get_ffmpeg_exe()
        except ImportError:
            if essai == 0:
                subprocess.call([sys.executable, "-m", "pip", "install", "--user", "imageio-ffmpeg"])
                import importlib
                importlib.invalidate_caches()
        except Exception:
            return None
    return None


# ------------------------------------------------------------------ bips
def _wav_bip(freq, duree):
    taux = 44100
    n = int(taux * duree)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(taux)
        donnees = bytearray()
        for i in range(n):
            env = min(1.0, i / 400, (n - i) / 400)  # évite les clics
            donnees += struct.pack("<h", int(12000 * env * math.sin(2 * math.pi * freq * i / taux)))
        w.writeframes(bytes(donnees))
    return buf.getvalue()


def bip(freq, duree):
    def jouer():
        try:
            if WINDOWS:
                import winsound
                winsound.Beep(freq, int(duree * 1000))
                return
            data = _wav_bip(freq, duree)
            for lecteur in (["paplay"], ["aplay", "-q"], ["pw-play", "-"]):
                if shutil.which(lecteur[0]):
                    subprocess.run(lecteur, input=data, stdout=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL)
                    return
            print("\a", end="", flush=True)
        except Exception:
            print("\a", end="", flush=True)
    threading.Thread(target=jouer, daemon=True).start()


def bip_aigu():
    bip(1800, 0.20)


def bip_grave():
    bip(400, 0.45)


# ------------------------------------------------------------------ capture
def taille_ecran_linux():
    try:
        sortie = subprocess.run(["xdpyinfo"], capture_output=True, text=True).stdout
        m = re.search(r"dimensions:\s+(\d+)x(\d+)", sortie)
        if m:
            return f"{m.group(1)}x{m.group(2)}"
    except Exception:
        pass
    try:
        sortie = subprocess.run(["xrandr"], capture_output=True, text=True).stdout
        m = re.search(r"current (\d+) x (\d+)", sortie)
        if m:
            return f"{m.group(1)}x{m.group(2)}"
    except Exception:
        pass
    return None


def source_son_linux():
    try:
        sortie = subprocess.run(["pactl", "info"], capture_output=True, text=True).stdout
        m = re.search(r"(?:Default Sink|Destination par défaut)\s*:\s*(\S+)", sortie)
        if m:
            return m.group(1) + ".monitor"   # ce que l'on entend dans les haut-parleurs
    except Exception:
        pass
    return "default"


MOTS_SON_PC = ("mixage stéréo", "mixage stereo", "stereo mix", "what u hear", "wave out",
               "loopback", "cable output")


def peripheriques_audio_windows(ffmpeg):
    """Liste [(nom, nom_technique)] des entrées audio vues par Windows (DirectShow)."""
    r = subprocess.run([ffmpeg, "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"],
                       capture_output=True, encoding="utf-8", errors="replace",
                       creationflags=0x08000000 if WINDOWS else 0)
    liste, dernier = [], None
    for ligne in r.stderr.splitlines():
        m = re.search(r'"([^"]+)"\s*\(audio\)', ligne)
        if m:
            dernier = [m.group(1), None]
            liste.append(dernier)
            continue
        m = re.search(r'Alternative name\s+"([^"]+)"', ligne)
        if m and dernier is not None and dernier[1] is None:
            dernier[1] = m.group(1)
        elif '(video)' in ligne:
            dernier = None
    return [(n, a) for n, a in liste]


def choisir_audio_windows(ffmpeg, choix):
    """Renvoie (spécification ffmpeg, nom lisible) ou (None, raison)."""
    try:
        appareils = peripheriques_audio_windows(ffmpeg)
    except Exception as e:
        return None, f"lecture des périphériques impossible ({e})"
    if not appareils:
        return None, "aucune entrée audio trouvée"
    c = (choix or "auto").strip().lower()
    retenu = None
    if c in ("auto", "", "mixage", "pc"):
        for mot in MOTS_SON_PC:
            retenu = next((a for a in appareils if mot in a[0].lower()), None)
            if retenu:
                break
        if not retenu:
            return None, ("« Mixage stéréo » est introuvable ou désactivé. "
                          "Lis le LISEZMOI pour l'activer, ou mets peripherique_audio_windows = micro")
    elif c == "micro":
        retenu = next((a for a in appareils if "micro" in a[0].lower()), appareils[0])
    else:
        retenu = next((a for a in appareils if c in a[0].lower()), None)
        if not retenu:
            return None, f"périphérique « {choix} » introuvable"
    nom, technique = retenu
    return f"audio={technique or nom}", nom


SON_PC = os.path.join(ICI, "lib_windows", "son_pc.exe")
SANS_FENETRE = 0x08000000


def preparer_son_pc():
    """Capture directe de la sortie des haut-parleurs (WASAPI loopback).
    Renvoie (arguments ffmpeg, port, nom lisible) ou (None, None, raison)."""
    if not os.path.isfile(SON_PC):
        return None, None, "son_pc.exe absent"
    try:
        r = subprocess.run([SON_PC, "--format"], capture_output=True, text=True,
                           timeout=10, creationflags=SANS_FENETRE)
        fmt, taux, canaux = r.stdout.split()
    except Exception as e:
        err = (r.stderr.strip() if 'r' in locals() else str(e))
        return None, None, f"son du PC indisponible ({err})"
    import socket
    with socket.socket() as so:
        so.bind(("127.0.0.1", 0))
        port = so.getsockname()[1]
    args = ["-thread_queue_size", "4096", "-f", fmt, "-ar", taux, "-ac", canaux,
            "-i", f"tcp://127.0.0.1:{port}?listen=1&listen_timeout=15000"]
    return args, port, f"son du PC (haut-parleurs, {int(taux)//1000} kHz)"


def commande_ffmpeg(ffmpeg, fps, son, micro_windows, qualite, fichier):
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y"]
    if WINDOWS:
        cmd += ["-thread_queue_size", "1024", "-f", "gdigrab", "-framerate", str(fps),
                "-draw_mouse", "1", "-i", "desktop"]
        if son and micro_windows:   # ici micro_windows = arguments d'entrée audio déjà prêts
            cmd += micro_windows
    else:
        affichage = os.environ.get("DISPLAY", ":0")
        cmd += ["-f", "x11grab", "-framerate", str(fps), "-draw_mouse", "1"]
        taille = taille_ecran_linux()
        if taille:
            cmd += ["-video_size", taille]
        cmd += ["-i", affichage]
        if son:
            cmd += ["-thread_queue_size", "1024", "-f", "pulse", "-i", source_son_linux()]
    cmd += [
        "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", str(qualite),
        "-pix_fmt", "yuv420p", "-r", str(fps),
        "-threads", "2",
    ]
    if son and (micro_windows or not WINDOWS):
        cmd += ["-c:a", "aac", "-b:a", "128k", "-ac", "2"]
    # Image clé toutes les 2 s et écriture immédiate : le fichier reste lisible
    # jusqu'à la dernière seconde, même si l'arrêt est brutal
    cmd += ["-g", str(fps * 2), "-flush_packets", "1"]
    if fichier.endswith(".mp4"):
        cmd += ["-movflags", "+frag_keyframe+empty_moov+default_base_moof"]
    cmd += [fichier]
    return cmd


class Enregistreur:
    def __init__(self):
        self.proc = None
        self.fichier = None
        self.verrou = threading.Lock()

    def demarrer(self):
        with self.verrou:
            if self.proc and self.proc.poll() is None:
                print("  (un enregistrement est déjà en cours)")
                return
            fps, dossier, son, micro, qualite, fmt = lire_config()
            ffmpeg = trouver_ffmpeg()
            if not ffmpeg:
                print("ERREUR : ffmpeg introuvable. Relance le script d'installation.")
                return
            os.makedirs(dossier, exist_ok=True)
            nom = datetime.datetime.now().strftime("ecran-rec_%Y-%m-%d_%H-%M-%S.") + fmt
            self.fichier = os.path.join(dossier, nom)
            info_son = "non (désactivé dans config.ini)"
            port_son = None
            if son and WINDOWS:
                choix = (micro or "auto").strip().lower()
                args = None
                if choix in ("auto", "", "pc"):
                    args, port_son, info_son = preparer_son_pc()
                if args is None:
                    spec, nom_son = choisir_audio_windows(ffmpeg, "auto" if choix == "pc" else choix)
                    if spec:
                        args = ["-thread_queue_size", "1024", "-f", "dshow",
                                "-audio_buffer_size", "50", "-i", spec]
                        info_son = nom_son
                    else:
                        info_son = "NON - " + (info_son if choix in ("auto", "", "pc") else nom_son)
                if args:
                    micro = args
                else:
                    son = False
            elif son:
                info_son = source_son_linux()
            cmd = commande_ffmpeg(ffmpeg, fps, son, micro, qualite, self.fichier)
            options = {}
            if WINDOWS:
                options["creationflags"] = 0x08000000  # pas de fenêtre noire pour ffmpeg
            self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, **options)
            self.proc_son = None
            if port_son:
                self.proc_son = subprocess.Popen([SON_PC, "127.0.0.1", str(port_son)],
                                                 creationflags=SANS_FENETRE)
            bip_aigu()
            print(f"● ENREGISTREMENT démarré ({fps} images/s) -> {self.fichier}")
            print(f"  Son : {info_son}")

    def arreter(self, avec_bip=True):
        with self.verrou:
            if not self.proc or self.proc.poll() is not None:
                if avec_bip:
                    print("  (aucun enregistrement en cours)")
                return
            print("  Finalisation de la vidéo, patiente...")
            try:
                self.proc.stdin.write(b"q")   # arrêt propre demandé à ffmpeg
                self.proc.stdin.flush()
                self.proc.stdin.close()
            except Exception:
                pass
            try:
                self.proc.wait(timeout=600)    # on laisse ffmpeg finir, même long
            except Exception:
                self.proc.terminate()
            self.proc = None
            ps = getattr(self, "proc_son", None)
            if ps and ps.poll() is None:
                try:
                    ps.wait(timeout=3)
                except Exception:
                    ps.kill()
            self.proc_son = None
            if avec_bip:
                bip_grave()
            print(f"■ ENREGISTREMENT arrêté. Vidéo : {self.fichier}")


def lister_sons():
    ffmpeg = trouver_ffmpeg()
    if not ffmpeg:
        print("ffmpeg introuvable."); return
    if WINDOWS:
        r = subprocess.run([ffmpeg, "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"],
                           capture_output=True, text=True, errors="replace")
        appareils = peripheriques_audio_windows(ffmpeg)
        print("Entrées audio trouvées :" if appareils else r.stderr)
        for n, _ in appareils:
            print("  ", n)
        _, choisi = choisir_audio_windows(ffmpeg, lire_config()[3])
        print("\nChoix actuel d'ecran-rec :", choisi)
    else:
        print("Source utilisée sous Linux :", source_son_linux())


def main():
    if "--lister-sons" in sys.argv:
        lister_sons()
        return
    fps, dossier, son, micro, _, fmt = lire_config()
    print("=" * 60)
    print(" ecran-rec - enregistreur d'écran")
    print("=" * 60)
    print(f" Images par seconde : {fps}")
    print(f" Dossier des vidéos : {dossier}")
    print(f" Son                : {'oui' if son else 'non'}")
    print(f" Format             : {fmt}")
    print(" Ctrl+Alt+R = démarrer   Ctrl+Alt+S = arrêter   Ctrl+Alt+Q = quitter")
    print("=" * 60)
    if not trouver_ffmpeg():
        print("ATTENTION : ffmpeg introuvable, lance le script d'installation.")

    rec = Enregistreur()
    fin = threading.Event()

    def quitter():
        rec.arreter(avec_bip=False)
        print("Au revoir.")
        fin.set()
        ecouteur.stop()

    # Détection maison des raccourcis : fiable sur clavier AZERTY, Windows et Linux
    lettres = {"r": rec.demarrer, "s": rec.arreter, "q": quitter}
    codes = {0x52: "r", 0x72: "r", 0x53: "s", 0x73: "s", 0x51: "q", 0x71: "q"}
    ctrl_codes = {"\x12": "r", "\x13": "s", "\x11": "q"}
    CTRL = {keyboard.Key.ctrl, keyboard.Key.ctrl_l, keyboard.Key.ctrl_r}
    ALT = {keyboard.Key.alt, keyboard.Key.alt_l, keyboard.Key.alt_r,
           getattr(keyboard.Key, "alt_gr", keyboard.Key.alt_r)}
    tenues = set()

    def lettre_de(touche):
        c = getattr(touche, "char", None)
        if c:
            if c in ctrl_codes:
                return ctrl_codes[c]
            if c.lower() in lettres:
                return c.lower()
        return codes.get(getattr(touche, "vk", None))

    def appui(touche):
        if touche in CTRL:
            tenues.add("ctrl"); return
        if touche in ALT:
            tenues.add("alt")
            if WINDOWS and touche == getattr(keyboard.Key, "alt_gr", None):
                tenues.add("ctrl")   # AltGr = Ctrl+Alt sous Windows
            return
        if {"ctrl", "alt"} <= tenues:
            l = lettre_de(touche)
            if l == "q":
                quitter()
            elif l:
                threading.Thread(target=lettres[l], daemon=True).start()

    def relache(touche):
        if touche in CTRL:
            tenues.discard("ctrl")
        elif touche in ALT:
            tenues.discard("alt")
            if WINDOWS and touche == getattr(keyboard.Key, "alt_gr", None):
                tenues.discard("ctrl")

    ecouteur = keyboard.Listener(on_press=appui, on_release=relache)
    ecouteur.start()
    try:
        while not fin.is_set():
            fin.wait(0.5)
    except KeyboardInterrupt:
        quitter()


if __name__ == "__main__":
    main()
