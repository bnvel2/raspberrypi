#!/usr/bin/python3
# -*- coding: utf-8 -*-
"""Place disque : widget de bureau (place du disque par catégorie + mémoire vive)."""
import json, os, shutil, subprocess, sys, threading
import gi
gi.require_version("Gtk", "3.0"); gi.require_version("Gdk", "3.0")
from gi.repository import Gtk, Gdk, GLib, Gio, Pango

MAISON = os.path.expanduser("~")
REGLAGES = os.path.join(GLib.get_user_config_dir(), "place-disque.json")
RESCAN = 30 * 60            # nouvelle analyse des dossiers toutes les 30 minutes
D = GLib.UserDirectory


def dossier(quoi, defaut):
    d = GLib.get_user_special_dir(quoi)
    return d if d and os.path.realpath(d) != os.path.realpath(MAISON) else os.path.join(MAISON, defaut)


# (nom, couleur, dossiers) ; l'ordre compte : un fichier n'est compté qu'une fois
CATEGORIES = [
    ("Applications", "#8b5cf6", ["/usr", "/opt", "/var/lib/flatpak", "/var/lib/snapd",
                                 os.path.join(MAISON, ".local/share/flatpak"), os.path.join(MAISON, "snap")]),
    ("Téléchargements", "#f59e0b", [dossier(D.DIRECTORY_DOWNLOAD, "Téléchargements")]),
    ("Vidéos", "#ef4444", [dossier(D.DIRECTORY_VIDEOS, "Vidéos")]),
    ("Images", "#10b981", [dossier(D.DIRECTORY_PICTURES, "Images")]),
    ("Musique", "#ec4899", [dossier(D.DIRECTORY_MUSIC, "Musique")]),
    ("Documents", "#3b82f6", [dossier(D.DIRECTORY_DOCUMENTS, "Documents")]),
    ("Corbeille", "#a3a3a3", [os.path.join(MAISON, ".local/share/Trash")]),
    ("Autres données perso", "#14b8a6", [MAISON]),
]
SYSTEME = ("Système et divers", "#64748b")

CSS = b"""
.pd { background-color: rgba(22,27,38,0.94); border-radius: 14px; }
.pd label { color: #e6eaf2; font-size: 13px; text-shadow: none; }
.pd { padding: 16px; }
window.plein { background-color: #161b26; }
window.plein .pd { border-radius: 0; background-color: #161b26; }
.pd .titre { font-weight: bold; font-size: 14px; }
.pd .gros { font-weight: bold; font-size: 22px; }
.pd .doux { color: #9aa6bd; font-size: 12px; }
.pd .alerte { color: #ff8a80; }
.pd button { background: transparent; border: none; box-shadow: none; padding: 2px 6px; min-height: 22px; color: #e6eaf2; }
.pd button:hover { background-color: rgba(255,255,255,0.10); border-radius: 7px; }
"""


def disque(n):
    for u, d in (("To", 1e12), ("Go", 1e9), ("Mo", 1e6)):
        if n >= d:
            v = n / d
            return (f"{v:.0f}" if v >= 100 or u == "Mo" else f"{v:.1f}").replace(".", ",") + " " + u
    return "moins de 1 Mo" if n > 0 else "0"


def memoire(n):
    return f"{n / 2**30:.1f}".replace(".", ",") + " Go"


def lire_memoire():
    m = {}
    with open("/proc/meminfo") as f:
        for l in f:
            k, v = l.split(":", 1)
            m[k] = int(v.split()[0]) * 1024
    return m["MemTotal"], m.get("MemAvailable", m["MemFree"])


