//! Fenêtre de Coche FFmpeg pour Windows.
use coche::{catalogue::*, moteur::*, outils::*};
use eframe::egui::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};

const FOND: Color32 = Color32::from_rgb(0x1a, 0x1b, 0x1e);
const PANNEAU: Color32 = Color32::from_rgb(0x22, 0x23, 0x27);
const RELIEF: Color32 = Color32::from_rgb(0x2d, 0x2f, 0x34);
const TRAIT: Color32 = Color32::from_rgb(0x37, 0x39, 0x3f);
const CLAIR: Color32 = Color32::from_rgb(0xdc, 0xde, 0xe3);
const GRIS: Color32 = Color32::from_rgb(0x9a, 0x9e, 0xa8);
const AMBRE: Color32 = Color32::from_rgb(0xe9, 0xa2, 0x3b);
const SOMBRE: Color32 = Color32::from_rgb(0x14, 0x15, 0x17);
const ENCRE: Color32 = Color32::from_rgb(0x1a, 0x14, 0x08);
const ERREUR: Color32 = Color32::from_rgb(0xff, 0x8c, 0x7d);

const EXT_AV: &[&str] = &[
    "mp4", "m4v", "mkv", "mov", "webm", "avi", "mpg", "mpeg", "vob", "wmv", "asf", "flv", "ts", "mts", "m2ts", "3gp", "ogv", "mxf", "rm", "rmvb", "divx", "gif", "mp3", "m4a", "aac",
    "ogg", "oga", "opus", "flac", "wav", "wma", "aiff", "aif", "ac3", "amr", "mka",
];
const EXT_IMAGE: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "gif", "tif", "tiff"];
const EXT_ST: &[&str] = &["srt", "ass", "ssa", "vtt"];

enum Msg {
    Avancee(f32),
    Pret(Result<(Outils, Caps), String>),
    Materiel(Option<String>, bool),
    Sonde(Sonde),
    Illisibles(Vec<String>),
    Apercu(u64, Option<image::RgbaImage>),
    Bandes(String, Option<(i64, i64, i64, i64)>),
    Avance(f32, String),
    Fini { faits: Vec<(i64, String)>, rates: Vec<(String, String)>, etat: Etat, essai: bool },
    AideFiltre(String, String),
}

#[derive(Clone, PartialEq)]
enum Page {
    Convertir,
    Recettes,
    Cat(usize),
    Expert,
}

struct Case {
    on: bool,
    v: Reglages,
}

struct FiltreX {
    nom: String,
    image: bool,
    desc: String,
    on: bool,
    param: String,
}

enum Dialogue {
    Message(String, String),
    NomRecette(String),
    Texte(String, String),
}

struct App {
    tx: Sender<Msg>,
    rx: Receiver<Msg>,
    outils: Outils,
    caps: Caps,
    pret: bool,
    prep: f32,
    echec: Option<String>,
    materiel_teste: bool,
    en_attente: Vec<String>,
    tmp: PathBuf,
    sources: Vec<Sonde>,
    sel: usize,
    cases: HashMap<String, Case>,
    page: Page,
    cherche: String,
    // expert
    fx: Vec<FiltreX>,
    cherche_fx: String,
    venc: (bool, String),
    aenc: (bool, String),
    libre: (bool, String),
    perso: Etat,
    // destination
    ailleurs: bool,
    dossier: Option<String>,
    // calcul en cours
    cle: String,
    travail: Option<Travail>,
    erreur: Option<String>,
    commande: String,
    copie_a: Option<Instant>,
    // aperçu
    tete: f64,
    original: bool,
    cle_apercu: String,
    apercu_du: Option<Instant>,
    gen: Arc<AtomicU64>,
    image: Option<TextureHandle>,
    legende: String,
    bandes: HashMap<String, Option<(i64, i64, i64, i64)>>,
    // traitement
    ctl: Option<Arc<Controle>>,
    pause: bool,
    avance: f32,
    texte_avance: String,
    dernier: Option<String>,
    dialogue: Option<Dialogue>,
}

pub fn lancer() {
    let icone = image::load_from_memory(include_bytes!("../ressources/icone.png")).ok().map(|i| {
        let i = i.into_rgba8();
        IconData { width: i.width(), height: i.height(), rgba: i.into_raw() }
    });
    let mut v = ViewportBuilder::default().with_title("Coche FFmpeg").with_inner_size([1240.0, 670.0]).with_min_inner_size([1000.0, 600.0]).with_drag_and_drop(true);
    if let Some(i) = icone {
        v = v.with_icon(i);
    }
    let o = eframe::NativeOptions { viewport: v, centered: true, ..Default::default() };
    let r = eframe::run_native("Coche FFmpeg", o, Box::new(|cc| Ok(Box::new(App::new(cc)))));
    if let Err(e) = r {
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Error)
            .set_title("Coche FFmpeg")
            .set_description(format!("La fenêtre ne peut pas s'ouvrir : {e}\n\nMets à jour le pilote de ta carte graphique (OpenGL 2.0 ou plus est nécessaire)."))
            .show();
    }
}

fn style(ctx: &Context) {
    let mut f = FontDefinitions::default();
    // la police de Windows si elle est là, sinon celle fournie par egui
    let polices = std::env::var_os("WINDIR").map(PathBuf::from).unwrap_or_else(|| "C:\\Windows".into()).join("Fonts");
    for (nom, fichier, fam) in [("segoe", "segoeui.ttf", FontFamily::Proportional), ("consolas", "consola.ttf", FontFamily::Monospace)] {
        if let Ok(b) = std::fs::read(polices.join(fichier)) {
            f.font_data.insert(nom.into(), Arc::new(FontData::from_owned(b)));
            f.families.entry(fam).or_default().insert(0, nom.into());
        }
    }
    // symboles manquants
    if let Ok(b) = std::fs::read(polices.join("seguisym.ttf")) {
        f.font_data.insert("symboles".into(), Arc::new(FontData::from_owned(b)));
        for l in f.families.values_mut() {
            l.push("symboles".into());
        }
    }
    let gras = std::fs::read(polices.join("segoeuib.ttf")).ok();
    let mut liste = f.families[&FontFamily::Proportional].clone();
    if let Some(b) = gras {
        f.font_data.insert("gras".into(), Arc::new(FontData::from_owned(b)));
        liste.insert(0, "gras".into());
    }
    f.families.insert(FontFamily::Name("gras".into()), liste);
    ctx.set_fonts(f);
    ctx.set_theme(Theme::Dark);
    ctx.all_styles_mut(|s| {
        s.text_styles = [
            (TextStyle::Heading, FontId::new(16.0, FontFamily::Name("gras".into()))),
            (TextStyle::Body, FontId::proportional(14.0)),
            (TextStyle::Button, FontId::proportional(14.0)),
            (TextStyle::Small, FontId::proportional(12.0)),
            (TextStyle::Monospace, FontId::monospace(12.5)),
        ]
        .into();
        s.spacing.item_spacing = vec2(8.0, 6.0);
        s.spacing.button_padding = vec2(11.0, 5.0);
        s.spacing.interact_size.y = 28.0;
        s.spacing.icon_width = 17.0;
        s.spacing.scroll = style::ScrollStyle::solid();
        s.spacing.scroll.bar_width = 8.0;
        s.interaction.selectable_labels = false;
        let v = &mut s.visuals;
        v.override_text_color = None;
        v.panel_fill = FOND;
        v.window_fill = PANNEAU;
        v.window_stroke = Stroke::new(1.0, TRAIT);
        v.extreme_bg_color = SOMBRE;
        v.selection.bg_fill = AMBRE.gamma_multiply(0.45);
        v.selection.stroke = Stroke::new(1.0, AMBRE);
        v.slider_trailing_fill = true;
        let r = CornerRadius::same(4);
        for (w, fond, bord, texte) in [
            (&mut v.widgets.noninteractive, PANNEAU, TRAIT, CLAIR),
            (&mut v.widgets.inactive, RELIEF, TRAIT, CLAIR),
            (&mut v.widgets.hovered, Color32::from_rgb(0x39, 0x3c, 0x43), Color32::from_rgb(0x5b, 0x5f, 0x69), Color32::WHITE),
            (&mut v.widgets.active, SOMBRE, AMBRE, Color32::WHITE),
            (&mut v.widgets.open, RELIEF, AMBRE, CLAIR),
        ] {
            w.bg_fill = fond;
            w.weak_bg_fill = fond;
            w.bg_stroke = Stroke::new(1.0, bord);
            w.fg_stroke = Stroke::new(1.0, texte);
            w.corner_radius = r;
            w.expansion = 0.0;
        }
    });
}

fn gras(t: impl Into<String>) -> RichText {
    RichText::new(t).family(FontFamily::Name("gras".into()))
}
fn aide(t: impl Into<String>) -> RichText {
    RichText::new(t).small().color(GRIS)
}
fn principal(t: &str) -> Button<'static> {
    Button::new(gras(t).color(ENCRE)).fill(AMBRE).stroke(Stroke::NONE)
}
fn poids(n: f64) -> String {
    if n >= 1e9 {
        format!("{:.2} Go", n / 1e9).replace('.', ",")
    } else if n >= 1e5 {
        format!("{:.1} Mo", n / 1e6).replace('.', ",")
    } else {
        format!("{:.0} ko", n / 1e3)
    }
}
fn code_temps(t: f64) -> String {
    let d = (t * 10.0).round() as i64;
    format!("{}:{:02}.{}", d / 600, d / 10 % 60, d % 10)
}
fn sans_accent(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| match c {
            'à' | 'â' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' => 'i',
            'ô' | 'ö' => 'o',
            'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            '’' => '\'',
            c => c,
        })
        .collect()
}

