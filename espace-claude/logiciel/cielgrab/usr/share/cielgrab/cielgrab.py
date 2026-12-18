#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CielGrab — téléchargeur de vidéos YouTube pour Linux Mint (façon ClipGrab).
Collez le lien, choisissez le format et le dossier, cliquez sur Télécharger.
Moteur : yt-dlp (installé automatiquement dans ~/.local/share/cielgrab/venv).
"""

import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox

APP_NAME = "CielGrab"
APP_VERSION = "1.1"
DATA_DIR = os.path.join(os.path.expanduser("~"), ".local", "share", "cielgrab")
VENV_DIR = os.path.join(DATA_DIR, "venv")
VENV_BIN = os.path.join(VENV_DIR, "bin")
YTDLP = os.path.join(VENV_BIN, "yt-dlp")
PIP = os.path.join(VENV_BIN, "pip")
CONF_DIR = os.path.join(os.path.expanduser("~"), ".config", "cielgrab")
NAV_FILE = os.path.join(CONF_DIR, "navigateur")
NAVIGATEURS = ["firefox", "chrome", "chromium", "brave", "opera", "aucun"]
TMP_DIR = os.path.join(os.path.expanduser("~"), ".cache", "cielgrab", "tmp")
CONF_FILE = os.path.join(CONF_DIR, "config.json")

FORMATS = {
    "Vidéo MP4 – meilleure qualité": [
        "-f", "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b", "--merge-output-format", "mp4"],
    "Vidéo MP4 – 1080p max": [
        "-f", "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
        "--merge-output-format", "mp4"],
    "Vidéo MP4 – 720p max": [
        "-f", "bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]/b",
        "--merge-output-format", "mp4"],
    "Vidéo MP4 – 480p max": [
        "-f", "bv*[height<=480][ext=mp4]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480]/b",
        "--merge-output-format", "mp4"],
    "Audio MP3 (musique)": ["-x", "--audio-format", "mp3", "--audio-quality", "0"],
    "Audio M4A": ["-f", "ba[ext=m4a]/ba", "-x", "--audio-format", "m4a"],
}

URL_RE = re.compile(r"^https?://\S+$")


# ----------------------------------------------------------------- config
def load_conf():
    conf = {"folder": default_folder(), "format": list(FORMATS)[0]}
    try:
        with open(CONF_FILE, encoding="utf-8") as f:
            conf.update(json.load(f))
    except Exception:
        pass
    if not os.path.isdir(conf["folder"]):
        conf["folder"] = default_folder()
    if conf["format"] not in FORMATS:
        conf["format"] = list(FORMATS)[0]
    return conf


def save_conf(conf):
    try:
        os.makedirs(CONF_DIR, exist_ok=True)
        with open(CONF_FILE, "w", encoding="utf-8") as f:
            json.dump(conf, f, ensure_ascii=False, indent=2)
    except Exception:
        pass


def default_folder():
    try:
        out = subprocess.run(["xdg-user-dir", "VIDEOS"], capture_output=True,
                             text=True, timeout=3).stdout.strip()
        if out and os.path.isdir(out) and out != os.path.expanduser("~"):
            return out
    except Exception:
        pass
    for name in ("Vidéos", "Videos", "Téléchargements", "Downloads"):
        p = os.path.join(os.path.expanduser("~"), name)
        if os.path.isdir(p):
            return p
    return os.path.expanduser("~")


def move_unique(src, folder):
    """Déplace le fichier terminé vers le dossier choisi sans écraser l'existant."""
    if not os.path.isfile(src):
        return None
    base, ext = os.path.splitext(os.path.basename(src))
    dst = os.path.join(folder, base + ext)
    n = 2
    while os.path.exists(dst):
        dst = os.path.join(folder, f"{base} ({n}){ext}")
        n += 1
    shutil.move(src, dst)
    return dst


def load_nav():
    try:
        with open(NAV_FILE, encoding="utf-8") as f:
            v = f.read().strip()
            return v if v in NAVIGATEURS else "firefox"
    except Exception:
        return "firefox"


def save_nav(v):
    try:
        os.makedirs(CONF_DIR, exist_ok=True)
        with open(NAV_FILE, "w", encoding="utf-8") as f:
            f.write(v + "\n")
    except Exception:
        pass


def engine_env():
    env = os.environ.copy()
    env["PATH"] = VENV_BIN + os.pathsep + env.get("PATH", "")
    env["PYTHONUNBUFFERED"] = "1"
    return env