def mesurer():
    """Taille de chaque catégorie, sans compter deux fois le même fichier."""
    chemins, vus = [], set()
    for i, (_, _, ds) in enumerate(CATEGORIES):
        for d in ds:
            r = os.path.realpath(d)
            if os.path.isdir(r) and r not in vus:
                vus.add(r); chemins.append((i, r))
    cmd = ["du", "-sx", "-B1", "-0", "--"] + [c for _, c in chemins]
    if shutil.which("ionice"):
        cmd = ["ionice", "-c3"] + cmd
    r = subprocess.run(["nice", "-n19"] + cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    tailles = {}
    for l in r.stdout.decode("utf-8", "surrogateescape").split("\0"):
        if "\t" in l:
            t, c = l.split("\t", 1); tailles[c] = int(t)
    racine = os.stat("/").st_dev
    totaux, sur_racine = [0] * len(CATEGORIES), 0
    for i, c in chemins:
        t = tailles.get(c, 0); totaux[i] += t
        if os.stat(c).st_dev == racine:
            sur_racine += t
    return totaux, sur_racine


def grosses_applications():
    """Applications installées (celles qui ont une entrée de menu), par taille."""
    env = dict(os.environ, LC_ALL="C.UTF-8")
    lire = lambda c: subprocess.run(c, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, text=True, errors="replace").stdout
    res = {}
    if shutil.which("dpkg-query"):
        avec_menu = set()
        for l in lire(["dpkg-query", "-S", "/usr/share/applications/*.desktop"]).splitlines():
            if ": " in l:
                avec_menu.update(p.split(":")[0].strip() for p in l.split(": ", 1)[0].split(","))
        for l in lire(["dpkg-query", "-W", "-f", "${Package}\t${Installed-Size}\t${db:Status-Status}\n"]).splitlines():
            p, t, etat = (l.split("\t") + ["", ""])[:3]
            if etat != "installed" or not t.isdigit():
                continue
            nom = "libreoffice" if p.startswith("libreoffice") else p
            if p in avec_menu or nom == "libreoffice":
                res[nom] = res.get(nom, 0) + int(t) * 1024
    if shutil.which("flatpak"):
        unites = {"kB": 1e3, "KB": 1e3, "MB": 1e6, "GB": 1e9}
        for l in lire(["flatpak", "list", "--app", "--columns=name,size"]).splitlines():
            if "\t" in l:
                nom, t = l.rsplit("\t", 1); t = t.replace("\xa0", " ").split()
                try:
                    res[nom + " (Flatpak)"] = float(t[0].replace(",", ".")) * unites.get(t[1], 1)
                except (ValueError, IndexError):
                    pass
    return sorted(res.items(), key=lambda x: -x[1])[:20]


def couleur(cr, hexa):
    cr.set_source_rgb(*(int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)))


class Barre(Gtk.DrawingArea):
    """Barre arrondie composée de plusieurs parts [(valeur, couleur)]."""
    def __init__(self, h):
        super().__init__(); self.parts, self.total = [], 1
        self.set_size_request(-1, h); self.connect("draw", self.dessine)

    def regler(self, parts, total):
        self.parts, self.total = parts, max(total, 1); self.queue_draw()

    def dessine(self, _w, cr):
        l, h = self.get_allocated_width(), self.get_allocated_height(); r = h / 2
        cr.arc(r, r, r, 1.5708, 4.7124); cr.arc(l - r, r, r, 4.7124, 7.854); cr.close_path(); cr.clip()
        couleur(cr, "#343d50"); cr.paint(); x = 0
        for v, c in self.parts:
            w = l * v / self.total; couleur(cr, c); cr.rectangle(x, 0, w, h); cr.fill(); x += w


def etiquette(texte="", classe=None, x=0.0):
    e = Gtk.Label(label=texte, xalign=x)
    if classe:
        e.get_style_context().add_class(classe)
    return e