/// Petite croix ou flèche dessinée : ne dépend d'aucune police.
fn icone(ui: &mut Ui, genre: char, bulle: &str) -> Response {
    let (r, rep) = ui.allocate_exact_size(vec2(26.0, 24.0), Sense::click());
    let c = if rep.hovered() { Color32::WHITE } else { CLAIR };
    if rep.hovered() {
        ui.painter().rect_filled(r, 4.0, Color32::from_rgb(0x39, 0x3c, 0x43));
    }
    let (m, s, d) = (r.center(), Stroke::new(1.7, c), 4.0);
    let p = ui.painter();
    match genre {
        'x' => {
            p.line_segment([m + vec2(-d, -d), m + vec2(d, d)], s);
            p.line_segment([m + vec2(-d, d), m + vec2(d, -d)], s);
        }
        _ => {
            let k = if genre == '^' { -1.0 } else { 1.0 };
            p.line(vec![m + vec2(-5.0, -2.5 * k), m + vec2(0.0, 2.5 * k), m + vec2(5.0, -2.5 * k)], s);
        }
    }
    rep.widget_info(|| WidgetInfo::labeled(WidgetType::Button, true, bulle));
    rep.on_hover_text(bulle)
}

/// Case à cocher ambre, avec titre et explication ; toute la ligne est cliquable.
fn case_titre(ui: &mut Ui, on: &mut bool, titre: &str, explication: &str, actif: bool) -> bool {
    let large = ui.available_width();
    let coul = if actif { CLAIR } else { Color32::from_rgb(0x6d, 0x71, 0x7a) };
    let t = WidgetText::from(RichText::new(titre).color(coul)).into_galley(ui, Some(TextWrapMode::Wrap), large - 30.0, TextStyle::Body);
    let a = (!explication.is_empty()).then(|| WidgetText::from(aide(explication)).into_galley(ui, Some(TextWrapMode::Wrap), large - 30.0, TextStyle::Small));
    let h = t.size().y + a.as_ref().map_or(0.0, |a| a.size().y + 1.0);
    let (r, rep) = ui.allocate_exact_size(vec2(large, h.max(20.0)), if actif { Sense::click() } else { Sense::hover() });
    let clic = rep.clicked();
    if clic {
        *on = !*on;
    }
    rep.widget_info(|| WidgetInfo::selected(WidgetType::Checkbox, actif, *on, titre));
    let b = Rect::from_min_size(pos2(r.left(), r.top() + 2.0), vec2(16.0, 16.0));
    let bord = if *on || rep.has_focus() || rep.hovered() { AMBRE } else { Color32::from_rgb(0x6a, 0x6e, 0x78) };
    ui.painter().rect(b, 3.0, if *on { AMBRE } else { SOMBRE }, Stroke::new(1.0, if actif { bord } else { TRAIT }), StrokeKind::Inside);
    if *on {
        let c = b.center();
        ui.painter().line(vec![c + vec2(-4.0, 0.0), c + vec2(-1.2, 3.2), c + vec2(4.4, -3.2)], Stroke::new(2.0, ENCRE));
    }
    let y = r.top() + t.size().y + 1.0;
    ui.painter().galley(pos2(r.left() + 26.0, r.top()), t, coul);
    if let Some(a) = a {
        ui.painter().galley(pos2(r.left() + 26.0, y), a, GRIS);
    }
    clic
}

/// Grand bouton à deux lignes : nom et explication.
fn tuile(ui: &mut Ui, large: f32, haut: f32, nom: &str, texte: &str, fort: bool) -> Response {
    let (r, rep) = ui.allocate_exact_size(vec2(large, haut), Sense::click());
    let (fond, c1, c2) = if fort {
        (if rep.hovered() { Color32::from_rgb(0xf4, 0xb4, 0x54) } else { AMBRE }, ENCRE, Color32::from_rgb(0x4b, 0x37, 0x10))
    } else {
        (if rep.hovered() { Color32::from_rgb(0x39, 0x3c, 0x43) } else { RELIEF }, Color32::WHITE, GRIS)
    };
    ui.painter().rect(r, 4.0, fond, Stroke::new(1.0, if rep.has_focus() { AMBRE } else if fort { fond } else { TRAIT }), StrokeKind::Inside);
    let a = WidgetText::from(gras(nom).color(c1)).into_galley(ui, Some(TextWrapMode::Truncate), large - 18.0, TextStyle::Body);
    let b = WidgetText::from(RichText::new(texte).small().color(c2)).into_galley(ui, Some(TextWrapMode::Wrap), large - 18.0, TextStyle::Small);
    let y = r.top() + ((haut - a.size().y - b.size().y - 2.0) / 2.0).max(4.0);
    let p = ui.painter().with_clip_rect(r);
    let h = a.size().y + 2.0;
    p.galley(pos2(r.left() + 9.0, y), a, c1);
    p.galley(pos2(r.left() + 9.0, y + h), b, c2);
    rep.widget_info(|| WidgetInfo::labeled(WidgetType::Button, true, nom));
    rep
}

fn message(titre: &str, texte: impl Into<String>) -> Option<Dialogue> {
    Some(Dialogue::Message(titre.into(), texte.into()))
}

