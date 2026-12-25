#!/usr/bin/python3
# -*- coding: utf-8 -*-
"""ciel-scan v3 : interface graphique (GTK 3) du scanner réseau ciel-scan.

L'interface lance le moteur « ciel-scan » (écrit en Rust) avec l'option --flux et
affiche chaque machine dès qu'elle est analysée.
"""
import csv
import datetime
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, Gio, GLib, GObject, Gtk, Pango  # noqa: E402

VERSION = "3.1"
ICI = os.path.dirname(os.path.realpath(__file__))
MOTEUR = os.environ.get("CIEL_SCAN_MOTEUR") or os.path.join(ICI, "ciel-scan")
FABRICANTS = os.path.join(ICI, "fabricants.txt")
ICONE = os.path.join(ICI, "ciel-scan.svg")
REGLAGES = os.path.join(GLib.get_user_config_dir(), "ciel-scan", "interface.json")

RISQUES = {  # libellé du moteur -> (rang, libellé affiché, couleur de fond)
    "faible": (1, "Faible", "#2e7d32"),
    "moyen": (2, "Moyen", "#b26a00"),
    "élevé": (3, "Élevé", "#c43e00"),
    "critique": (4, "Critique", "#b3261e"),
}
WEB = {80: "http", 443: "https", 8080: "http", 8123: "http", 8443: "https"}
PORTS = [
    ("defaut", "Ports courants (14)"),
    ("etendu", "Ports étendus (29)"),
    ("perso", "Ports choisis…"),
]
# Colonnes du modèle
(C_IP, C_CLE, C_ENLIGNE, C_NOM, C_MAC, C_FAB, C_TEMPS, C_TEMPS_TXT, C_PORTS, C_RANG,
 C_RISQUE, C_FOND, C_ETAT, C_CHERCHE) = range(14)

CSS = b"""
.cs-barre { padding: 10px 12px; }
.cs-statut { padding: 5px 12px; }
.cs-titre { font-size: 125%; font-weight: bold; }
.cs-vide { font-size: 125%; }
.cs-pastille { color: #ffffff; border-radius: 3px; padding: 1px 8px; font-weight: bold; font-size: 88%; }
.cs-faible { background: #2e7d32; }
.cs-moyen { background: #b26a00; }
.cs-eleve { background: #c43e00; }
.cs-critique { background: #b3261e; }
.cs-inconnu { background: #5f6368; }
.cs-entete { font-weight: bold; font-size: 90%; }
"""


def cle_ip(ip):
    a, b, c, d = (int(x) for x in ip.split("."))
    return (a << 24) | (b << 16) | (c << 8) | d


def nettoyer(texte):
    """Texte reçu du réseau : une seule ligne, sans caractère de contrôle, longueur limitée."""
    if not texte:
        return ""
    return "".join(c if c.isprintable() else " " for c in str(texte)).strip()[:200]


def sortie(cmd, delai=3):
    try:
        env = dict(os.environ, LC_ALL="C.UTF-8")
        r = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, timeout=delai, env=env)
        return r.stdout.decode("utf-8", "replace") if r.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def reseaux_locaux():
    """Réseaux IPv4 de ce PC : [{cidr, ip, diffusion, carte, mac, passerelle}], le principal d'abord."""
    try:
        cartes = json.loads(sortie(["ip", "-j", "-4", "addr", "show", "up"]) or "[]")
        routes = json.loads(sortie(["ip", "-j", "-4", "route", "show", "default"]) or "[]")
    except ValueError:
        return []
    passerelles = {}
    for r in routes:
        if r.get("dev") and r.get("gateway"):
            passerelles.setdefault(r["dev"], r["gateway"])
    trouves = []
    for c in cartes:
        nom = c.get("ifname", "")
        if not nom or nom == "lo":
            continue
        try:
            with open("/sys/class/net/%s/address" % nom, encoding="ascii") as f:
                mac = f.read().strip().upper()
        except OSError:
            mac = ""
        for a in c.get("addr_info", []):
            ip, bits = a.get("local"), a.get("prefixlen", 32)
            if a.get("family") != "inet" or not ip or bits > 30:
                continue
            # Réseau très grand : on se limite au /24 qui contient ce PC.
            affiche = max(bits, 24) if bits < 20 else bits
            masque = (0xFFFFFFFF << (32 - affiche)) & 0xFFFFFFFF
            r = cle_ip(ip) & masque
            trouves.append({
                "cidr": "%d.%d.%d.%d/%d" % (r >> 24, r >> 16 & 255, r >> 8 & 255, r & 255, affiche),
                "ip": ip, "diffusion": a.get("broadcast") or "255.255.255.255", "carte": nom,
                "mac": mac if len(mac) == 17 else "", "passerelle": passerelles.get(nom),
            })
    virtuel = re.compile(r"^(docker|br-|veth|virbr|vmnet|vboxnet|tun|tap)")
    trouves.sort(key=lambda r: (r["passerelle"] is None, bool(virtuel.match(r["carte"]))))
    return trouves


def nom_local(ip):
    """Nom annoncé sur le réseau local (mDNS puis NetBIOS), si les outils sont installés."""
    if shutil.which("avahi-resolve"):
        m = sortie(["avahi-resolve", "-4", "-a", ip], 4).split()
        if len(m) >= 2:
            return nettoyer(m[1])
    if shutil.which("nmblookup"):
        for ligne in sortie(["nmblookup", "-A", ip], 4).splitlines():
            m = re.match(r"\s+(\S+)\s+<00>\s+-\s+(?!<GROUP>)", ligne)
            if m:
                return nettoyer(m.group(1))
    return ""