# ----------------------------------------------------------------- app
class App:
    def __init__(self, root):
        self.root = root
        self.conf = load_conf()
        self.events = queue.Queue()
        self.jobs = []            # liste de dicts
        self.jobs_lock = threading.Lock()
        self.worker = None
        self.current_proc = None
        self.cancel_current = False
        self.engine_ready = os.path.exists(YTDLP)
        self.busy_engine = False

        root.title(f"{APP_NAME} – téléchargeur de vidéos")
        root.geometry("880x720")
        root.minsize(760, 640)
        try:
            root.iconname(APP_NAME)
            icon = "/usr/share/icons/hicolor/256x256/apps/cielgrab.png"
            if os.path.exists(icon):
                root.iconphoto(True, tk.PhotoImage(file=icon))
        except Exception:
            pass

        self.build_ui()
        self.root.after(100, self.poll_events)
        self.root.protocol("WM_DELETE_WINDOW", self.on_close)

        if not self.engine_ready:
            self.root.after(300, self.install_engine)
        else:
            self.log("Moteur yt-dlp prêt. Collez un lien YouTube pour commencer.")

    # ---------------------------------------------------------- UI
    def build_ui(self):
        style = ttk.Style()
        try:
            style.theme_use("clam")
        except Exception:
            pass
        RED = "#d7263d"
        style.configure("Title.TLabel", font=("Sans", 16, "bold"), foreground=RED)
        style.configure("Big.TButton", font=("Sans", 11, "bold"), padding=8)
        style.configure("Treeview", rowheight=26)
        style.configure("red.Horizontal.TProgressbar", background=RED)

        main = ttk.Frame(self.root, padding=12)
        main.pack(fill="both", expand=True)

        head = ttk.Frame(main)
        head.pack(fill="x")
        ttk.Label(head, text="▶ CielGrab", style="Title.TLabel").pack(side="left")
        ttk.Button(head, text="Mettre à jour le moteur",
                   command=self.update_engine).pack(side="right")

        # Lien
        f1 = ttk.LabelFrame(main, text=" 1. Lien de la vidéo ", padding=8)
        f1.pack(fill="x", pady=(10, 4))
        self.url_var = tk.StringVar()
        self.url_entry = ttk.Entry(f1, textvariable=self.url_var, font=("Sans", 11))
        self.url_entry.pack(side="left", fill="x", expand=True)
        self.url_entry.bind("<Return>", lambda e: self.add_job())
        ttk.Button(f1, text="Coller", command=self.paste).pack(side="left", padx=(6, 0))
        ttk.Button(f1, text="Effacer", command=lambda: self.url_var.set("")).pack(side="left", padx=(6, 0))

        # Format + dossier
        f2 = ttk.LabelFrame(main, text=" 2. Format et dossier d'enregistrement ", padding=8)
        f2.pack(fill="x", pady=4)
        f2.columnconfigure(1, weight=1)
        ttk.Label(f2, text="Format :").grid(row=0, column=0, sticky="w")
        self.fmt_var = tk.StringVar(value=self.conf["format"])
        cb = ttk.Combobox(f2, textvariable=self.fmt_var, values=list(FORMATS),
                          state="readonly", width=34)
        cb.grid(row=0, column=1, sticky="w", padx=6)
        cb.bind("<<ComboboxSelected>>", lambda e: self.remember())
        self.playlist_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(f2, text="Télécharger toute la playlist si le lien en contient une",
                        variable=self.playlist_var).grid(row=0, column=2, sticky="e")

        ttk.Label(f2, text="Connexion :").grid(row=2, column=0, sticky="w", pady=(8, 0))
        self.nav_var = tk.StringVar(value=load_nav())
        nf = ttk.Frame(f2)
        nf.grid(row=2, column=1, columnspan=2, sticky="w", padx=6, pady=(8, 0))
        nb = ttk.Combobox(nf, textvariable=self.nav_var, values=NAVIGATEURS, state="readonly", width=12)
        nb.pack(side="left")
        nb.bind("<<ComboboxSelected>>", lambda e: save_nav(self.nav_var.get()))
        ttk.Label(nf, text="  navigateur où vous êtes connecté à YouTube", foreground="#666").pack(side="left")

        ttk.Label(f2, text="Dossier :").grid(row=1, column=0, sticky="w", pady=(8, 0))
        self.folder_var = tk.StringVar(value=self.conf["folder"])
        ttk.Entry(f2, textvariable=self.folder_var).grid(row=1, column=1, columnspan=1,
                                                         sticky="ew", padx=6, pady=(8, 0))
        bf = ttk.Frame(f2)
        bf.grid(row=1, column=2, sticky="e", pady=(8, 0))
        ttk.Button(bf, text="Parcourir…", command=self.choose_folder).pack(side="left")
        ttk.Button(bf, text="Ouvrir le dossier", command=self.open_folder).pack(side="left", padx=(6, 0))

        # Bouton
        self.dl_btn = ttk.Button(main, text="⬇  3. Télécharger", style="Big.TButton",
                                 command=self.add_job)
        self.dl_btn.pack(fill="x", pady=8)

        # Liste
        f3 = ttk.LabelFrame(main, text=" Téléchargements ", padding=6)
        f3.pack(fill="both", expand=True)
        cols = ("titre", "format", "prog", "etat")
        self.tree = ttk.Treeview(f3, columns=cols, show="headings", height=6)
        for c, t, w in (("titre", "Titre / lien", 380), ("format", "Format", 170),
                        ("prog", "Progression", 110), ("etat", "État", 150)):
            self.tree.heading(c, text=t)
            self.tree.column(c, width=w, anchor="w" if c in ("titre", "etat") else "center")
        self.tree.tag_configure("ok", foreground="#1b7f3b")
        self.tree.tag_configure("err", foreground="#c0392b")
        self.tree.tag_configure("run", foreground="#1f5fbf")
        sb = ttk.Scrollbar(f3, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=sb.set)
        self.tree.pack(side="left", fill="both", expand=True)
        sb.pack(side="left", fill="y")

        bar = ttk.Frame(main)
        bar.pack(fill="x", pady=(6, 0))
        self.prog = ttk.Progressbar(bar, mode="determinate", maximum=100,
                                    style="red.Horizontal.TProgressbar")
        self.prog.pack(side="left", fill="x", expand=True)
        ttk.Button(bar, text="Annuler en cours", command=self.cancel).pack(side="left", padx=6)
        ttk.Button(bar, text="Vider la liste", command=self.clear_done).pack(side="left")

        self.status = tk.StringVar(value="")
        ttk.Label(main, textvariable=self.status, foreground="#555").pack(fill="x", pady=(4, 0))

        # Journal
        self.logbox = tk.Text(main, height=5, font=("Monospace", 9), bg="#f6f6f6",
                              relief="flat", state="disabled", wrap="word")
        self.logbox.pack(fill="x", pady=(4, 0))

    # ---------------------------------------------------------- helpers
    def log(self, msg):
        self.logbox.configure(state="normal")
        self.logbox.insert("end", msg.rstrip() + "\n")
        self.logbox.see("end")
        self.logbox.configure(state="disabled")

    def remember(self):
        self.conf["folder"] = self.folder_var.get()
        self.conf["format"] = self.fmt_var.get()
        save_conf(self.conf)

    def paste(self):
        try:
            txt = self.root.clipboard_get().strip()
            self.url_var.set(txt)
        except tk.TclError:
            pass

    def choose_folder(self):
        d = filedialog.askdirectory(initialdir=self.folder_var.get() or os.path.expanduser("~"),
                                    title="Choisir le dossier d'enregistrement")
        if d:
            self.folder_var.set(d)
            self.remember()

    def open_folder(self):
        d = self.folder_var.get()
        if os.path.isdir(d):
            subprocess.Popen(["xdg-open", d], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    # ---------------------------------------------------------- moteur
    def install_engine(self):
        self.run_engine_task(first=True)

    def update_engine(self):
        if self.busy_engine:
            return
        if self.worker and self.worker.is_alive():
            messagebox.showinfo(APP_NAME, "Attendez la fin des téléchargements en cours.")
            return
        self.run_engine_task(first=not os.path.exists(YTDLP))

    def run_engine_task(self, first):
        self.busy_engine = True
        self.dl_btn.configure(state="disabled")
        self.prog.configure(mode="indeterminate")
        self.prog.start(12)
        self.status.set("Installation du moteur yt-dlp (première utilisation, 1 à 2 minutes)…"
                        if first else "Mise à jour du moteur yt-dlp…")
        threading.Thread(target=self._engine_thread, args=(first,), daemon=True).start()

    def _engine_thread(self, first):
        def run(cmd):
            self.events.put(("log", "$ " + " ".join(cmd)))
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                 text=True, env=engine_env())
            for line in p.stdout:
                line = line.strip()
                if line and not line.startswith("  "):
                    self.events.put(("log", line[:200]))
            return p.wait()

        ok = True
        try:
            os.makedirs(DATA_DIR, exist_ok=True)
            if not os.path.exists(PIP):
                if run([sys.executable, "-m", "venv", VENV_DIR]) != 0:
                    ok = False
                    self.events.put(("log", "ERREUR : impossible de créer l'environnement. "
                                            "Installez le paquet python3-venv : sudo apt install python3-venv"))
            if ok:
                rc = run([PIP, "install", "--upgrade", "--disable-pip-version-check",
                          "yt-dlp[default]", "deno"])
                ok = rc == 0
        except Exception as e:
            ok = False
            self.events.put(("log", f"ERREUR : {e}"))
        self.events.put(("engine_done", ok))

    # ---------------------------------------------------------- file d'attente
    def add_job(self):
        if self.busy_engine:
            messagebox.showinfo(APP_NAME, "Le moteur est en cours d'installation, patientez un instant.")
            return
        if not os.path.exists(YTDLP):
            if messagebox.askyesno(APP_NAME, "Le moteur yt-dlp n'est pas installé. L'installer maintenant ?"):
                self.install_engine()
            return
        url = self.url_var.get().strip()
        if not URL_RE.match(url):
            messagebox.showwarning(APP_NAME, "Collez d'abord un lien valide (commençant par https://).")
            return
        folder = self.folder_var.get().strip()
        if not os.path.isdir(folder):
            try:
                os.makedirs(folder, exist_ok=True)
            except Exception:
                messagebox.showerror(APP_NAME, "Le dossier choisi n'existe pas et n'a pas pu être créé.")
                return
        self.remember()
        fmt = self.fmt_var.get()
        iid = self.tree.insert("", "end", values=(url, fmt, "0 %", "En attente"))
        job = {"id": iid, "url": url, "fmt": fmt, "folder": folder,
               "playlist": self.playlist_var.get(), "nav": self.nav_var.get(), "state": "wait"}
        with self.jobs_lock:
            self.jobs.append(job)
        self.url_var.set("")
        if not (self.worker and self.worker.is_alive()):
            self.worker = threading.Thread(target=self._worker, daemon=True)
            self.worker.start()

    def _next_job(self):
        with self.jobs_lock:
            for j in self.jobs:
                if j["state"] == "wait":
                    j["state"] = "run"
                    return j
        return None

    def _worker(self):
        while True:
            job = self._next_job()
            if not job:
                self.events.put(("idle", None))
                return
            self._download(job)

    def _download(self, job):
        iid = job["id"]
        self.cancel_current = False
        self.events.put(("row", iid, {"etat": "Analyse…", "tag": "run"}))
        work = os.path.join(TMP_DIR, "job%d_%d" % (os.getpid(), id(job)))
        os.makedirs(work, exist_ok=True)
        cmd = [YTDLP, "--newline", "--no-colors", "--ignore-config",
               "-P", work, "-o", "%(title)s.%(ext)s",
               "--progress-template",
               "download:PROG|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s",
               "--print", "before_dl:TITLE|%(title)s",
               "--print", "after_move:FILE|%(filepath)s",
               "--no-simulate"]
        nav = job.get("nav", "aucun")
        if nav and nav != "aucun":
            cmd += ["--cookies-from-browser", nav]
        cmd += [] if job["playlist"] else ["--no-playlist"]
        cmd += FORMATS[job["fmt"]]
        cmd += ["--", job["url"]]

        errors = []
        last_file = None
        nfiles = 0
        try:
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                 text=True, env=engine_env(), start_new_session=True)
            self.current_proc = p
            for line in p.stdout:
                line = line.rstrip()
                if line.startswith("PROG|"):
                    parts = line.split("|")
                    pct = parts[1].strip() if len(parts) > 1 else ""
                    speed = parts[2].strip() if len(parts) > 2 else ""
                    eta = parts[3].strip() if len(parts) > 3 else ""
                    try:
                        val = float(pct.replace("%", ""))
                    except ValueError:
                        val = None
                    self.events.put(("row", iid, {"prog": pct, "etat": "Téléchargement…", "tag": "run"}))
                    self.events.put(("progress", val, f"{pct}  –  {speed}  –  reste {eta}"))
                elif line.startswith("TITLE|"):
                    self.events.put(("row", iid, {"titre": line[6:]}))
                elif line.startswith("FILE|"):
                    moved = move_unique(line[5:], job["folder"])
                    if moved:
                        last_file = moved
                        nfiles += 1
                elif "[Merger]" in line or "[ExtractAudio]" in line or "[VideoConvertor]" in line:
                    self.events.put(("row", iid, {"etat": "Conversion…", "prog": "100 %"}))
                elif line.startswith("ERROR"):
                    errors.append(line)
                    self.events.put(("log", line))
                elif line.startswith("WARNING"):
                    self.events.put(("log", line[:220]))
            rc = p.wait()
        except Exception as e:
            rc = -1
            errors.append(str(e))
        self.current_proc = None
        shutil.rmtree(work, ignore_errors=True)

        if self.cancel_current:
            job["state"] = "cancel"
            self.events.put(("row", iid, {"etat": "Annulé", "tag": "err"}))
        elif rc == 0:
            job["state"] = "ok"
            msg = "Terminé ✔" if nfiles <= 1 else f"Terminé ✔ ({nfiles} fichiers)"
            self.events.put(("row", iid, {"etat": msg, "prog": "100 %", "tag": "ok"}))
            if last_file:
                self.events.put(("log", "Enregistré : " + last_file))
        else:
            job["state"] = "err"
            self.events.put(("row", iid, {"etat": "Erreur ✖", "tag": "err"}))
            hint = ""
            joined = " ".join(errors)
            if "Sign in" in joined or "confirm you" in joined:
                hint = (" : YouTube demande une connexion. Choisissez dans « Connexion » le navigateur "
                        "où vous êtes connecté à YouTube, ou réessayez plus tard")
            elif "cookie" in joined.lower() and "browser" in joined.lower():
                hint = " : cookies du navigateur illisibles — choisissez un autre navigateur dans « Connexion »"
            elif "Unsupported URL" in joined:
                hint = " (lien non reconnu)"
            else:
                hint = " — essayez « Mettre à jour le moteur »"
            self.events.put(("log", "Échec du téléchargement" + hint))

    def cancel(self):
        p = self.current_proc
        if p and p.poll() is None:
            self.cancel_current = True
            try:
                os.killpg(p.pid, 15)
            except Exception:
                p.terminate()

    def clear_done(self):
        with self.jobs_lock:
            keep = []
            for j in self.jobs:
                if j["state"] in ("ok", "err", "cancel"):
                    self.tree.delete(j["id"])
                else:
                    keep.append(j)
            self.jobs = keep

    # ---------------------------------------------------------- évènements
    def poll_events(self):
        try:
            while True:
                ev = self.events.get_nowait()
                kind = ev[0]
                if kind == "log":
                    self.log(ev[1])
                elif kind == "row":
                    iid, upd = ev[1], ev[2]
                    if self.tree.exists(iid):
                        vals = list(self.tree.item(iid, "values"))
                        keys = ("titre", "format", "prog", "etat")
                        for k, v in upd.items():
                            if k in keys:
                                vals[keys.index(k)] = v
                        self.tree.item(iid, values=vals)
                        if "tag" in upd:
                            self.tree.item(iid, tags=(upd["tag"],))
                elif kind == "progress":
                    val, txt = ev[1], ev[2]
                    if val is not None:
                        self.prog.configure(mode="determinate", value=val)
                    self.status.set(txt)
                elif kind == "idle":
                    self.prog.configure(value=0)
                    self.status.set("Tous les téléchargements sont terminés.")
                elif kind == "engine_done":
                    ok = ev[1]
                    self.busy_engine = False
                    self.prog.stop()
                    self.prog.configure(mode="determinate", value=0)
                    self.dl_btn.configure(state="normal")
                    self.engine_ready = os.path.exists(YTDLP)
                    if ok:
                        ver = ""
                        try:
                            ver = subprocess.run([YTDLP, "--version"], capture_output=True,
                                                 text=True, timeout=20).stdout.strip()
                        except Exception:
                            pass
                        self.status.set(f"Moteur prêt (yt-dlp {ver}).")
                        self.log(f"Moteur prêt : yt-dlp {ver}")
                    else:
                        self.status.set("Échec de l'installation du moteur — vérifiez la connexion Internet.")
        except queue.Empty:
            pass
        self.root.after(100, self.poll_events)

    def on_close(self):
        if self.worker and self.worker.is_alive():
            if not messagebox.askyesno(APP_NAME, "Des téléchargements sont en cours. Quitter quand même ?"):
                return
            with self.jobs_lock:
                for j in self.jobs:
                    if j["state"] == "wait":
                        j["state"] = "cancel"
            self.cancel()
        self.root.destroy()


def main():
    if "--version" in sys.argv:
        print(f"{APP_NAME} {APP_VERSION}")
        return
    root = tk.Tk()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