impl App {
    fn new(cc: &eframe::CreationContext) -> Self {
        style(&cc.egui_ctx);
        let (tx, rx) = channel();
        // restes d'une session interrompue
        let temp = std::env::temp_dir();
        for e in std::fs::read_dir(&temp).into_iter().flatten().flatten() {
            let vieux = e.metadata().and_then(|m| m.modified()).is_ok_and(|d| d.elapsed().is_ok_and(|x| x > Duration::from_secs(3 * 86400)));
            if vieux && e.file_name().to_string_lossy().starts_with("coche-ffmpeg-") {
                let _ = std::fs::remove_dir_all(e.path());
            }
        }
        let tmp = temp.join(format!("coche-ffmpeg-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&tmp);
        let (t, c) = (tx.clone(), cc.egui_ctx.clone());
        std::thread::spawn(move || {
            let r = installer(|f| {
                let _ = t.send(Msg::Avancee(f));
                c.request_repaint();
            });
            let r = r.and_then(|o| {
                let caps = capacites(&o);
                if caps.encodeurs.is_empty() {
                    let (_, _, e) = lire(&o.ffmpeg, &["-version"]);
                    return Err(format!("ffmpeg ne démarre pas. Un antivirus le bloque peut-être.\n{e}"));
                }
                Ok((o, caps))
            });
            let suite = r.as_ref().ok().cloned();
            let _ = t.send(Msg::Pret(r));
            c.request_repaint();
            if let Some((o, caps)) = suite {
                let (h, hevc) = tester_materiel(&o, &caps);
                let _ = t.send(Msg::Materiel(h, hevc));
                c.request_repaint();
            }
        });
        let perso = std::fs::read_to_string(fichier_recettes()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        App {
            tx,
            rx,
            outils: Outils::default(),
            caps: Caps::default(),
            pret: false,
            prep: 0.0,
            echec: None,
            materiel_teste: false,
            en_attente: std::env::args_os().skip(1).map(|a| std::path::absolute(&a).unwrap_or(a.into()).to_string_lossy().into_owned()).collect(),
            tmp,
            sources: vec![],
            sel: 0,
            cases: catalogue().options.iter().map(|o| (o.id.clone(), Case { on: false, v: defauts(&o.id) })).collect(),
            page: Page::Convertir,
            cherche: String::new(),
            fx: vec![],
            cherche_fx: String::new(),
            venc: (false, "libx264".into()),
            aenc: (false, "aac".into()),
            libre: (false, String::new()),
            perso,
            ailleurs: false,
            dossier: None,
            cle: "?".into(),
            travail: None,
            erreur: None,
            commande: String::new(),
            copie_a: None,
            tete: 0.0,
            original: false,
            cle_apercu: String::new(),
            apercu_du: None,
            gen: Arc::new(AtomicU64::new(0)),
            image: None,
            legende: "L'aperçu apparaîtra ici".into(),
            bandes: HashMap::new(),
            ctl: None,
            pause: false,
            avance: 0.0,
            texte_avance: String::new(),
            dernier: None,
            dialogue: None,
        }
    }

    fn courant(&self) -> Option<&Sonde> {
        self.sources.get(self.sel)
    }
    fn coche(&self, id: &str) -> bool {
        self.cases.get(id).is_some_and(|c| c.on)
    }
    fn dispo(&self, o: &Opt) -> bool {
        if o.id == "materiel" { self.caps.hw.is_some() } else { !self.pret || o.filtres.iter().all(|f| self.caps.filtres.contains_key(f)) }
    }

    fn etat(&self) -> Etat {
        catalogue().options.iter().filter(|o| self.coche(&o.id) && self.dispo(o)).map(|o| (o.id.clone(), Value::Object(self.cases[&o.id].v.clone()))).collect()
    }
    fn nb_expert(&self) -> usize {
        self.fx.iter().filter(|f| f.on).count() + self.venc.0 as usize + self.aenc.0 as usize + self.libre.0 as usize
    }
    fn expert(&self) -> Res<Expert> {
        Ok(Expert {
            filtres: self.fx.iter().filter(|f| f.on).map(|f| (f.nom.clone(), f.param.trim().to_string())).collect(),
            venc: self.venc.0.then(|| self.venc.1.clone()),
            aenc: self.aenc.0.then(|| self.aenc.1.clone()),
            libre: if self.libre.0 { decouper_ligne(&self.libre.1)? } else { vec![] },
        })
    }
    fn dossier_choisi(&self) -> Option<&str> {
        if self.ailleurs { self.dossier.as_deref() } else { None }
    }

    fn cocher(&mut self, id: &str, on: bool) {
        if on {
            if let Some(g) = option(id).and_then(|o| o.groupe.clone()) {
                for o in &catalogue().options {
                    if o.id != id && o.groupe.as_ref() == Some(&g) {
                        self.cases.get_mut(&o.id).unwrap().on = false;
                    }
                }
            }
        }
        if let Some(c) = self.cases.get_mut(id) {
            c.on = on;
        }
    }

    fn appliquer(&mut self, d: &Etat) {
        for c in self.cases.values_mut() {
            c.on = false;
        }
        for f in &mut self.fx {
            f.on = false;
        }
        (self.venc.0, self.aenc.0, self.libre.0) = (false, false, false);
        for (k, v) in d {
            if option(k).is_some_and(|o| self.dispo(o)) {
                self.cases.insert(k.clone(), Case { on: true, v: completer(k, v) });
            }
        }
    }

    // ------------------------------------------------------------ fichiers
    fn importer(&mut self, ctx: &Context) {
        let tous: Vec<&str> = EXT_AV.iter().chain(EXT_IMAGE).copied().collect();
        if let Some(l) = rfd::FileDialog::new()
            .set_title("Importer des fichiers")
            .add_filter("Vidéos, sons et images", &tous)
            .add_filter("Tous les fichiers", &["*"])
            .pick_files()
        {
            self.ajouter(l.iter().map(|p| p.to_string_lossy().into_owned()).collect(), ctx);
        }
    }

    fn ajouter(&mut self, l: Vec<String>, ctx: &Context) {
        if self.ctl.is_some() || l.is_empty() {
            return;
        }
        if !self.pret {
            self.en_attente.extend(l);
            return;
        }
        self.dernier = None;
        self.texte_avance.clear();
        let deja: Vec<String> = self.sources.iter().map(|s| s.chemin.clone()).collect();
        let (o, tx, ctx) = (self.outils.clone(), self.tx.clone(), ctx.clone());
        std::thread::spawn(move || {
            let mut rates = vec![];
            for c in l {
                if Path::new(&c).is_dir() || deja.contains(&c) {
                    continue;
                }
                match sonder(&o, &c) {
                    Ok(s) => {
                        let _ = tx.send(Msg::Sonde(s));
                    }
                    Err(_) => rates.push(nom_fichier(&c)),
                }
                ctx.request_repaint();
            }
            if !rates.is_empty() {
                let _ = tx.send(Msg::Illisibles(rates));
                ctx.request_repaint();
            }
        });
    }

    fn choisir(&mut self, i: usize) {
        self.sel = i.min(self.sources.len().saturating_sub(1));
        self.tete = self.courant().map_or(0.0, |s| s.duree * 0.3);
    }

    // ------------------------------------------------------------ calculs
    fn recalculer(&mut self, ctx: &Context) {
        let e = self.etat();
        let nx = self.nb_expert();
        let x = self.expert();
        let chemins: Vec<&str> = self.sources.iter().map(|s| s.chemin.as_str()).collect();
        let fx: Vec<_> = self.fx.iter().filter(|f| f.on).map(|f| (&f.nom, &f.param)).collect();
        let bande = self.courant().and_then(|s| self.bandes.get(&s.chemin)).cloned();
        let cle = format!("{}|{chemins:?}|{}|{fx:?}|{:?}{:?}{:?}|{:?}|{bande:?}|{:?}|{}", json!(e), self.sel, self.venc, self.aenc, self.libre, self.dossier_choisi(), self.caps.hw, self.ctl.is_some());
        if cle != self.cle {
            self.cle = cle.clone();
            self.travail = None;
            self.erreur = None;
            self.commande.clear();
            if let (Some(src), true) = (self.courant(), !e.is_empty() || nx > 0) {
                match x.and_then(|x| self.construire(src, &e, &x, Apercu::Non, &self.tmp, None)) {
                    Ok(t) => {
                        self.commande = commande(&t, "ffmpeg");
                        self.travail = Some(t);
                    }
                    Err(m) => self.erreur = Some(m),
                }
            }
            if let Some(s) = self.courant() {
                if e.contains_key("bandes_auto") && s.video.is_some() && !self.bandes.contains_key(&s.chemin) && self.ctl.is_none() {
                    let (o, tx, ctx, s) = (self.outils.clone(), self.tx.clone(), ctx.clone(), s.clone());
                    self.bandes.insert(s.chemin.clone(), None);
                    std::thread::spawn(move || {
                        let _ = tx.send(Msg::Bandes(s.chemin.clone(), detecter_bandes(&o, &s)));
                        ctx.request_repaint();
                    });
                }
            }
        }
        // l'aperçu attend que les réglages se posent
        let cle = format!("{cle}{}{}", self.tete, self.original);
        if cle != self.cle_apercu {
            self.cle_apercu = cle;
            self.apercu_du = Some(Instant::now() + Duration::from_millis(350));
        }
        if let Some(q) = self.apercu_du {
            let n = Instant::now();
            if n >= q {
                self.apercu_du = None;
                self.apercevoir(ctx);
            } else {
                ctx.request_repaint_after(q - n);
            }
        }
    }

    fn construire(&self, src: &Sonde, e: &Etat, x: &Expert, apercu: Apercu, tmp: &Path, instant: Option<f64>) -> Res<Travail> {
        let seule = std::slice::from_ref(src);
        let toutes = e.contains_key("assembler") && self.sources.len() > 1 && apercu != Apercu::Image;
        construire(&Demande {
            sources: if toutes { &self.sources } else { seule },
            etat: e,
            caps: &self.caps,
            tmp,
            dossier: self.dossier_choisi(),
            apercu,
            bandes: self.bandes.get(&src.chemin).copied().flatten(),
            expert: x,
            instant,
        })
    }

    fn apercevoir(&mut self, ctx: &Context) {
        let Some(src) = self.courant() else {
            self.image = None;
            self.legende = "L'aperçu apparaîtra ici".into();
            return;
        };
        if self.ctl.is_some() {
            return;
        }
        let g = self.gen.fetch_add(1, Ordering::SeqCst) + 1;
        if src.video.is_none() {
            self.image = None;
            self.legende = "Fichier audio : pas d'image à montrer".into();
            return;
        }
        let d = self.tmp.join(format!("apercu-{g}"));
        let _ = std::fs::create_dir_all(&d);
        let (mut e, mut x) = (self.etat(), self.expert().unwrap_or_default());
        if self.original {
            e = e.into_iter().filter(|(k, _)| ["debut", "fin", "miniature"].contains(&k.as_str())).collect();
            x = Expert::default();
        }
        match self.construire(src, &e, &x, Apercu::Image, &d, Some(self.tete)) {
            Err(m) => {
                self.legende = m;
                let _ = std::fs::remove_dir_all(&d);
            }
            Ok(t) => {
                let (o, tx, ctx, gen) = (self.outils.clone(), self.tx.clone(), ctx.clone(), self.gen.clone());
                std::thread::spawn(move || {
                    let i = image_apercu(&o, &t, &|| gen.load(Ordering::SeqCst) != g);
                    let _ = std::fs::remove_dir_all(&t.tmp);
                    let _ = tx.send(Msg::Apercu(g, i));
                    ctx.request_repaint();
                });
            }
        }
    }

    // ------------------------------------------------------------ traitement
    fn peut_lancer(&self) -> bool {
        self.travail.is_some() && self.ctl.is_none()
    }

    fn lancer(&mut self, essai: bool, ctx: &Context) {
        let Ok(x) = self.expert() else { return };
        if self.ctl.is_some() {
            return;
        }
        let e = self.etat();
        let assemble = e.contains_key("assembler");
        let liste: Vec<Sonde> = if essai || assemble { self.courant().into_iter().cloned().collect() } else { self.sources.clone() };
        let ctl = Arc::new(Controle::default());
        self.ctl = Some(ctl.clone());
        self.gen.fetch_add(1, Ordering::SeqCst); // l'aperçu en cours ne sert plus
        (self.pause, self.dernier, self.avance) = (false, None, 0.0);
        self.texte_avance = "Préparation…".into();
        let (o, tx, ctx, tmp) = (self.outils.clone(), self.tx.clone(), ctx.clone(), self.tmp.clone());
        let (toutes, caps, dossier, mut bandes) = (self.sources.clone(), self.caps.clone(), self.dossier_choisi().map(String::from), self.bandes.clone());
        std::thread::spawn(move || {
            let (mut faits, mut rates) = (vec![], vec![]);
            let dire = |f: f32, t: String| {
                let _ = tx.send(Msg::Avance(f, t));
                ctx.request_repaint();
            };
            for (i, src) in liste.iter().enumerate() {
                if ctl.arrete() {
                    break;
                }
                let pre = if liste.len() > 1 { format!("Fichier {}/{} · ", i + 1, liste.len()) } else { String::new() };
                if e.contains_key("bandes_auto") && src.video.is_some() && !matches!(bandes.get(&src.chemin), Some(Some(_))) {
                    dire(0.0, format!("{pre}Recherche des bandes noires…"));
                    bandes.insert(src.chemin.clone(), detecter_bandes(&o, src));
                }
                // un dossier neuf à chaque fois : aucun reste du fichier précédent
                let d = tmp.join(if essai { "essai".to_string() } else { format!("travail-{i}") });
                let _ = std::fs::remove_dir_all(&d);
                let mut fait = None;
                let r = std::fs::create_dir_all(&d).map_err(|e| e.to_string()).and_then(|_| {
                    let t = construire(&Demande {
                        sources: if assemble && toutes.len() > 1 { &toutes } else { std::slice::from_ref(src) },
                        etat: &e,
                        caps: &caps,
                        tmp: &d,
                        dossier: dossier.as_deref(),
                        apercu: if essai { Apercu::Extrait } else { Apercu::Non },
                        bandes: bandes.get(&src.chemin).copied().flatten(),
                        expert: &x,
                        instant: None,
                    })?;
                    fait = Some(t.clone());
                    preparer(&o, &t, true)?;
                    for (j, et) in t.etapes.iter().enumerate() {
                        let n = if t.etapes.len() > 1 { format!("{pre}{} ({}/{})", et.titre, j + 1, t.etapes.len()) } else { format!("{pre}{}", et.titre) };
                        executer(&o, et, &d, &n, e.contains_key("doux"), &ctl, &dire)?;
                        if ctl.arrete() {
                            break;
                        }
                    }
                    Ok(t.sortie)
                });
                if ctl.arrete() || r.is_err() {
                    if let Some(t) = &fait {
                        nettoyer(t);
                    }
                }
                if !essai {
                    let _ = std::fs::remove_dir_all(&d);
                }
                if ctl.arrete() {
                    break;
                }
                match r {
                    Ok(s) => faits.push((if assemble { toutes.iter().map(|s| s.taille).sum() } else { src.taille }, s)),
                    Err(m) => rates.push((nom_fichier(&src.chemin), m)),
                }
            }
            ctl.fini.store(true, Ordering::SeqCst);
            let _ = tx.send(Msg::Fini { faits, rates, etat: e, essai });
            ctx.request_repaint();
        });
    }

    fn convertir(&mut self, cle: &str, ctx: &Context) {
        if self.ctl.is_some() || !self.pret {
            return;
        }
        if self.sources.is_empty() {
            self.dialogue = message("Aucun fichier", "Importe d'abord un fichier, avec le bouton « Importer » ou en le glissant dans la fenêtre.");
            return;
        }
        let (id, v) = etat_conversion(cle);
        self.cases.insert(id.clone(), Case { on: true, v: completer(&id, &v) });
        self.cocher(&id, true);
        self.recalculer(ctx);
        if self.peut_lancer() {
            self.lancer(false, ctx);
        } else {
            self.dialogue = message("Conversion impossible avec ces réglages", self.erreur.clone().unwrap_or_else(|| "Vérifie les cases cochées dans la colonne de droite.".into()));
        }
    }

    fn recevoir(&mut self, ctx: &Context) {
        while let Ok(m) = self.rx.try_recv() {
            match m {
                Msg::Avancee(f) => self.prep = f,
                Msg::Pret(Err(e)) => self.echec = Some(e),
                Msg::Pret(Ok((o, c))) => {
                    self.fx = c
                        .filtres
                        .iter()
                        .filter(|(_, f)| f.0 == "V->V" || f.0 == "A->A")
                        .map(|(n, f)| FiltreX { nom: n.clone(), image: f.0 == "V->V", desc: f.1.clone(), on: false, param: String::new() })
                        .collect();
                    (self.outils, self.caps, self.pret) = (o, c, true);
                    let l = std::mem::take(&mut self.en_attente);
                    self.ajouter(l, ctx);
                }
                Msg::Materiel(h, hevc) => {
                    self.materiel_teste = true;
                    (self.caps.hw, self.caps.hw_hevc) = (h, hevc);
                }
                Msg::Sonde(s) => {
                    if self.ctl.is_none() && !self.sources.iter().any(|x| x.chemin == s.chemin) {
                        self.sources.push(s);
                        if self.sources.len() == 1 {
                            self.choisir(0);
                            let d = self.sources[0].duree;
                            if !self.coche("fin") && d > 0.0 {
                                self.cases.get_mut("fin").unwrap().v.insert("v".into(), json!((d * 10.0).round() / 10.0));
                            }
                        }
                    }
                }
                Msg::Illisibles(l) => self.dialogue = message("Fichier non reconnu", format!("ffmpeg ne sait pas lire : {}", l.join(", "))),
                Msg::Apercu(g, i) => {
                    if g == self.gen.load(Ordering::SeqCst) {
                        self.legende = match i {
                            Some(i) => {
                                let c = ColorImage::from_rgba_unmultiplied([i.width() as usize, i.height() as usize], i.as_raw());
                                self.image = Some(ctx.load_texture("apercu", c, TextureOptions::LINEAR));
                                if self.original { "Image d'origine" } else { "Résultat sur une image" }
                            }
                            None => "Aperçu impossible avec ces réglages. « Essayer sur 10 s » dira pourquoi.",
                        }
                        .into();
                    }
                }
                Msg::Bandes(c, b) => {
                    self.bandes.insert(c, b);
                }
                Msg::Avance(f, t) => {
                    if self.ctl.is_some() && !self.pause {
                        (self.avance, self.texte_avance) = (f, t);
                    }
                }
                Msg::AideFiltre(n, t) => self.dialogue = Some(Dialogue::Texte(format!("Paramètres de {n}"), t)),
                Msg::Fini { faits, rates, etat, essai } => self.fini(faits, rates, etat, essai, ctx),
            }
        }
    }

    fn fini(&mut self, faits: Vec<(i64, String)>, rates: Vec<(String, String)>, etat: Etat, essai: bool, ctx: &Context) {
        let arrete = self.ctl.take().is_some_and(|c| c.arrete());
        self.cle_apercu.clear();
        if let (Some((avant, s)), false) = (faits.last(), essai) {
            let p = Path::new(s);
            self.avance = 1.0;
            self.texte_avance = if faits.len() > 1 {
                format!("{} fichiers prêts", faits.len())
            } else if p.is_dir() {
                format!("Prêt : dossier « {} », {} fichiers", nom_fichier(s), std::fs::read_dir(p).map_or(0, |d| d.count()))
            } else {
                format!("Prêt : {} · {} (origine : {})", nom_fichier(s), poids(std::fs::metadata(p).map_or(0.0, |m| m.len() as f64)), poids(*avant as f64))
            };
            self.dernier = Some(s.clone());
            if !ctx.input(|i| i.focused) {
                ctx.send_viewport_cmd(ViewportCommand::RequestUserAttention(UserAttentionType::Informational));
            }
            if etat.contains_key("ouvrir") {
                self.ouvrir(&s.clone());
            }
        } else if let Some((_, s)) = faits.first() {
            (self.avance, self.texte_avance) = (1.0, "Essai prêt".into());
            self.ouvrir(&s.clone());
        } else {
            self.avance = 0.0;
            self.texte_avance = if arrete { "Arrêté, rien n'a été enregistré" } else { "Échec" }.into();
        }
        if etat.contains_key("bip") && !arrete && !essai {
            bip();
        }
        if let [(n, m), autres @ ..] = &rates[..] {
            self.dialogue = if autres.is_empty() {
                message(&format!("ffmpeg n'a pas pu traiter « {n} »"), m)
            } else {
                message(&format!("ffmpeg n'a pas pu traiter {} fichiers", rates.len()), rates.iter().take(4).map(|(n, m)| format!("{n} :\n{m}")).collect::<Vec<_>>().join("\n\n"))
            };
        }
    }

    fn ouvrir(&mut self, c: &str) {
        if !ouvrir(c) {
            self.dialogue = message("Aucun logiciel pour ouvrir ce fichier", c);
        }
    }

    /// Fermeture demandée pendant un traitement.
    fn quitter(&mut self, ctx: &Context, cadre: &eframe::Frame) {
        let Some(c) = self.ctl.clone() else { return };
        let r = rfd::MessageDialog::new()
            .set_parent(cadre)
            .set_level(rfd::MessageLevel::Warning)
            .set_title("Un traitement est en cours")
            .set_description("Arrêter ffmpeg et fermer le logiciel ?\nLe résultat incomplet sera effacé.")
            .set_buttons(rfd::MessageButtons::YesNo)
            .show();
        if r != rfd::MessageDialogResult::Yes {
            ctx.send_viewport_cmd(ViewportCommand::CancelClose);
            ctx.request_repaint();
            return;
        }
        c.arreter();
        // laisser à ffmpeg le temps de s'arrêter, pour effacer le résultat incomplet
        let t = Instant::now();
        while !c.fini.load(Ordering::SeqCst) && t.elapsed() < Duration::from_secs(5) {
            std::thread::sleep(Duration::from_millis(20));
        }
        self.menage();
        std::process::exit(0);
    }

    fn menage(&self) {
        self.gen.fetch_add(1, Ordering::SeqCst);
        for _ in 0..10 {
            if std::fs::remove_dir_all(&self.tmp).is_ok() || !self.tmp.exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    fn ecrire_recettes(&mut self) {
        let f = fichier_recettes();
        let r = std::fs::create_dir_all(f.parent().unwrap()).and_then(|_| std::fs::write(&f, serde_json::to_string_pretty(&self.perso).unwrap_or_default()));
        if let Err(e) = r {
            self.dialogue = message("Recette non enregistrée", e.to_string());
        }
    }

    fn reperer(&mut self, k: &str) {
        let mut t = (self.tete * 10.0).round() / 10.0;
        let n = |id: &str| if self.coche(id) { self.cases[id].v["v"].as_f64() } else { None };
        let v = if k == "instants" {
            t = (t - n("debut").unwrap_or(0.0)) / n("vitesse").unwrap_or(1.0);
            if t <= 0.0 {
                return;
            }
            json!(format!("{} {}", self.cases[k].v["v"].as_str().unwrap_or(""), code_temps(t)).trim())
        } else {
            json!(t)
        };
        self.cases.get_mut(k).unwrap().v.insert("v".into(), v);
        self.cocher(k, true);
    }

    // ------------------------------------------------------------ dessin
    fn haut(&mut self, ctx: &Context) {
        TopBottomPanel::top("haut").frame(Frame::new().fill(PANNEAU).inner_margin(Margin::symmetric(12, 8))).show(ctx, |ui| {
            ui.horizontal(|ui| {
                let libre = self.ctl.is_none();
                if ui.add_enabled(libre, Button::new("+  Importer")).on_hover_text("Ajouter des fichiers (Ctrl+O)").clicked() {
                    self.importer(ctx);
                }
                ui.add_space(6.0);
                ui.label(aide(match self.sources.len() {
                    0 => String::new(),
                    1 => "1 fichier".into(),
                    n => format!("{n} fichiers"),
                }));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if let Some(c) = self.ctl.clone() {
                        if ui.add(Button::new(gras("Arrêter").color(Color32::WHITE)).fill(Color32::from_rgb(0xb3, 0x39, 0x2f))).clicked() {
                            self.texte_avance = "Arrêt…".into();
                            c.arreter();
                        }
                        if ui.button(if self.pause { "Reprendre" } else { "Pause" }).clicked() {
                            self.pause = !self.pause;
                            c.suspendre(self.pause);
                            if self.pause {
                                self.texte_avance += " · en pause";
                            }
                        }
                        return;
                    }
                    let ok = self.peut_lancer();
                    let (n, a) = (self.sources.len(), self.coche("assembler"));
                    let t = if n > 1 && a { "Regrouper".to_string() } else if n > 1 { format!("Lancer sur {n} fichiers") } else { "Lancer".into() };
                    if ui.add_enabled(ok, principal(&t)).clicked() {
                        self.lancer(false, ctx);
                    }
                    let sans = SORTIES.iter().any(|k| *k != "audio_seul" && self.coche(k));
                    if ui.add_enabled(ok && !sans, Button::new("Essayer sur 10 s")).on_hover_text("Traite 10 secondes et ouvre le résultat, sans rien enregistrer").clicked() {
                        self.lancer(true, ctx);
                    }
                });
            });
        });
        TopBottomPanel::top("fichiers").show_separator_line(false).frame(Frame::new().fill(FOND).inner_margin(Margin::same(10))).show(ctx, |ui| {
            ui.add_enabled_ui(self.ctl.is_none(), |ui| self.liste_fichiers(ui, ctx));
        });
    }

    fn liste_fichiers(&mut self, ui: &mut Ui, ctx: &Context) {
        let cadre = Frame::new().fill(SOMBRE).stroke(Stroke::new(1.0, TRAIT)).corner_radius(4.0);
        if self.sources.is_empty() {
            cadre.inner_margin(Margin::same(14)).show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.add_space(((ui.available_width() - 580.0) / 2.0).max(0.0));
                    if ui.add(principal("Importer un fichier…")).clicked() {
                        self.importer(ctx);
                    }
                    ui.label("ou glisse ici une ou plusieurs vidéos, ou des fichiers audio");
                });
                ui.set_width(ui.available_width());
            });
            return;
        }
        let (mut retirer, mut deplacer, mut choisi, mut vider) = (None, None, None, false);
        ui.horizontal_top(|ui| {
            let large = ui.available_width() - 100.0;
            cadre.show(ui, |ui| ui.vertical(|ui| {
                ui.set_width(large);
                ScrollArea::vertical().id_salt("f").max_height(108.0).show(ui, |ui| {
                    ui.spacing_mut().item_spacing.y = 0.0;
                    for (i, s) in self.sources.iter().enumerate() {
                        let (r, rep) = ui.allocate_exact_size(vec2(ui.available_width(), 32.0), Sense::click());
                        if rep.clicked() {
                            choisi = Some(i);
                        }
                        if i == self.sel {
                            ui.painter().rect_filled(r, 0.0, Color32::from_rgb(0x34, 0x30, 0x1f));
                            ui.painter().rect_filled(Rect::from_min_size(r.min, vec2(3.0, r.height())), 0.0, AMBRE);
                        } else if rep.hovered() {
                            ui.painter().rect_filled(r, 0.0, Color32::from_rgb(0x1f, 0x20, 0x24));
                        }
                        let mut l = vec![];
                        if s.image {
                            l.push("image fixe".to_string());
                        } else {
                            l.push(hms(s.duree));
                        }
                        if s.video.is_some() {
                            l.push(format!("{} × {}", s.w, s.h));
                            l.push(s.vcodec.to_uppercase());
                        }
                        if !s.image {
                            if s.ips > 0.0 {
                                l.push(format!("{} images/s", (s.ips * 10.0).round() / 10.0));
                            }
                            l.push(s.audio.first().map_or("sans son".into(), |a| format!("son {}", a.codec.to_uppercase())));
                        }
                        l.push(poids(s.taille as f64));
                        ui.scope_builder(UiBuilder::new().max_rect(r.shrink2(vec2(10.0, 0.0))).layout(Layout::right_to_left(Align::Center)), |ui| {
                            ui.spacing_mut().item_spacing.x = 4.0;
                            if icone(ui, 'x', "Retirer de la liste").clicked() {
                                retirer = Some(i);
                            }
                            if icone(ui, 'v', "Descendre").clicked() && i + 1 < self.sources.len() {
                                deplacer = Some((i, i + 1));
                            }
                            if icone(ui, '^', "Monter").clicked() && i > 0 {
                                deplacer = Some((i, i - 1));
                            }
                            ui.add_space(6.0);
                            ui.label(aide(l.join("  ·  ")));
                            ui.with_layout(Layout::left_to_right(Align::Center), |ui| ui.add(Label::new(nom_fichier(&s.chemin)).truncate()));
                        });
                    }
                });
            }));
            if ui.button("Tout vider").on_hover_text("Vider la liste").clicked() {
                vider = true;
            }
        });
        if let Some(i) = choisi {
            self.choisir(i);
        }
        if let Some((a, b)) = deplacer {
            self.sources.swap(a, b);
            self.choisir(b);
        }
        if let Some(i) = retirer {
            self.sources.remove(i);
            let n = if i < self.sel { self.sel - 1 } else { self.sel };
            self.choisir(n);
        }
        if vider {
            self.sources.clear();
            self.sel = 0;
        }
        if self.sources.is_empty() {
            self.gen.fetch_add(1, Ordering::SeqCst);
            self.image = None;
            self.legende = "L'aperçu apparaîtra ici".into();
        }
    }

    fn menu(&mut self, ctx: &Context) {
        SidePanel::left("menu").exact_width(212.0).resizable(false).frame(Frame::new().fill(PANNEAU).inner_margin(Margin::symmetric(0, 8))).show(ctx, |ui| {
            ui.add_enabled_ui(self.ctl.is_none(), |ui| {
                ui.horizontal(|ui| {
                    ui.add_space(8.0);
                    let r = ui.add(TextEdit::singleline(&mut self.cherche).hint_text("Chercher une option").desired_width(178.0).margin(Margin::symmetric(8, 6)));
                    if ctx.input_mut(|i| i.consume_key(Modifiers::CTRL, Key::F)) {
                        r.request_focus();
                    }
                });
                ui.add_space(4.0);
                ui.spacing_mut().item_spacing.y = 0.0;
                let mut l = vec![(Page::Convertir, "Convertir".to_string(), 0), (Page::Recettes, "Recettes rapides".into(), 0)];
                for (i, c) in catalogue().categories.iter().enumerate() {
                    l.push((Page::Cat(i), c.clone(), catalogue().options.iter().filter(|o| o.cat == i && self.coche(&o.id) && self.dispo(o)).count()));
                }
                l.push((Page::Expert, "Expert".into(), self.nb_expert()));
                for (p, nom, n) in l {
                    let (r, rep) = ui.allocate_exact_size(vec2(ui.available_width(), 35.0), Sense::click());
                    let ici = p == self.page && self.cherche.trim().is_empty();
                    if ici || rep.hovered() || rep.has_focus() {
                        ui.painter().rect_filled(r, 0.0, if ici { RELIEF } else { Color32::from_rgb(0x2a, 0x2c, 0x31) });
                    }
                    if ici {
                        ui.painter().rect_filled(Rect::from_min_size(r.min, vec2(3.0, r.height())), 0.0, AMBRE);
                    }
                    ui.painter().text(pos2(r.left() + 16.0, r.center().y), Align2::LEFT_CENTER, &nom, FontId::proportional(14.0), if ici { Color32::WHITE } else { GRIS });
                    if n > 0 {
                        let b = Rect::from_center_size(pos2(r.right() - 22.0, r.center().y), vec2(20.0, 18.0));
                        ui.painter().rect_filled(b, 3.0, AMBRE);
                        ui.painter().text(b.center(), Align2::CENTER_CENTER, n.to_string(), FontId::new(12.0, FontFamily::Name("gras".into())), ENCRE);
                    }
                    rep.widget_info(|| WidgetInfo::selected(WidgetType::SelectableLabel, true, ici, &nom));
                    if rep.clicked() {
                        self.page = p;
                        self.cherche.clear();
                    }
                }
            });
        });
    }

    fn droite(&mut self, ctx: &Context) {
        SidePanel::right("droite").exact_width(384.0).resizable(false).frame(Frame::new().fill(PANNEAU).inner_margin(Margin::same(12))).show(ctx, |ui| {
            ui.add_enabled_ui(self.ctl.is_none(), |ui| {
                let (r, _) = ui.allocate_exact_size(vec2(360.0, 203.0), Sense::hover());
                ui.painter().rect(r, 0.0, Color32::BLACK, Stroke::new(1.0, TRAIT), StrokeKind::Outside);
                if let Some(t) = &self.image {
                    let s = t.size_vec2();
                    let k = (r.width() / s.x).min(r.height() / s.y);
                    ui.painter().image(t.id(), Rect::from_center_size(r.center(), s * k), Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
                }
                let ok = self.courant().is_some_and(|s| s.video.is_some() && s.duree > 0.2);
                let (d, ips) = self.courant().map_or((0.0, 25.0), |s| (s.duree, s.ips));
                ui.add_enabled_ui(ok, |ui| {
                    ui.horizontal(|ui| {
                        ui.spacing_mut().slider_width = 236.0;
                        ui.add(Slider::new(&mut self.tete, 0.0..=(d - 2.0 / ips.max(1.0)).max(0.1)).show_value(false));
                        ui.label(RichText::new(format!("{} / {}", code_temps(self.tete), hms(d))).monospace().color(AMBRE));
                    });
                    ui.columns(3, |c| {
                        for (i, (t, b, k)) in [
                            ("Début ici", "La vidéo commencera à cette image", "debut"),
                            ("Fin ici", "La vidéo s'arrêtera à cette image", "fin"),
                            ("Couper ici", "Ajoute un point de découpe : un nouveau fichier commencera ici", "instants"),
                        ]
                        .into_iter()
                        .enumerate()
                        {
                            if c[i].add_sized([c[i].available_width(), 28.0], Button::new(t)).on_hover_text(b).clicked() {
                                self.reperer(k);
                            }
                        }
                    });
                });
                case_titre(ui, &mut self.original, "Voir l'original", "", true);
                ui.label(aide(&self.legende));
                ui.separator();
                ScrollArea::vertical().id_salt("resume").auto_shrink([false, false]).show(ui, |ui| self.resume(ui));
            });
        });
    }

    fn resume(&mut self, ui: &mut Ui) {
        let mut l: Vec<(String, String)> =
            catalogue().options.iter().filter(|o| self.coche(&o.id) && self.dispo(o)).map(|o| (o.titre.clone(), o.id.clone())).collect();
        l.extend(self.fx.iter().filter(|f| f.on).map(|f| (format!("Filtre {}", f.nom), format!("filtre:{}", f.nom))));
        for (on, t, k) in [(self.venc.0, "Imposer un encodeur vidéo", "x:venc"), (self.aenc.0, "Imposer un encodeur audio", "x:aenc"), (self.libre.0, "Ajouter des paramètres libres", "x:libre")] {
            if on {
                l.push((t.into(), k.into()));
            }
        }
        if l.is_empty() {
            ui.label(aide("Aucune case cochée."));
            return;
        }
        if ui.button("Tout décocher").clicked() {
            self.appliquer(&Etat::new());
            return;
        }
        ui.spacing_mut().item_spacing.y = 3.0;
        for (t, k) in l {
            ui.horizontal(|ui| {
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if icone(ui, 'x', "Décocher").clicked() {
                        match k.as_str() {
                            "x:venc" => self.venc.0 = false,
                            "x:aenc" => self.aenc.0 = false,
                            "x:libre" => self.libre.0 = false,
                            k => match k.strip_prefix("filtre:") {
                                Some(n) => self.fx.iter_mut().filter(|f| f.nom == n).for_each(|f| f.on = false),
                                None => self.cocher(k, false),
                            },
                        }
                    }
                    ui.with_layout(Layout::left_to_right(Align::Center), |ui| ui.add(Label::new(&t).truncate()));
                });
            });
        }
        ui.add_space(4.0);
        if let Some(e) = &self.erreur {
            ui.label(RichText::new(e).size(13.0).color(ERREUR));
        }
        for n in self.travail.iter().flat_map(|t| &t.notes) {
            ui.label(RichText::new(n).size(13.0).color(Color32::from_rgb(0xb4, 0xb8, 0xc1)));
        }
    }

    fn bas(&mut self, ctx: &Context) {
        TopBottomPanel::bottom("bas").frame(Frame::new().fill(PANNEAU).inner_margin(Margin::symmetric(12, 8))).show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let copie = self.copie_a.is_some_and(|t| t.elapsed() < Duration::from_millis(1500));
                    if copie {
                        ctx.request_repaint_after(Duration::from_millis(300));
                    }
                    let b = Button::new(if copie { "Copiée" } else { "Copier la commande" }).min_size(vec2(160.0, 28.0));
                    if ui.add_enabled(self.travail.is_some(), b).on_hover_text("À coller dans l'invite de commandes Windows (cmd), tant que ce logiciel est ouvert").clicked() {
                        if let Some(t) = &self.travail {
                            match preparer(&self.outils, t, false) {
                                Ok(()) => {
                                    ctx.copy_text(commande(t, &self.outils.ffmpeg.to_string_lossy()));
                                    self.copie_a = Some(Instant::now());
                                }
                                Err(e) => self.dialogue = message("Commande non copiée", e),
                            }
                        }
                    }
                    let mut t = self.commande.as_str();
                    ui.add(
                        TextEdit::singleline(&mut t)
                            .font(TextStyle::Monospace)
                            .text_color(Color32::from_rgb(0xb9, 0xc4, 0xa4))
                            .hint_text("La commande ffmpeg correspondante s'affichera ici")
                            .margin(Margin::symmetric(8, 6))
                            .desired_width(f32::INFINITY),
                    );
                });
            });
            ui.horizontal(|ui| {
                ui.set_min_height(34.0);
                ui.add_enabled_ui(self.ctl.is_none(), |ui| {
                    let mut on = self.ailleurs;
                    ui.scope(|ui| {
                        ui.set_max_width(160.0);
                        case_titre(ui, &mut on, "Enregistrer ailleurs", "", true);
                    });
                    let choisir = on && (!self.ailleurs && self.dossier.is_none());
                    self.ailleurs = on;
                    let nom = self.dossier.as_deref().map(|d| nom_fichier(d)).unwrap_or_else(|| "Choisir un dossier…".into());
                    let clic = on && ui.add(Button::new(nom).truncate().min_size(vec2(150.0, 28.0))).on_hover_text(self.dossier.clone().unwrap_or_default()).clicked();
                    if choisir || clic {
                        if let Some(d) = rfd::FileDialog::new().set_title("Dossier de destination").pick_folder() {
                            self.dossier = Some(d.to_string_lossy().into_owned());
                        }
                        self.ailleurs = self.dossier.is_some();
                    }
                });
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if let Some(d) = self.dernier.clone() {
                        if ui.button("Ouvrir le dossier").clicked() {
                            if Path::new(&d).is_dir() {
                                self.ouvrir(&d);
                            } else {
                                montrer(&d);
                            }
                        }
                        if ui.button("Ouvrir le résultat").clicked() && !Path::new(&d).is_dir() {
                            self.ouvrir(&d);
                        }
                    }
                    if !self.texte_avance.is_empty() {
                        ui.with_layout(Layout::top_down(Align::Min), |ui| {
                            ui.spacing_mut().item_spacing.y = 3.0;
                            ui.add(Label::new(&self.texte_avance).truncate()).on_hover_text(&self.texte_avance);
                            ui.add(ProgressBar::new(self.avance).desired_height(6.0).fill(AMBRE).corner_radius(3.0));
                        });
                    }
                });
            });
        });
    }

    fn centre(&mut self, ctx: &Context) {
        CentralPanel::default().frame(Frame::new().fill(FOND).inner_margin(Margin::same(14))).show(ctx, |ui| {
            ui.add_enabled_ui(self.ctl.is_none(), |ui| {
                let q = sans_accent(self.cherche.trim());
                let sel = if q.is_empty() { format!("{:?}", match &self.page { Page::Convertir => 100, Page::Recettes => 101, Page::Expert => 102, Page::Cat(i) => *i }) } else { "q".into() };
                ScrollArea::vertical().id_salt(sel).auto_shrink([false, false]).show(ui, |ui| {
                    ui.set_width(ui.available_width() - 6.0);
                    if !q.is_empty() {
                        let mots: Vec<&str> = q.split_whitespace().collect();
                        let l: Vec<&'static Opt> = catalogue()
                            .options
                            .iter()
                            .filter(|o| {
                                let mut t = format!("{} {} {}", o.titre, o.aide, o.id);
                                for x in o.champs.iter().flat_map(|c| &c.choix) {
                                    t += &format!(" {}", x.1);
                                }
                                let t = sans_accent(&t);
                                mots.iter().all(|m| t.contains(m))
                            })
                            .collect();
                        if l.is_empty() {
                            ui.label("Aucune option trouvée. Essaie un autre mot, ou cherche dans l'onglet Expert.");
                        }
                        for o in l {
                            self.ligne(ui, o);
                        }
                        return;
                    }
                    match self.page.clone() {
                        Page::Convertir => self.page_convertir(ui, ctx),
                        Page::Recettes => self.page_recettes(ui),
                        Page::Expert => self.page_expert(ui, ctx),
                        Page::Cat(i) => {
                            ui.heading(RichText::new(&catalogue().categories[i]).color(Color32::WHITE));
                            ui.add_space(4.0);
                            for o in catalogue().options.iter().filter(|o| o.cat == i) {
                                self.ligne(ui, o);
                            }
                        }
                    }
                });
            });
        });
    }

    fn ligne(&mut self, ui: &mut Ui, o: &'static Opt) {
        let dispo = self.dispo(o);
        let mut on = self.coche(&o.id) && dispo;
        let explication = if o.id != "materiel" {
            o.aide.clone()
        } else if !self.materiel_teste {
            "Vérification de la carte graphique…".into()
        } else {
            match self.caps.hw.as_deref() {
                Some(m) => format!("Testé sur cet ordinateur ({}) : beaucoup plus rapide, un peu moins fin.", match m { "nvenc" => "NVIDIA", "amf" => "AMD", _ => "Intel" }),
                None => "Aucun encodeur graphique utilisable sur cet ordinateur.".into(),
            }
        };
        let f = Frame::new().inner_margin(Margin::symmetric(10, 8)).corner_radius(4.0);
        let f = if on { f.fill(PANNEAU).stroke(Stroke::new(1.0, TRAIT)) } else { f.stroke(Stroke::new(1.0, Color32::TRANSPARENT)) };
        let r = f.show(ui, |ui| {
            ui.set_width(ui.available_width());
            if case_titre(ui, &mut on, &o.titre, &explication, dispo) {
                self.cocher(&o.id, on);
            }
            if on && !o.champs.is_empty() {
                // va à la ligne quand les réglages ne tiennent pas en largeur
                let large = |c: &Champ| match c.genre.as_str() {
                    "nombre" => 130.0,
                    "curseur" => 330.0,
                    "temps" => 210.0,
                    "texte" => 295.0,
                    "fichier" => 210.0,
                    _ => c.choix.iter().map(|x| x.1.chars().count()).max().unwrap_or(0) as f32 * 7.5 + 50.0,
                };
                let (place, mut pris) = (ui.available_width() - 26.0, 0.0);
                let mut rangs: Vec<Vec<&Champ>> = vec![vec![]];
                for c in &o.champs {
                    let l = large(c).max(120.0);
                    if pris > 0.0 && pris + l > place {
                        rangs.push(vec![]);
                        pris = 0.0;
                    }
                    pris += l;
                    rangs.last_mut().unwrap().push(c);
                }
                for rang in rangs {
                    ui.horizontal(|ui| {
                        ui.add_space(26.0);
                        for c in rang {
                            champ(ui, &o.id, c, self.cases.get_mut(&o.id).unwrap().v.get_mut(&c.cle).unwrap());
                        }
                    });
                }
            }
        });
        if on {
            let r = r.response.rect;
            ui.painter().rect_filled(Rect::from_min_size(r.min, vec2(3.0, r.height())), 1.0, AMBRE);
        }
    }

    fn grille(ui: &mut Ui, l: &[[String; 3]], n: usize, haut: f32, premier_fort: bool) -> Option<usize> {
        let mut clic = None;
        ui.spacing_mut().item_spacing = vec2(6.0, 6.0);
        let large = ((ui.available_width() - 6.0 * (n - 1) as f32) / n as f32).floor();
        for (i, rang) in l.chunks(n).enumerate() {
            ui.horizontal(|ui| {
                for (j, x) in rang.iter().enumerate() {
                    if tuile(ui, large, haut, &x[1], &x[2], premier_fort && i + j == 0).clicked() {
                        clic = Some(i * n + j);
                    }
                }
            });
        }
        clic
    }

    fn page_convertir(&mut self, ui: &mut Ui, ctx: &Context) {
        ui.heading(RichText::new("Convertir").color(Color32::WHITE));
        ui.label(aide("Un clic lance tout de suite la conversion. Le fichier d'origine est conservé, et les cases cochées ailleurs s'appliquent aussi."));
        ui.add_space(6.0);
        let mut choix = None;
        if let Some(s) = self.courant() {
            let l = propositions(s);
            if !l.is_empty() {
                ui.add(Label::new(gras(format!("Proposé pour « {} »", nom_fichier(&s.chemin))).size(15.0).color(Color32::WHITE)).truncate());
                if let Some(i) = Self::grille(ui, &l, 4, 62.0, true) {
                    choix = Some(l[i][0].clone());
                }
                ui.add_space(8.0);
            }
        }
        for (titre, l) in &catalogue().conversions {
            ui.label(gras(titre).size(15.0).color(Color32::WHITE));
            if let Some(i) = Self::grille(ui, l, 4, 54.0, false) {
                choix = Some(l[i][0].clone());
            }
            ui.add_space(8.0);
        }
        if let Some(c) = choix {
            self.convertir(&c, ctx);
        }
    }

    fn page_recettes(&mut self, ui: &mut Ui) {
        ui.heading(RichText::new("Recettes rapides").color(Color32::WHITE));
        ui.label(aide("Un clic coche les bonnes cases à ta place. Tu peux ensuite les modifier."));
        ui.add_space(6.0);
        let l: Vec<[String; 3]> = catalogue().recettes.iter().map(|r| [String::new(), r.nom.clone(), r.aide.clone()]).collect();
        if let Some(i) = Self::grille(ui, &l, 3, 60.0, false) {
            self.appliquer(&catalogue().recettes[i].etat);
        }
        ui.add_space(8.0);
        if !self.perso.is_empty() {
            ui.label(gras("Tes recettes").size(15.0).color(Color32::WHITE));
            let (mut appl, mut suppr) = (None, None);
            for (n, d) in &self.perso {
                ui.horizontal(|ui| {
                    if ui.add(Button::new(gras(n)).min_size(vec2(260.0, 30.0))).clicked() {
                        appl = d.as_object().cloned();
                    }
                    if icone(ui, 'x', "Supprimer cette recette").clicked() {
                        suppr = Some(n.clone());
                    }
                });
            }
            if let Some(d) = appl {
                self.appliquer(&d);
            }
            if let Some(n) = suppr {
                self.perso.shift_remove(&n);
                self.ecrire_recettes();
            }
            ui.add_space(8.0);
        }
        if ui.button("Enregistrer les cases cochées comme recette…").clicked() {
            self.dialogue = if self.etat().is_empty() { message("Aucune case cochée", "Coche d'abord les options à garder dans ta recette.") } else { Some(Dialogue::NomRecette(String::new())) };
        }
    }

    fn page_expert(&mut self, ui: &mut Ui, ctx: &Context) {
        ui.heading(RichText::new("Expert").color(Color32::WHITE));
        ui.label(aide("Tout le reste de ffmpeg, lu directement dans la version fournie avec ce logiciel."));
        ui.add_space(4.0);
        for (g, titre, id) in [('V', "Imposer un encodeur vidéo", "venc"), ('A', "Imposer un encodeur audio", "aenc")] {
            let v = if g == 'V' { &mut self.venc } else { &mut self.aenc };
            ui.horizontal(|ui| {
                ui.scope(|ui| {
                    ui.set_max_width(230.0);
                    case_titre(ui, &mut v.0, titre, "", true);
                });
                ui.add_enabled_ui(v.0, |ui| {
                    ComboBox::from_id_salt(id).width(220.0).height(320.0).selected_text(&v.1).show_ui(ui, |ui| {
                        for n in self.caps.encodeurs.iter().filter(|(_, e)| e.0 == g).map(|(n, _)| n) {
                            ui.selectable_value(&mut v.1, n.clone(), n);
                        }
                    })
                });
            });
        }
        ui.horizontal(|ui| {
            ui.scope(|ui| {
                ui.set_max_width(230.0);
                case_titre(ui, &mut self.libre.0, "Ajouter des paramètres libres", "", true);
            });
            ui.add_enabled(self.libre.0, TextEdit::singleline(&mut self.libre.1).hint_text("-crf 18 -tune film").margin(Margin::symmetric(8, 6)).desired_width(ui.available_width() - 20.0));
        });
        ui.add_space(8.0);
        ui.label(gras(format!("Tous les filtres ({})", self.fx.len())).size(15.0).color(Color32::WHITE));
        ui.add(TextEdit::singleline(&mut self.cherche_fx).hint_text("Chercher un filtre (nom ou description, en anglais)").margin(Margin::symmetric(8, 6)).desired_width(f32::INFINITY));
        ui.label(aide("« ? » affiche ses paramètres. Exemple pour « rotate » : angle=0.2"));
        let q = self.cherche_fx.trim().to_lowercase();
        for f in &mut self.fx {
            if !(f.on || f.nom.to_lowercase().contains(&q) || f.desc.to_lowercase().contains(&q)) {
                continue;
            }
            ui.horizontal(|ui| {
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if ui.button("?").on_hover_text("Voir les paramètres").clicked() {
                        let (o, tx, ctx, n) = (self.outils.clone(), self.tx.clone(), ctx.clone(), f.nom.clone());
                        std::thread::spawn(move || {
                            let t = lire(&o.ffmpeg, &["-hide_banner", "-h", &format!("filter={n}")]).1;
                            let _ = tx.send(Msg::AideFiltre(n, t));
                            ctx.request_repaint();
                        });
                    }
                    if f.on {
                        ui.add(TextEdit::singleline(&mut f.param).hint_text("paramètres").desired_width(170.0).margin(Margin::symmetric(8, 5)));
                    }
                    ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                        case_titre(ui, &mut f.on, &format!("{}  ({})", f.nom, if f.image { "image" } else { "son" }), &f.desc, true);
                    });
                });
            });
        }
    }

    fn dialogues(&mut self, ctx: &Context) {
        let Some(mut d) = self.dialogue.take() else { return };
        let mut garder = true;
        let r = Modal::new(Id::new("dialogue")).show(ctx, |ui| {
            ui.set_width(if matches!(d, Dialogue::Texte(..)) { 760.0 } else { 440.0 });
            match &mut d {
                Dialogue::Message(t, m) => {
                    ui.heading(RichText::new(t.as_str()).color(Color32::WHITE));
                    ScrollArea::vertical().max_height(320.0).show(ui, |ui| ui.add(Label::new(m.as_str()).selectable(true).wrap()));
                    ui.add_space(6.0);
                    if ui.button("Fermer").clicked() {
                        garder = false;
                    }
                }
                Dialogue::Texte(t, m) => {
                    ui.heading(RichText::new(t.as_str()).color(Color32::WHITE));
                    ScrollArea::both().max_height(420.0).auto_shrink([false, false]).show(ui, |ui| ui.add(Label::new(RichText::new(m.as_str()).monospace()).selectable(true).extend()));
                    ui.add_space(6.0);
                    if ui.button("Fermer").clicked() {
                        garder = false;
                    }
                }
                Dialogue::NomRecette(n) => {
                    ui.heading(RichText::new("Nom de la recette").color(Color32::WHITE));
                    let r = ui.add(TextEdit::singleline(n).desired_width(f32::INFINITY).margin(Margin::symmetric(8, 6)));
                    if !r.has_focus() && !r.lost_focus() {
                        r.request_focus();
                    }
                    let entree = r.lost_focus() && ui.input(|i| i.key_pressed(Key::Enter));
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        let ok = !n.trim().is_empty();
                        if ui.add_enabled(ok, principal("Enregistrer")).clicked() || (entree && ok) {
                            self.perso.insert(n.trim().into(), Value::Object(self.etat()));
                            self.ecrire_recettes();
                            garder = false;
                        }
                        if ui.button("Annuler").clicked() {
                            garder = false;
                        }
                    });
                }
            }
        });
        // une action du dialogue a pu en ouvrir un autre (erreur d'écriture)
        if garder && !r.should_close() && self.dialogue.is_none() {
            self.dialogue = Some(d);
        }
    }

    fn preparation(&mut self, ctx: &Context) {
        CentralPanel::default().frame(Frame::new().fill(FOND)).show(ctx, |ui| {
            ui.vertical_centered(|ui| {
                ui.add_space(ui.available_height() * 0.38);
                if let Some(e) = &self.echec {
                    ui.heading(RichText::new("Le logiciel ne peut pas démarrer").color(ERREUR));
                    ui.set_max_width(620.0);
                    ui.add(Label::new(e).selectable(true).wrap());
                } else if self.prep > 0.0 {
                    ui.heading(RichText::new("Préparation de ffmpeg…").color(Color32::WHITE));
                    ui.label(aide("Au premier lancement seulement. Rien n'est téléchargé."));
                    ui.add_space(8.0);
                    ui.add(ProgressBar::new(self.prep).desired_width(360.0).desired_height(8.0).fill(AMBRE).corner_radius(4.0));
                } else {
                    ui.spinner();
                }
            });
        });
    }
}