class Widget(Gtk.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="Place disque")
        self.totaux, self.sur_racine, self.occupe = None, 0, False
        self.set_default_size(340, -1); self.set_resizable(False); self.set_decorated(False)
        self.set_type_hint(Gdk.WindowTypeHint.UTILITY)
        self.set_skip_taskbar_hint(True); self.set_skip_pager_hint(True)
        self.set_keep_below(True); self.stick()
        v = self.get_screen().get_rgba_visual()
        if v and self.get_screen().is_composited():
            self.set_visual(v); self.set_app_paintable(True)
        else:
            self.get_style_context().add_class("plein")

        b = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=7, margin=0)
        b.get_style_context().add_class("pd")
        prise = Gtk.EventBox(visible_window=False); prise.add(b); self.add(prise)
        prise.connect("button-press-event", self.clic)

        haut = Gtk.Box(spacing=4)
        haut.pack_start(etiquette("Disque dur", "titre"), True, True, 0)
        self.actu = Gtk.Button(label="⟳"); self.actu.set_tooltip_text("Recalculer maintenant"); self.actu.connect("clicked", lambda *_: self.analyser())
        fermer = Gtk.Button(label="✕"); fermer.set_tooltip_text("Fermer le widget"); fermer.connect("clicked", lambda *_: self.close())
        haut.pack_start(self.actu, False, False, 0); haut.pack_start(fermer, False, False, 0)
        b.pack_start(haut, False, False, 0)
        self.libre = etiquette("", "gros"); self.detail = etiquette("", "doux"); self.barre = Barre(14)
        for w in (self.libre, self.detail, self.barre):
            b.pack_start(w, False, False, 0)

        self.lignes = {}
        for nom, coul, ds in CATEGORIES + [SYSTEME + ([],)]:
            ligne = Gtk.Box(spacing=8)
            puce = Gtk.DrawingArea(); puce.set_size_request(10, 10); puce.set_valign(Gtk.Align.CENTER)
            puce.connect("draw", lambda w, cr, c=coul: (couleur(cr, c), cr.arc(5, 5, 5, 0, 6.2832), cr.fill()) and None)
            taille = etiquette("…", None, 1.0)
            ligne.pack_start(puce, False, False, 0); ligne.pack_start(etiquette(nom), True, True, 0); ligne.pack_start(taille, False, False, 0)
            self.lignes[nom] = taille
            if ds:
                bt = Gtk.Button(); bt.add(ligne)
                if nom == "Applications":
                    bt.set_tooltip_text("Voir les plus grosses applications"); bt.connect("clicked", self.applications)
                else:
                    cible = "trash:///" if nom == "Corbeille" else GLib.filename_to_uri(ds[0], None)
                    bt.set_tooltip_text("Ouvrir ce dossier"); bt.connect("clicked", lambda _b, u=cible: self.ouvrir(u))
                b.pack_start(bt, False, False, 0)
                if nom == "Applications":
                    self.liste = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4); b.pack_start(self.liste, False, False, 0)
            else:
                ligne.set_margin_start(6); ligne.set_margin_end(6); b.pack_start(ligne, False, False, 2)
        self.etat = etiquette("", "doux"); b.pack_start(self.etat, False, False, 0)
        b.pack_start(Gtk.Separator(), False, False, 3)
        b.pack_start(etiquette("Mémoire vive", "titre"), False, False, 0)
        self.ram = etiquette("", "gros"); self.ram2 = etiquette("", "doux"); self.barre_ram = Barre(10)
        for w in (self.ram, self.ram2, self.barre_ram):
            b.pack_start(w, False, False, 0)

        prise.show_all(); self.liste.hide(); self.placer()
        self.connect("configure-event", self.memoriser)
        self.connect("window-state-event", self.garder_visible)
        self.connect("focus-out-event", lambda *_: self.set_keep_below(True))
        self.maj_disque(); self.maj_ram(); self.analyser()
        GLib.timeout_add_seconds(2, self.maj_ram); GLib.timeout_add_seconds(10, self.maj_disque)
        GLib.timeout_add_seconds(RESCAN, lambda: self.analyser() or True)

    # ---- fenêtre
    def placer(self):
        z = (Gdk.Display.get_default().get_primary_monitor() or Gdk.Display.get_default().get_monitor(0)).get_workarea()
        x, y = z.x + z.width - 364, z.y + 24
        try:
            with open(REGLAGES) as f:
                p = json.load(f)
            e = self.get_screen()
            if 0 <= p["x"] < e.get_width() - 60 and 0 <= p["y"] < e.get_height() - 60:
                x, y = p["x"], p["y"]
        except (OSError, ValueError, KeyError, TypeError):
            pass
        self.move(x, y); self.attente = 0

    def memoriser(self, *_):
        if self.attente:
            GLib.source_remove(self.attente)
        self.attente = GLib.timeout_add(800, self.ecrire_position); return False

    def ecrire_position(self):
        self.attente = 0; x, y = self.get_position()
        try:
            with open(REGLAGES, "w") as f:
                json.dump({"x": x, "y": y}, f)
        except OSError:
            pass
        return False

    def garder_visible(self, _w, e):
        if e.new_window_state & Gdk.WindowState.ICONIFIED:   # « Afficher le bureau »
            GLib.timeout_add(200, lambda: self.deiconify() or False)

    def clic(self, _w, e):
        if e.button == 1:
            self.begin_move_drag(1, int(e.x_root), int(e.y_root), e.time)
        return True

    def montrer(self):
        self.set_keep_below(False); self.present()

    def ouvrir(self, uri):
        try:
            Gio.AppInfo.launch_default_for_uri(uri, None)
        except GLib.Error:
            self.etat.set_text("Impossible d'ouvrir ce dossier.")

    # ---- mesures
    def maj_ram(self):
        total, dispo = lire_memoire(); p = 100 * dispo / total
        self.ram.set_text(f"{memoire(dispo)} / {memoire(total)}"); self.ram2.set_text(f"libre / total ({p:.0f} % disponibles)")
        self.barre_ram.regler([(total - dispo, "#ef4444" if p < 10 else "#22c55e")], total); return True

    def maj_disque(self):
        s = os.statvfs("/"); total, libre = s.f_blocks * s.f_frsize, s.f_bavail * s.f_frsize
        utilise = (s.f_blocks - s.f_bfree) * s.f_frsize; p = 100 * libre / total
        self.libre.set_text(f"{disque(libre)} / {disque(total)}"); self.detail.set_text(f"libre / total ({p:.0f} % de libre)")
        ctx = self.libre.get_style_context(); (ctx.add_class if p < 10 else ctx.remove_class)("alerte")
        if self.totaux is None:
            self.barre.regler([(total - libre, "#64748b")], total); return True
        # le reste comprend aussi l'espace que Linux réserve au système
        reste = max(total - libre - self.sur_racine, 0); racine = os.stat("/").st_dev; parts = []
        for (nom, coul, ds), t in zip(CATEGORIES, self.totaux):
            self.lignes[nom].set_text(disque(t))
            if any(os.path.isdir(d) and os.stat(d).st_dev == racine for d in ds):
                parts.append((t, coul))
        self.lignes[SYSTEME[0]].set_text(disque(reste)); parts.append((reste, SYSTEME[1]))
        self.barre.regler(parts, total); return True

    def analyser(self):
        if self.occupe:
            return
        self.occupe = True; self.actu.set_sensitive(False); self.etat.set_text("Calcul en cours…")

        def travail():
            try:
                r = mesurer()
            except Exception:
                r = None
            GLib.idle_add(fini, r)

        def fini(r):
            self.occupe = False; self.actu.set_sensitive(True)
            if r:
                self.totaux, self.sur_racine = r; self.maj_disque()
                self.etat.set_text("Calculé à " + GLib.DateTime.new_now_local().format("%H:%M"))
            else:
                self.etat.set_text("Le calcul a échoué, clique sur ⟳")
        threading.Thread(target=travail, daemon=True).start()

    def applications(self, *_):
        """Déplie ou replie la liste des plus grosses applications, dans la zone sombre."""
        if self.liste.get_visible():
            self.liste.hide(); return
        self.remplir([("Recherche en cours…", 0)]); self.liste.show()

        def travail():
            GLib.idle_add(self.remplir, grosses_applications()[:8] or [("Aucune application trouvée", 0)])
        threading.Thread(target=travail, daemon=True).start()

    def remplir(self, apps):
        for e in self.liste.get_children():
            e.destroy()
        for nom, t in apps:
            l = Gtk.Box(spacing=8, margin_start=24, margin_end=6); n = etiquette(nom, "doux")
            n.set_ellipsize(Pango.EllipsizeMode.END)
            l.pack_start(n, True, True, 0); l.pack_start(etiquette(disque(t) if t else "", "doux", 1.0), False, False, 0)
            l.show_all(); self.liste.pack_start(l, False, False, 0)


class Appli(Gtk.Application):
    def __init__(self):
        super().__init__(application_id="fr.ciel.PlaceDisque"); self.w = None

    def do_activate(self):
        if self.w:
            self.w.montrer(); return
        p = Gtk.CssProvider(); p.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), p, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        self.w = Widget(self); self.w.show()


if __name__ == "__main__":
    sys.exit(Appli().run(None))