def format_temps(ms):
    if ms is None:
        return ""
    return ("%.1f ms" % ms).replace(".", ",") if ms < 10 else "%d ms" % round(ms)


def classe_risque(risque):
    return {"faible": "cs-faible", "moyen": "cs-moyen", "élevé": "cs-eleve",
            "critique": "cs-critique"}.get(risque, "cs-inconnu")


def champ_csv(texte):
    texte = str(texte or "")
    return "'" + texte if texte[:1] in "=+-@" and texte else texte


class Fenetre(Gtk.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="ciel-scan")
        self.reglages = self.lire_reglages()
        self.set_default_size(self.reglages.get("largeur", 1180), self.reglages.get("hauteur", 720))
        if os.path.exists(ICONE):
            try:
                self.set_icon_from_file(ICONE)
            except GLib.Error:
                pass
        self.hotes = {}
        self.lignes = {}
        self.proc = None
        self.numero = 0          # numéro de l'analyse en cours : ignore les messages d'une ancienne
        self.total = self.faits = 0
        self.debut = 0.0
        self.bassin = ThreadPoolExecutor(max_workers=8)
        self.reseaux = reseaux_locaux()

        self.creer_actions()
        boite = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        self.add(boite)
        boite.pack_start(self.creer_menu(), False, False, 0)
        boite.pack_start(self.creer_barre(), False, False, 0)
        boite.pack_start(Gtk.Separator(), False, False, 0)
        self.volets = Gtk.Paned(orientation=Gtk.Orientation.VERTICAL)
        self.volets.pack1(self.creer_tableau(), True, False)
        self.volets.pack2(self.creer_fiche(), False, False)
        self.volets.set_position(self.reglages.get("volet", 340))
        boite.pack_start(self.volets, True, True, 0)
        boite.pack_start(Gtk.Separator(), False, False, 0)
        boite.pack_start(self.creer_statut(), False, False, 0)
        self.connect("delete-event", self.fermer)
        self.appliquer_theme()
        self.connect("style-updated", lambda *_: self.maj_bouton_theme())
        self.maj_etat()
        self.afficher_fiche(None)
        boite.show_all()
        self.maj_ports()
        self.progression.hide()

    # ---------- réglages ----------
    def lire_reglages(self):
        try:
            with open(REGLAGES, encoding="utf-8") as f:
                d = json.load(f)
        except (OSError, ValueError):
            return {}
        if not isinstance(d, dict):
            return {}
        types = {"largeur": int, "hauteur": int, "volet": int, "ports": str, "liste": str,
                 "theme": str}
        return {k: d[k] for k, t in types.items() if type(d.get(k)) is t}

    def fermer(self, *_):
        self.arreter()
        l, h = self.get_size()
        d = {"largeur": l, "hauteur": h, "volet": self.volets.get_position(),
             "ports": self.choix_ports.get_active_id(), "liste": self.liste_ports.get_text(),
             "theme": self.actions["theme"].get_state().get_string()}
        try:
            os.makedirs(os.path.dirname(REGLAGES), exist_ok=True)
            with open(REGLAGES, "w", encoding="utf-8") as f:
                json.dump(d, f)
        except OSError:
            pass
        self.bassin.shutdown(wait=False)
        return False

    # ---------- actions et menu ----------
    def creer_actions(self):
        self.actions = {}
        for nom, fonction in [
            ("analyser", self.analyser), ("arreter", self.arreter), ("exporter", self.exporter),
            ("quitter", lambda: self.close()), ("chercher", lambda: self.recherche.grab_focus()),
            ("web", self.ouvrir_web), ("ssh", self.ouvrir_ssh), ("dossiers", self.ouvrir_dossiers),
            ("copier-ip", lambda: self.copier("ip")), ("copier-mac", lambda: self.copier("mac")),
            ("reveiller", self.reveiller), ("approfondir", self.approfondir),
            ("aide", self.aide), ("apropos", self.a_propos),
        ]:
            a = Gio.SimpleAction.new(nom, None)
            a.connect("activate", lambda _a, _p, f=fonction: f())
            self.add_action(a)
            self.actions[nom] = a
        b = Gio.SimpleAction.new_stateful("libres", None, GLib.Variant("b", False))
        b.connect("change-state", self.changer_libres)
        self.add_action(b)
        self.actions["libres"] = b
        theme = self.reglages.get("theme")
        theme = theme if theme in ("clair", "sombre") else "auto"
        t = Gio.SimpleAction.new_stateful("theme", GLib.VariantType("s"), GLib.Variant("s", theme))
        t.connect("change-state", lambda a, v: (a.set_state(v), self.appliquer_theme()))
        self.add_action(t)
        self.actions["theme"] = t
        app = self.get_application()
        for nom, touches in [("analyser", ["F5"]), ("arreter", ["Escape"]), ("exporter", ["<Control>e"]),
                             ("quitter", ["<Control>q"]), ("chercher", ["<Control>f"]),
                             ("libres", ["<Control>l"]), ("aide", ["F1"])]:
            app.set_accels_for_action("win." + nom, touches)

    def menu_machine(self):
        m = Gio.Menu()
        for bloc in [
            [("Ouvrir la page web", "web"), ("Se connecter en SSH…", "ssh"),
             ("Ouvrir les dossiers partagés", "dossiers")],
            [("Analyser tous les ports connus", "approfondir"), ("Réveiller (Wake-on-LAN)", "reveiller")],
            [("Copier l'adresse IP", "copier-ip"), ("Copier l'adresse MAC", "copier-mac")],
        ]:
            s = Gio.Menu()
            for t, a in bloc:
                s.append(t, "win." + a)
            m.append_section(None, s)
        return m

    def creer_menu(self):
        racine = Gio.Menu()

        def menu(titre, *blocs):
            m = Gio.Menu()
            for bloc in blocs:
                s = Gio.Menu()
                for t, a in bloc:
                    s.append(t, "win." + a)
                m.append_section(None, s)
            racine.append_submenu(titre, m)

        menu("Fichier", [("Analyser", "analyser"), ("Arrêter", "arreter")],
             [("Exporter en CSV…", "exporter")], [("Quitter", "quitter")])
        menu("Affichage", [("Afficher aussi les adresses sans réponse", "libres")],
             [("Thème automatique (celui du système)", "theme::auto"), ("Mode clair", "theme::clair"),
              ("Mode sombre", "theme::sombre")],
             [("Rechercher", "chercher")])
        self.modele_machine = self.menu_machine()
        racine.append_submenu("Machine", self.modele_machine)
        menu("Aide", [("Prise en main", "aide"), ("À propos", "apropos")])
        return Gtk.MenuBar.new_from_model(racine)

    # ---------- barre d'analyse ----------
    def creer_barre(self):
        b = Gtk.Box(spacing=8)
        b.get_style_context().add_class("cs-barre")

        self.bouton = Gtk.Button()
        self.bouton_image = Gtk.Image()
        self.bouton_texte = Gtk.Label()
        c = Gtk.Box(spacing=6)
        c.pack_start(self.bouton_image, False, False, 0)
        c.pack_start(self.bouton_texte, False, False, 0)
        self.bouton.add(c)
        self.bouton.set_size_request(118, -1)
        self.bouton.connect("clicked", lambda *_: self.arreter() if self.proc else self.analyser())
        b.pack_start(self.bouton, False, False, 0)

        b.pack_start(Gtk.Label(label="Réseau"), False, False, 0)
        self.cible = Gtk.ComboBoxText.new_with_entry()
        for r in self.reseaux:
            self.cible.append_text(r["cidr"])
        e = self.cible.get_child()
        e.set_width_chars(24)
        e.set_text(self.reseaux[0]["cidr"] if self.reseaux else "192.168.1.0/24")
        e.set_tooltip_text("Exemples : 192.168.1.0/24, 192.168.1.10-50, 192.168.1.20")
        e.connect("activate", lambda *_: self.analyser())
        b.pack_start(self.cible, False, False, 0)

        self.choix_ports = Gtk.ComboBoxText()
        for i, t in PORTS:
            self.choix_ports.append(i, t)
        if not self.choix_ports.set_active_id(self.reglages.get("ports", "defaut")):
            self.choix_ports.set_active_id("defaut")
        self.choix_ports.connect("changed", lambda *_: self.maj_ports())
        b.pack_start(self.choix_ports, False, False, 0)
        self.liste_ports = Gtk.Entry(text=self.reglages.get("liste", "22,80,443"), width_chars=16)
        self.liste_ports.set_tooltip_text("Exemple : 22,80,443,8000-8010")
        self.liste_ports.connect("activate", lambda *_: self.analyser())
        b.pack_start(self.liste_ports, False, False, 0)

        self.bouton_theme = Gtk.Button()
        self.bouton_theme.connect("clicked", lambda *_: self.actions["theme"].change_state(
            GLib.Variant("s", "clair" if self.est_sombre() else "sombre")))
        b.pack_end(self.bouton_theme, False, False, 0)
        self.recherche = Gtk.SearchEntry(placeholder_text="Filtrer les résultats", width_chars=22)
        self.recherche.connect("search-changed", lambda *_: self.rafraichir_filtre())
        b.pack_end(self.recherche, False, False, 0)
        return b

    # ---------- mode clair ou sombre ----------
    def est_sombre(self):
        """Vrai si le texte de la fenêtre est clair, donc le fond sombre."""
        c = self.get_style_context().get_color(Gtk.StateFlags.NORMAL)
        return 0.299 * c.red + 0.587 * c.green + 0.114 * c.blue > 0.5

    def appliquer_theme(self):
        choix = self.actions["theme"].get_state().get_string()
        g = Gtk.Settings.get_default()
        if choix == "auto":
            g.reset_property("gtk-theme-name")
            g.reset_property("gtk-application-prefer-dark-theme")
        else:
            # Adwaita est inclus dans GTK, en clair et en sombre : le choix marche sur tous les bureaux.
            g.set_property("gtk-theme-name", "Adwaita")
            g.set_property("gtk-application-prefer-dark-theme", choix == "sombre")
        GLib.idle_add(self.maj_bouton_theme)

    def maj_bouton_theme(self):
        sombre = self.est_sombre()
        self.bouton_theme.set_label("Mode clair" if sombre else "Mode sombre")
        self.bouton_theme.set_tooltip_text("Passer en mode clair" if sombre else "Passer en mode sombre")
        return False

    def maj_ports(self):
        self.liste_ports.set_visible(self.choix_ports.get_active_id() == "perso")

    # ---------- tableau ----------
    def creer_tableau(self):
        self.modele = Gtk.ListStore(str, GObject.TYPE_INT64, bool, str, str, str, float, str, str, int,
                                    str, str, str, str)
        self.filtre = self.modele.filter_new()
        self.filtre.set_visible_func(self.visible)
        self.tri = Gtk.TreeModelSort(model=self.filtre)
        self.tri.set_sort_column_id(C_CLE, Gtk.SortType.ASCENDING)
        self.vue = Gtk.TreeView(model=self.tri, enable_search=False, enable_grid_lines=Gtk.TreeViewGridLines.HORIZONTAL)

        def colonne(titre, champ, largeur, tri=None, etendre=False, droite=False):
            r = Gtk.CellRendererText(ellipsize=Pango.EllipsizeMode.END, ypad=5, xpad=6)
            if droite:
                r.set_property("xalign", 1.0)
            c = Gtk.TreeViewColumn(titre, r, text=champ)
            c.set_sizing(Gtk.TreeViewColumnSizing.FIXED)
            c.set_fixed_width(largeur)
            c.set_resizable(True)
            c.set_expand(etendre)
            c.set_sort_column_id(champ if tri is None else tri)
            c.set_cell_data_func(r, self.griser)
            self.vue.append_column(c)

        r = Gtk.CellRendererText(xalign=0.5, ypad=5)
        c = Gtk.TreeViewColumn("", r, text=C_ETAT)
        c.set_cell_data_func(r, lambda _c, r, m, i, _d: r.set_property(
            "foreground", "#2e9e44" if m[i][C_ENLIGNE] else "#9aa0a6"))
        c.set_sizing(Gtk.TreeViewColumnSizing.FIXED)
        c.set_fixed_width(30)
        self.vue.append_column(c)
        colonne("Adresse IP", C_IP, 125, C_CLE)
        colonne("Nom", C_NOM, 190, etendre=True)
        colonne("Fabricant", C_FAB, 190, etendre=True)
        colonne("Adresse MAC", C_MAC, 150)
        colonne("Réponse", C_TEMPS_TXT, 80, C_TEMPS, droite=True)
        colonne("Ports ouverts", C_PORTS, 210, etendre=True)
        r = Gtk.CellRendererText(xalign=0.5, ypad=5, weight=700, foreground="#ffffff")
        c = Gtk.TreeViewColumn("Risque", r, text=C_RISQUE)

        def peindre(_c, r, m, i, _d):
            fond = m[i][C_FOND]
            r.set_property("cell-background", fond or None)
            r.set_property("cell-background-set", bool(fond))
        c.set_cell_data_func(r, peindre)
        c.set_sizing(Gtk.TreeViewColumnSizing.FIXED)
        c.set_fixed_width(90)
        c.set_sort_column_id(C_RANG)
        self.vue.append_column(c)

        self.vue.get_selection().connect("changed", lambda *_: self.selection_changee())
        self.vue.connect("button-press-event", self.clic_droit)
        self.vue.connect("popup-menu", lambda *_: self.montrer_menu(None))
        d = Gtk.ScrolledWindow()
        d.add(self.vue)

        self.vide_titre = Gtk.Label()
        self.vide_titre.get_style_context().add_class("cs-vide")
        self.vide_texte = Gtk.Label(justify=Gtk.Justification.CENTER)
        self.vide_texte.get_style_context().add_class("dim-label")
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, valign=Gtk.Align.CENTER)
        v.pack_start(self.vide_titre, False, False, 0)
        v.pack_start(self.vide_texte, False, False, 0)
        self.pile = Gtk.Stack()
        self.pile.add_named(v, "vide")
        self.pile.add_named(d, "tableau")
        self.message_vide("Prêt à analyser", "Vérifiez le réseau ci-dessus, puis cliquez sur Analyser.\n"
                          "N'analysez que des réseaux dont vous avez l'autorisation.")
        return self.pile

    def message_vide(self, titre, texte):
        self.vide_titre.set_text(titre)
        self.vide_texte.set_text(texte)

    @staticmethod
    def griser(_c, r, m, i, _d):
        r.set_property("sensitive", m[i][C_ENLIGNE])

    def visible(self, m, i, _d):
        if not m[i][C_ENLIGNE] and not self.actions["libres"].get_state().get_boolean():
            return False
        mots = self.recherche.get_text().casefold().split()
        return all(x in (m[i][C_CHERCHE] or "") for x in mots)

    def rafraichir_filtre(self):
        self.filtre.refilter()
        self.maj_etat()

    def changer_libres(self, action, valeur):
        action.set_state(valeur)
        self.rafraichir_filtre()

    def clic_droit(self, _v, ev):
        if ev.type == Gdk.EventType.BUTTON_PRESS and ev.button == 3:
            t = self.vue.get_path_at_pos(int(ev.x), int(ev.y))
            if t:
                self.vue.get_selection().select_path(t[0])
                self.vue.grab_focus()
                self.montrer_menu(ev)
            return True
        return False

    def montrer_menu(self, ev):
        if not self.choisi():
            return False
        self.menu_contexte = Gtk.Menu.new_from_model(self.modele_machine)
        self.menu_contexte.attach_to_widget(self.vue, None)
        if ev:
            self.menu_contexte.popup_at_pointer(ev)
        else:
            self.menu_contexte.popup_at_widget(self.vue, Gdk.Gravity.CENTER, Gdk.Gravity.CENTER, None)
        return True

    def choisi(self):
        m, i = self.vue.get_selection().get_selected()
        return self.hotes.get(m[i][C_IP]) if i else None

    # ---------- fiche d'une machine ----------
    def creer_fiche(self):
        self.fiche = Gtk.Box()
        gauche = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, margin=12)
        gauche.set_size_request(300, -1)
        self.f_titre = Gtk.Label(xalign=0, ellipsize=Pango.EllipsizeMode.END, max_width_chars=28)
        self.f_titre.get_style_context().add_class("cs-titre")
        gauche.pack_start(self.f_titre, False, False, 0)
        self.f_infos = Gtk.Grid(column_spacing=12, row_spacing=5)
        gauche.pack_start(self.f_infos, False, False, 0)
        self.f_boutons = Gtk.Box(spacing=6)
        for texte, action in [("Page web", "web"), ("SSH", "ssh"), ("Dossiers", "dossiers")]:
            self.f_boutons.pack_start(Gtk.Button(label=texte, action_name="win." + action), False, False, 0)
        gauche.pack_start(self.f_boutons, False, False, 4)
        defil_g = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER)
        defil_g.add(gauche)
        self.fiche.pack_start(defil_g, False, False, 0)
        self.fiche.pack_start(Gtk.Separator(orientation=Gtk.Orientation.VERTICAL), False, False, 0)
        self.f_ports = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, margin=12, spacing=8)
        defil = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER)
        defil.add(self.f_ports)
        self.fiche.pack_start(defil, True, True, 0)
        self.fiche.set_size_request(-1, 180)
        return self.fiche

    @staticmethod
    def etiquette(texte, *classes, retour=False, selection=False):
        e = Gtk.Label(label=texte, xalign=0, yalign=0, wrap=retour, selectable=selection)
        if retour:
            e.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR)
        for c in classes:
            e.get_style_context().add_class(c)
        return e

    def afficher_fiche(self, h):
        for boite in (self.f_infos, self.f_ports):
            for w in boite.get_children():
                w.destroy()
        self.f_boutons.set_visible(bool(h))
        self.f_boutons.set_no_show_all(not h)
        if not h:
            self.f_titre.set_text("Aucune machine sélectionnée")
            self.f_ports.pack_start(self.etiquette(
                "Sélectionnez une machine pour voir ses ports ouverts, les risques et les solutions.",
                "dim-label", retour=True), False, False, 0)
            self.fiche.show_all()
            return
        self.f_titre.set_text(h["nom"] or h["ip"])
        infos = [("Adresse IP", h["ip"]), ("Rôle", h["role"]), ("Adresse MAC", h["mac"]),
                 ("Fabricant", h["fabricant"]), ("Réponse", format_temps(h["ping_ms"])),
                 ("SNMP", " · ".join(x for x in (h["snmp_nom"], h["snmp_description"]) if x)),
                 ("État", "En ligne" if h["en_ligne"] else "Pas de réponse")]
        n = 0
        for nom, valeur in infos:
            if not valeur:
                continue
            self.f_infos.attach(self.etiquette(nom, "dim-label"), 0, n, 1, 1)
            v = self.etiquette(valeur, retour=True, selection=True)
            v.set_max_width_chars(24)
            v.set_can_focus(False)
            self.f_infos.attach(v, 1, n, 1, 1)
            n += 1
        ports = h["ports"]
        if not ports:
            self.f_ports.pack_start(self.etiquette(
                "Aucun port ouvert parmi ceux testés." if h["en_ligne"] else
                "Cette adresse ne répond pas. Elle est libre, ou la machine est éteinte ou protégée par un pare-feu.",
                "dim-label", retour=True), False, False, 0)
        else:
            g = Gtk.Grid(column_spacing=18, row_spacing=10)
            for k, t in enumerate(("Port", "Risque", "Vulnérabilités possibles", "Solutions")):
                g.attach(self.etiquette(t, "cs-entete", "dim-label"), k, 0, 1, 1)
            for k, p in enumerate(sorted(ports, key=lambda p: (-RISQUES.get(p["risque"], (0,))[0], p["port"]))):
                y = 2 * k + 1
                g.attach(Gtk.Separator(), 0, y, 4, 1)
                g.attach(self.etiquette("%d\n%s" % (p["port"], p["service"])), 0, y + 1, 1, 1)
                r = self.etiquette(RISQUES.get(p["risque"], (0, "Inconnu"))[1], "cs-pastille", classe_risque(p["risque"]))
                r.set_halign(Gtk.Align.START)
                r.set_valign(Gtk.Align.START)
                g.attach(r, 1, y + 1, 1, 1)
                for col, l, defaut in [(2, p["vulnerabilites"], "Service non répertorié : à identifier à la main."),
                                       (3, p["solutions"], "Fermer le port s'il ne sert pas.")]:
                    e = self.etiquette("\n".join("• " + x for x in l) or defaut, retour=True, selection=True)
                    e.set_can_focus(False)
                    e.set_hexpand(True)
                    e.set_width_chars(24)
                    e.set_max_width_chars(48)
                    g.attach(e, col, y + 1, 1, 1)
            self.f_ports.pack_start(g, False, False, 0)
            self.f_ports.pack_start(self.etiquette(
                "Risques déduits du numéro de port : possibles, pas confirmés. Vérifiez la version installée sur la machine.",
                "dim-label", retour=True), False, False, 4)
        self.fiche.show_all()

    def selection_changee(self):
        self.afficher_fiche(self.choisi())
        self.maj_actions()

    def maj_actions(self):
        h = self.choisi()
        ouverts = {p["port"] for p in h["ports"]} if h else set()
        a = self.actions
        a["web"].set_enabled(bool(ouverts & set(WEB)))
        a["ssh"].set_enabled(22 in ouverts)
        a["dossiers"].set_enabled(445 in ouverts)
        a["copier-ip"].set_enabled(bool(h))
        a["copier-mac"].set_enabled(bool(h and h["mac"]))
        a["reveiller"].set_enabled(bool(h and h["mac"]))
        a["approfondir"].set_enabled(bool(h) and not self.proc)
        a["analyser"].set_enabled(not self.proc)
        a["arreter"].set_enabled(bool(self.proc))
        a["exporter"].set_enabled(any(x["en_ligne"] for x in self.hotes.values()))

    # ---------- barre d'état ----------
    def creer_statut(self):
        b = Gtk.Box(spacing=12)
        b.get_style_context().add_class("cs-statut")
        self.statut = Gtk.Label(xalign=0, ellipsize=Pango.EllipsizeMode.END)
        b.pack_start(self.statut, True, True, 0)
        self.progression = Gtk.ProgressBar(valign=Gtk.Align.CENTER)
        self.progression.set_size_request(220, -1)
        self.progression.set_no_show_all(True)
        b.pack_end(self.progression, False, False, 0)
        return b

    def maj_etat(self, message=None):
        if self.proc:
            self.bouton_image.set_from_icon_name("media-playback-stop-symbolic", Gtk.IconSize.BUTTON)
            self.bouton_texte.set_text("Arrêter")
            self.bouton.get_style_context().remove_class("suggested-action")
        else:
            self.bouton_image.set_from_icon_name("media-playback-start-symbolic", Gtk.IconSize.BUTTON)
            self.bouton_texte.set_text("Analyser")
            self.bouton.get_style_context().add_class("suggested-action")
        ligne = sum(h["en_ligne"] for h in self.hotes.values())
        if message:
            self.statut.set_text(message)
        elif self.proc:
            self.statut.set_text("Analyse en cours : %d adresse(s) sur %d · %d machine(s) en ligne"
                                 % (self.faits, self.total, ligne))
        elif not self.hotes:
            r = self.reseaux[0] if self.reseaux else None
            self.statut.set_text("Ce PC : %s (%s)" % (r["ip"], r["carte"]) if r else "Aucun réseau détecté sur ce PC")
        if len(self.tri):
            self.pile.set_visible_child_name("tableau")
        else:
            if ligne:
                self.message_vide("Aucun résultat", "Aucune machine ne correspond au filtre.")
            elif self.proc:
                self.message_vide("Analyse en cours…", "Les machines s'affichent dès qu'elles répondent.")
            elif self.hotes:
                self.message_vide("Aucune machine détectée", "Vérifiez le réseau saisi et la connexion de ce PC.")
            self.pile.set_visible_child_name("vide")
        self.maj_actions()

    # ---------- analyse ----------
    def ports_choisis(self):
        i = self.choix_ports.get_active_id()
        return self.liste_ports.get_text().replace(" ", "") if i == "perso" else i

    def analyser(self):
        if self.proc:
            return
        cible = self.cible.get_child().get_text().replace(" ", "")
        if not cible or cible.startswith("-"):
            self.erreur("Indiquez le réseau à analyser, par exemple 192.168.1.0/24.")
            return
        self.reseaux = reseaux_locaux()
        self.afficher_fiche(None)
        self.modele.clear()
        self.hotes.clear()
        self.lignes.clear()
        self.lancer(cible, self.ports_choisis())

    def approfondir(self):
        h = self.choisi()
        if h and not self.proc:
            self.lancer(h["ip"], "etendu")

    def lancer(self, cible, ports):
        cmd = [MOTEUR, "scan", cible, "--snmp", "--flux", "--ports=" + ports]
        if os.path.exists(FABRICANTS):
            cmd += ["--oui", FABRICANTS]
        try:
            self.proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                         stderr=subprocess.PIPE)
        except OSError as e:
            self.proc = None
            self.erreur("Le moteur d'analyse ne démarre pas.", str(e))
            return
        self.numero += 1
        self.total = self.faits = 0
        self.debut = time.monotonic()
        self.progression.set_fraction(0)
        self.progression.show()
        threading.Thread(target=self.lire, args=(self.proc, self.numero), daemon=True).start()
        self.maj_etat()

    def lire(self, proc, numero):
        """Lit le moteur dans un fil séparé et transmet les événements par paquets."""
        erreurs = []
        t = threading.Thread(target=lambda: erreurs.extend(proc.stderr.readlines()), daemon=True)
        t.start()
        paquet, dernier = [], time.monotonic()
        for brut in proc.stdout:
            try:
                paquet.append(json.loads(brut.decode("utf-8", "replace")))
            except ValueError:
                continue
            if time.monotonic() - dernier > 0.1 or len(paquet) > 200:
                GLib.idle_add(self.recevoir, paquet, numero)
                paquet, dernier = [], time.monotonic()
        code = proc.wait()
        t.join(2)
        GLib.idle_add(self.recevoir, paquet, numero)
        GLib.idle_add(self.terminer, numero, code, b"".join(erreurs).decode("utf-8", "replace"))

    def recevoir(self, evenements, numero):
        if numero != self.numero or not self.proc:
            return False
        for e in evenements:
            if e.get("type") == "debut":
                self.total = e["total"]
            elif e.get("type") == "hote":
                self.faits += 1
                self.ajouter(e)
        if self.total:
            self.progression.set_fraction(min(1.0, self.faits / self.total))
        self.maj_etat()
        return False

    def ajouter(self, e):
        ip = e["ip"]
        h = {"ip": ip, "en_ligne": bool(e["en_ligne"]), "ping_ms": e["ping_ms"], "role": "", "ports": e["ports"]}
        for k in ("nom", "mac", "fabricant", "snmp_nom", "snmp_description"):
            h[k] = nettoyer(e.get(k))
        h["fabricant"] = {"(adresse administrée localement)": "Adresse MAC privée"}.get(h["fabricant"], h["fabricant"])
        h["nom"] = h["nom"] or h["snmp_nom"]
        for r in self.reseaux:
            if r["ip"] == ip:
                h["role"] = "Ce PC"
                h["mac"] = h["mac"] or r["mac"]
                h["nom"] = GLib.get_host_name()
            elif r["passerelle"] == ip:
                h["role"] = "Passerelle (box ou routeur)"
        ancien = self.hotes.get(ip)
        if ancien:
            h["nom"] = h["nom"] or ancien["nom"]
            h["fabricant"] = h["fabricant"] or ancien["fabricant"]
        self.hotes[ip] = h
        self.ecrire_ligne(h)
        if h["en_ligne"] and not h["nom"]:
            self.bassin.submit(self.chercher_nom, ip, self.numero)

    def chercher_nom(self, ip, numero):
        nom = nom_local(ip)
        if nom:
            GLib.idle_add(self.poser_nom, ip, nom, numero)

    def poser_nom(self, ip, nom, numero):
        h = self.hotes.get(ip)
        if numero == self.numero and h and not h["nom"]:
            h["nom"] = nom
            self.ecrire_ligne(h)
        return False

    def ecrire_ligne(self, h):
        rangs = [RISQUES[p["risque"]] for p in h["ports"] if p["risque"] in RISQUES]
        rang, libelle, fond = max(rangs) if rangs else (0, "", "")
        ports = ", ".join("%d %s" % (p["port"], p["service"]) if p["service"] != "?" else str(p["port"])
                          for p in h["ports"])
        nom = h["nom"] or ("" if not h["role"] else h["role"])
        if h["nom"] and h["role"] == "Ce PC":
            nom = "%s (ce PC)" % h["nom"]
        temps = h["ping_ms"]
        ligne = [h["ip"], cle_ip(h["ip"]), h["en_ligne"], nom, h["mac"], h["fabricant"],
                 float(temps) if temps is not None else 1e9, format_temps(temps), ports, rang, libelle, fond,
                 "●" if h["en_ligne"] else "○",
                 " ".join([h["ip"], nom, h["role"], h["mac"], h["fabricant"], ports, libelle]).casefold()]
        i = self.lignes.get(h["ip"])
        if i is None:
            self.lignes[h["ip"]] = self.modele.append(ligne)
        else:
            self.modele.set(i, list(range(len(ligne))), ligne)
        c = self.choisi()
        if c is h:
            self.afficher_fiche(h)

    def arreter(self):
        if self.proc:
            self.proc.terminate()
            self.fin_analyse("Analyse arrêtée")

    def terminer(self, numero, code, erreurs):
        if numero != self.numero or not self.proc:
            return False
        self.fin_analyse("Analyse terminée")
        if code != 0:
            m = re.search(r"Erreur : (.*)", erreurs, re.S)
            texte = (m.group(1) if m else erreurs).strip() or "code %s" % code
            texte = re.sub(r"\s*Si vous avez l'autorisation écrite.*", "", texte, flags=re.S)
            self.statut.set_text("Analyse impossible")
            self.message_vide("Analyse impossible", "Corrigez le réseau ou les ports, puis recommencez.")
            self.erreur("Analyse impossible", texte[:600])
        return False

    def fin_analyse(self, titre):
        self.proc = None
        self.progression.hide()
        en_ligne = sum(h["en_ligne"] for h in self.hotes.values())
        critiques = sum(any(p["risque"] == "critique" for p in h["ports"]) for h in self.hotes.values())
        m = "%s en %s · %d machine(s) en ligne sur %d adresse(s)" % (
            titre, self.duree(), en_ligne, len(self.hotes))
        if critiques:
            m += " · %d avec un risque critique" % critiques
        self.maj_etat(m)

    def duree(self):
        s = int(time.monotonic() - self.debut + 0.5)
        return "%d min %02d s" % divmod(s, 60) if s >= 60 else "%d s" % s

    # ---------- actions sur une machine ----------
    def ouvrir_adresse(self, uri):
        try:
            Gio.AppInfo.launch_default_for_uri(uri, None)
        except GLib.Error as e:
            self.erreur("Impossible d'ouvrir %s" % uri, e.message)

    def ouvrir_web(self):
        h = self.choisi()
        ouverts = {p["port"] for p in h["ports"]} if h else set()
        for p in (443, 80, 8123, 8080, 8443):
            if p in ouverts:
                defaut = p in (80, 443)
                self.ouvrir_adresse("%s://%s%s/" % (WEB[p], h["ip"], "" if defaut else ":%d" % p))
                return

    def ouvrir_dossiers(self):
        h = self.choisi()
        if h:
            self.ouvrir_adresse("smb://%s/" % h["ip"])

    def ouvrir_ssh(self):
        h = self.choisi()
        if not h:
            return
        d = Gtk.MessageDialog(transient_for=self, modal=True, message_type=Gtk.MessageType.QUESTION,
                              buttons=Gtk.ButtonsType.OK_CANCEL, text="Connexion SSH à %s" % h["ip"])
        d.format_secondary_text("Nom d'utilisateur sur cette machine :")
        e = Gtk.Entry(text=GLib.get_user_name(), activates_default=True)
        d.get_message_area().pack_start(e, False, False, 0)
        d.set_default_response(Gtk.ResponseType.OK)
        d.show_all()
        ok, nom = d.run() == Gtk.ResponseType.OK, e.get_text().strip()
        d.destroy()
        if not ok:
            return
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.@-]*", nom):
            self.erreur("Nom d'utilisateur invalide.")
            return
        try:
            subprocess.Popen(["x-terminal-emulator", "-e", "ssh", "%s@%s" % (nom, h["ip"])], start_new_session=True)
        except OSError as x:
            self.erreur("Impossible d'ouvrir un terminal.", str(x))

    def copier(self, champ):
        h = self.choisi()
        if h and h[champ]:
            Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text(h[champ], -1)
            self.statut.set_text("Copié : %s" % h[champ])

    def reveiller(self):
        h = self.choisi()
        if not h or not h["mac"]:
            return
        cible = cle_ip(h["ip"]) >> 8
        diff = next((r["diffusion"] for r in self.reseaux if cle_ip(r["ip"]) >> 8 == cible), "255.255.255.255")
        try:
            r = subprocess.run([MOTEUR, "wol", h["mac"], "--diffusion", diff], timeout=5,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        except (OSError, subprocess.TimeoutExpired) as x:
            self.erreur("Réveil impossible.", str(x))
            return
        if r.returncode:
            self.erreur("Réveil impossible.", r.stdout.decode("utf-8", "replace")[:300])
        else:
            self.statut.set_text("Signal de réveil envoyé à %s. La machine doit accepter le Wake-on-LAN." % h["mac"])

    # ---------- export ----------
    def exporter(self):
        d = Gtk.FileChooserNative.new("Exporter en CSV", self, Gtk.FileChooserAction.SAVE, "Enregistrer", "Annuler")
        d.set_do_overwrite_confirmation(True)
        d.set_current_name("scan_%s.csv" % datetime.datetime.now().strftime("%Y-%m-%d_%H-%M"))
        docs = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS) or os.path.expanduser("~")
        dossier = os.path.join(docs, "Scans réseau")
        d.set_current_folder(dossier if os.path.isdir(dossier) else docs)
        ok, chemin = d.run() == Gtk.ResponseType.ACCEPT, d.get_filename()
        d.destroy()
        if ok and chemin:
            chemin += "" if chemin.lower().endswith(".csv") else ".csv"
            try:
                self.ecrire_csv(chemin)
                self.statut.set_text("Résultats enregistrés dans %s" % chemin)
            except OSError as e:
                self.erreur("Enregistrement impossible.", str(e))

    def ecrire_csv(self, chemin):
        with open(chemin, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f, delimiter=";", quoting=csv.QUOTE_ALL)
            w.writerow(["IP", "Nom", "Rôle", "MAC", "Fabricant", "Réponse (ms)", "Ports ouverts", "Risque max",
                        "Vulnérabilités possibles", "Solutions", "SNMP nom", "SNMP description"])
            for h in sorted((x for x in self.hotes.values() if x["en_ligne"]), key=lambda x: cle_ip(x["ip"])):
                rangs = [RISQUES[p["risque"]] for p in h["ports"] if p["risque"] in RISQUES]
                noms = ["%d/%s" % (p["port"], p["service"]) for p in h["ports"]]
                temps = "" if h["ping_ms"] is None else ("%.2f" % h["ping_ms"]).replace(".", ",")
                w.writerow([champ_csv(x) for x in [
                    h["ip"], h["nom"], h["role"], h["mac"], h["fabricant"], temps, ", ".join(noms),
                    max(rangs)[1] if rangs else "",
                    " | ".join("%s : %s" % (n, " ; ".join(p["vulnerabilites"])) for n, p in zip(noms, h["ports"])),
                    " | ".join("%s : %s" % (n, " ; ".join(p["solutions"])) for n, p in zip(noms, h["ports"])),
                    h["snmp_nom"], h["snmp_description"]]])

    # ---------- dialogues ----------
    def dialogue(self, genre, titre, texte):
        d = Gtk.MessageDialog(transient_for=self, modal=True, message_type=genre,
                              buttons=Gtk.ButtonsType.CLOSE, text=titre)
        if texte:
            d.format_secondary_text(texte)
        d.connect("response", lambda x, _r: x.destroy())
        d.show_all()

    def erreur(self, titre, texte=""):
        self.dialogue(Gtk.MessageType.ERROR, titre, texte)

    def aide(self):
        self.dialogue(Gtk.MessageType.INFO, "Prise en main", (
            "1. Vérifiez le réseau proposé. Vous pouvez aussi saisir une plage (192.168.1.10-50) ou une seule adresse.\n"
            "2. Choisissez les ports à tester, puis cliquez sur Analyser (F5).\n"
            "3. Sélectionnez une machine : ses ports, les risques et les solutions s'affichent en bas.\n"
            "4. Clic droit sur une machine : page web, SSH, dossiers partagés, réveil, copie des adresses.\n"
            "5. Fichier > Exporter en CSV pour garder les résultats (Ctrl+E).\n\n"
            "Une machine protégée par un pare-feu peut rester invisible. L'adresse MAC n'est connue que pour "
            "les machines du même réseau local.\n\n"
            "Les adresses Internet publiques sont refusées. N'analysez que des réseaux dont vous avez l'autorisation."))

    def a_propos(self):
        d = Gtk.AboutDialog(transient_for=self, modal=True, program_name="ciel-scan", version=VERSION,
                            comments="Scanner réseau pédagogique pour le bac pro CIEL",
                            copyright="Base des fabricants : IEEE, via oui-data (licence BSD-2-Clause)",
                            license_type=Gtk.License.MIT_X11,
                            website="https://github.com/bnvel2/raspberrypi", website_label="Code source sur GitHub")
        if self.get_icon():
            d.set_logo(self.get_icon().scale_simple(64, 64, 2))
        d.connect("response", lambda x, _r: x.destroy())
        d.show_all()


class Appli(Gtk.Application):
    def __init__(self):
        super().__init__(application_id="fr.ciel.scan", flags=Gio.ApplicationFlags.FLAGS_NONE)

    def do_startup(self):
        Gtk.Application.do_startup(self)
        p = Gtk.CssProvider()
        p.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_screen(
            Gdk.Screen.get_default(), p, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)

    def do_activate(self):
        f = self.get_active_window() or Fenetre(self)
        f.present()


def main():
    GLib.set_prgname("ciel-scan")
    GLib.set_application_name("ciel-scan")
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    return Appli().run(sys.argv[:1])


if __name__ == "__main__":
    sys.exit(main())