/// Dessine un réglage (liste, nombre, curseur, temps, texte ou fichier).
fn champ(ui: &mut Ui, id: &str, c: &Champ, v: &mut Value) {
    match c.genre.as_str() {
        "choix" => {
            let i = c.choix.iter().position(|(x, _)| x == v || (x.is_number() && x.as_f64() == v.as_f64())).unwrap_or(0);
            ComboBox::from_id_salt((id, &c.cle)).selected_text(&c.choix[i].1).width(150.0).height(360.0).show_ui(ui, |ui| {
                for (j, (x, l)) in c.choix.iter().enumerate() {
                    if ui.selectable_label(i == j, l).clicked() {
                        *v = x.clone();
                    }
                }
            });
        }
        "nombre" => {
            let mut n = v.as_f64().unwrap_or(0.0);
            let avant = !["", "ms"].contains(&c.unite.as_str());
            if avant {
                ui.label(&c.unite);
            }
            if ui.add(DragValue::new(&mut n).range(c.min..=c.max).speed(c.pas * 0.5).max_decimals(0)).on_hover_text("Clique pour taper une valeur, ou glisse").changed() {
                *v = json!((n / c.pas).round() * c.pas);
            }
            if !avant {
                ui.label(&c.unite);
            }
        }
        "curseur" => {
            let mut n = v.as_f64().unwrap_or(0.0);
            ui.spacing_mut().slider_width = 260.0;
            if ui.add(Slider::new(&mut n, c.min..=c.max).step_by(c.pas).max_decimals(2)).changed() {
                *v = json!((n * 1000.0).round() / 1000.0);
            }
        }
        "temps" => {
            let t = v.as_f64().unwrap_or(0.0);
            let d = (t * 10.0).round() as i64;
            let (mut h, mut m, mut s) = ((d / 36000) as f64, (d / 600 % 60) as f64, (d % 600) as f64 / 10.0);
            let mut ch = ui.add(DragValue::new(&mut h).range(0.0..=99.0).max_decimals(0).speed(0.05)).on_hover_text("Heures").changed();
            ui.label(":");
            ch |= ui.add(DragValue::new(&mut m).range(0.0..=59.0).max_decimals(0).speed(0.1)).on_hover_text("Minutes").changed();
            ui.label(":");
            ch |= ui.add(DragValue::new(&mut s).range(0.0..=59.9).fixed_decimals(1).speed(0.1)).on_hover_text("Secondes").changed();
            if ch {
                *v = json!(((h * 3600.0 + m * 60.0 + s) * 10.0).round() / 10.0);
            }
        }
        "texte" => {
            let mut t = v.as_str().unwrap_or("").to_string();
            if ui.add(TextEdit::singleline(&mut t).hint_text(&c.indice).desired_width(270.0).margin(Margin::symmetric(8, 6))).changed() {
                *v = json!(t);
            }
        }
        _ => {
            let f = v.as_str().unwrap_or("");
            let nom = if f.is_empty() { "Choisir un fichier…".to_string() } else { nom_fichier(f) };
            if ui.add(Button::new(nom).truncate().min_size(vec2(200.0, 28.0))).on_hover_text(f).clicked() {
                let (n, e) = match c.filtre.as_str() {
                    "image" => ("Images", EXT_IMAGE),
                    "audio" => ("Sons et vidéos", EXT_AV),
                    _ => ("Sous-titres", EXT_ST),
                };
                if let Some(p) = rfd::FileDialog::new().set_title("Choisir un fichier").add_filter(n, e).add_filter("Tous les fichiers", &["*"]).pick_file() {
                    *v = json!(p.to_string_lossy());
                }
            }
        }
    }
}

impl eframe::App for App {
    fn update(&mut self, ctx: &Context, cadre: &mut eframe::Frame) {
        self.recevoir(ctx);
        if ctx.input(|i| i.viewport().close_requested()) && self.ctl.is_some() {
            self.quitter(ctx, cadre);
        }
        let depot: Vec<String> = ctx.input(|i| i.raw.dropped_files.iter().filter_map(|f| f.path.as_ref()).map(|p| p.to_string_lossy().into_owned()).collect());
        self.ajouter(depot, ctx);
        if !self.pret {
            self.preparation(ctx);
            return;
        }
        if self.dialogue.is_none() && self.ctl.is_none() && ctx.input_mut(|i| i.consume_key(Modifiers::CTRL, Key::O)) {
            self.importer(ctx);
        }
        self.haut(ctx);
        self.bas(ctx);
        self.menu(ctx);
        self.droite(ctx);
        self.centre(ctx);
        self.dialogues(ctx);
        self.recalculer(ctx);
        if !ctx.input(|i| i.raw.hovered_files.is_empty()) && self.ctl.is_none() {
            let r = ctx.content_rect();
            let p = ctx.layer_painter(LayerId::new(Order::Foreground, Id::new("depot")));
            p.rect_filled(r, 0.0, Color32::from_black_alpha(170));
            p.text(r.center(), Align2::CENTER_CENTER, "Dépose tes fichiers ici", FontId::proportional(28.0), AMBRE);
        }
    }

    fn on_exit(&mut self, _: Option<&eframe::glow::Context>) {
        if let Some(c) = &self.ctl {
            c.arreter();
        }
        self.menage();
    }
}
