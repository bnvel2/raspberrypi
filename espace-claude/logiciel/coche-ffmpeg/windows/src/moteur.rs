//! Transforme les cases cochées en commandes ffmpeg. Aucun code graphique ici.
use crate::catalogue::{completer, option, Etat, Reglages};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

pub type Res<T> = Result<T, String>;

macro_rules! args { ($($x:expr),* $(,)?) => { vec![$(String::from($x)),*] } }

#[derive(Clone, Default)]
pub struct Caps {
    /// nom -> (« V->V », description)
    pub filtres: BTreeMap<String, (String, String)>,
    /// nom -> (V / A / S, description)
    pub encodeurs: BTreeMap<String, (char, String)>,
    /// carte graphique utilisable : nvenc, amf ou qsv
    pub hw: Option<String>,
    pub hw_hevc: bool,
}

#[derive(Clone, Default)]
pub struct Expert {
    pub filtres: Vec<(String, String)>,
    pub venc: Option<String>,
    pub aenc: Option<String>,
    pub libre: Vec<String>,
}

#[derive(Clone, Default, Debug)]
pub struct Piste {
    pub index: i64,
    pub codec: String,
    pub canaux: i64,
    pub hz: i64,
}

#[derive(Clone, Default, Debug)]
pub struct Sonde {
    /// type, codec, puis tout ce qui doit être identique pour un assemblage sans réencoder
    pub signature: Vec<Vec<String>>,
    pub chemin: String,
    pub duree: f64,
    pub taille: i64,
    pub video: Option<i64>,
    pub vcodec: String,
    pub w: i64,
    pub h: i64,
    pub ips: f64,
    pub audio: Vec<Piste>,
    pub subs: Vec<String>,
    pub hdr: bool,
    pub entrelace: bool,
    pub image: bool,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Apercu {
    Non,
    Image,
    Extrait,
}

#[derive(Clone, Debug)]
pub enum Fichier {
    Texte(PathBuf, String),
    SousTitres(PathBuf, String),
    /// police fournie avec le logiciel ; vrai = chasse fixe
    Police(PathBuf, bool),
    Dossier(PathBuf),
}

#[derive(Clone, Debug)]
pub struct Etape {
    pub titre: String,
    pub args: Vec<String>,
    pub duree: f64,
}

/// Étapes à lancer (toujours depuis le dossier `tmp`), fichier produit, remarques.
#[derive(Clone, Default, Debug)]
pub struct Travail {
    pub etapes: Vec<Etape>,
    pub sortie: String,
    pub notes: Vec<String>,
    pub fichiers: Vec<Fichier>,
    pub tmp: PathBuf,
}

impl Travail {
    fn etape(&mut self, titre: impl Into<String>, args: Vec<String>, duree: f64) {
        let mut a = args!["-hide_banner", "-nostdin", "-y"];
        a.extend(args);
        self.etapes.push(Etape { titre: titre.into(), args: a, duree: duree.max(0.1) });
    }
    fn note(&mut self, t: impl Into<String>) {
        let t = t.into();
        if !self.notes.contains(&t) {
            self.notes.push(t);
        }
    }
}

pub struct Demande<'a> {
    /// plusieurs seulement pour « assembler »
    pub sources: &'a [Sonde],
    pub etat: &'a Etat,
    pub caps: &'a Caps,
    pub tmp: &'a Path,
    pub dossier: Option<&'a str>,
    pub apercu: Apercu,
    pub bandes: Option<(i64, i64, i64, i64)>,
    pub expert: &'a Expert,
    pub instant: Option<f64>,
}

// ---------------------------------------------------------------- petits outils

fn rogne(s: String) -> String {
    if s.contains('.') { s.trim_end_matches('0').trim_end_matches('.').to_string() } else { s }
}

/// Comme « %.{n}g » en C.
fn gn(x: f64, n: i32) -> String {
    if x == 0.0 || !x.is_finite() {
        return "0".into();
    }
    let e = x.abs().log10().floor() as i32;
    rogne(format!("{:.*}", (n - 1 - e).max(0) as usize, x))
}
fn g(x: f64) -> String {
    gn(x, 6)
}
fn pair(n: f64) -> i64 {
    ((n / 2.0).round_ties_even() as i64 * 2).max(2)
}
fn s3(x: f64) -> String {
    format!("{x:.3}")
}
/// Valeur d'un champ telle qu'écrite dans une commande.
fn brut(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        v => v.to_string(),
    }
}
fn nombre(v: &Value) -> f64 {
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse().ok())).unwrap_or(0.0)
}

pub fn nom_fichier(c: &str) -> String {
    Path::new(c).file_name().map(|x| x.to_string_lossy().into_owned()).unwrap_or_else(|| c.into())
}
fn tronc(c: &str) -> String {
    Path::new(c).file_stem().map(|x| x.to_string_lossy().into_owned()).unwrap_or_default()
}
fn extension(c: &str) -> String {
    Path::new(c).extension().map(|x| format!(".{}", x.to_string_lossy().to_lowercase())).unwrap_or_default()
}
fn joindre(d: &str, f: &str) -> String {
    Path::new(d).join(f).to_string_lossy().into_owned()
}
fn chaine(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// Ne jamais écraser un fichier existant.
fn libre(c: &str) -> String {
    let p = Path::new(c);
    if !p.exists() {
        return c.into();
    }
    let ext = p.extension().map(|x| format!(".{}", x.to_string_lossy())).unwrap_or_default();
    let base = &c[..c.len() - ext.len()];
    (2..).map(|n| format!("{base}_{n}{ext}")).find(|c| !Path::new(c).exists()).unwrap()
}

fn atempo(mut v: f64) -> Vec<String> {
    let mut r = vec![];
    while v > 2.0 {
        r.push("atempo=2".to_string());
        v /= 2.0;
    }
    while v < 0.5 {
        r.push("atempo=0.5".to_string());
        v /= 0.5;
    }
    if (v - 1.0).abs() > 1e-6 {
        r.push(format!("atempo={}", g(v)));
    }
    r
}

fn place(pos: &str, w: &str, h: &str, gw: &str, gh: &str, m: i64) -> (String, String) {
    let x = |c: char| match c {
        'g' => format!("{m}"),
        'd' => format!("{gw}-{w}-{m}"),
        _ => format!("({gw}-{w})/2"),
    };
    if pos == "c" {
        return (x('c'), format!("({gh}-{h})/2"));
    }
    let mut c = pos.chars();
    let v = c.next().unwrap_or('b');
    (x(c.next().unwrap_or('c')), if v == 'b' { format!("{gh}-{h}-{m}") } else { format!("{m}") })
}

pub fn lire_instants(texte: &str) -> Res<Vec<f64>> {
    let mut r: Vec<f64> = vec![];
    for m in texte.split(|c: char| c.is_whitespace() || c == ';').filter(|m| !m.is_empty()) {
        let err = || format!("Instant « {m} » non compris. Écris par exemple 1:30 ou 1:05:00.");
        let net = m.replace(',', ".");
        let p: Vec<&str> = net.trim_matches('.').split(':').collect();
        if p.len() > 3 {
            return Err(err());
        }
        let mut x = 0.0;
        for q in p {
            if q.is_empty() || !q.chars().all(|c| c.is_ascii_digit() || c == '.') {
                return Err(err());
            }
            x = x * 60.0 + q.parse::<f64>().map_err(|_| err())?;
        }
        if x > 0.0 {
            r.push(x);
        }
    }
    r.sort_by(f64::total_cmp);
    r.dedup();
    Ok(r)
}

const CONTENEURS: [&str; 12] = [".mp4", ".m4v", ".mkv", ".mov", ".webm", ".avi", ".mpg", ".wmv", ".flv", ".ts", ".3gp", ".ogv"];
/// ce que MP4 et MOV acceptent en simple copie
const COPIE_V: [&str; 7] = ["h264", "hevc", "av1", "mpeg4", "mpeg2video", "prores", "mjpeg"];
const COPIE_A: [&str; 5] = ["aac", "mp3", "ac3", "eac3", "alac"];
const SANS_ST: [&str; 7] = [".avi", ".mpg", ".wmv", ".flv", ".ts", ".3gp", ".ogv"];
pub const SORTIES: [&str; 6] = ["audio_seul", "gif", "images", "miniature", "planche", "st_extraire"];

fn encodeur(v: &str) -> &'static str {
    match v {
        "h265" => "libx265",
        "av1" => "libsvtav1",
        "vp9" => "libvpx-vp9",
        "prores" => "prores_ks",
        "mpeg2" => "mpeg2video",
        "wmv2" => "wmv2",
        "theora" => "libtheora",
        _ => "libx264",
    }
}

/// Réglage de qualité constante des encodeurs de carte graphique.
pub fn qualite_materiel(enc: &str, q: i64) -> Vec<String> {
    let q = q.to_string();
    if enc.ends_with("nvenc") {
        args!["-rc", "vbr", "-cq", q, "-b:v", "0"]
    } else if enc.ends_with("amf") {
        args!["-rc", "cqp", "-qp_i", q.clone(), "-qp_p", q]
    } else {
        args!["-global_quality", q]
    }
}
pub fn pixels_materiel(enc: &str) -> &'static str {
    if enc.ends_with("nvenc") { "yuv420p" } else { "nv12" }
}

// ---------------------------------------------------------------- lecture de ffprobe

fn fr(v: &Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => match s.split_once('/') {
            Some((a, b)) => match (a.parse::<f64>(), b.parse::<f64>()) {
                (Ok(a), Ok(b)) if b != 0.0 => a / b,
                _ => 0.0,
            },
            None => s.parse().unwrap_or(0.0),
        },
        _ => 0.0,
    }
}
fn ou(a: f64, b: f64) -> f64 {
    if a != 0.0 { a } else { b }
}

pub fn analyser(json: &str, chemin: &str) -> Res<Sonde> {
    let d: Value = serde_json::from_str(json).unwrap_or(Value::Null);
    let vide = vec![];
    let flux = d["streams"].as_array().unwrap_or(&vide);
    if flux.is_empty() {
        return Err("Ce fichier n'est pas une vidéo, un son ou une image lisible par ffmpeg.".into());
    }
    let fmt = &d["format"];
    let txt = |v: &Value| v.as_str().unwrap_or("").to_string();
    let mut s = Sonde { chemin: chemin.into(), duree: fr(&fmt["duration"]), taille: fr(&fmt["size"]) as i64, ..Default::default() };
    for x in flux {
        let t = x["codec_type"].as_str().unwrap_or("");
        if t == "video" || t == "audio" {
            s.signature.push(
                ["codec_type", "codec_name", "width", "height", "pix_fmt", "r_frame_rate", "time_base", "sample_rate", "channels", "extradata_hash", "side_data_list"]
                    .iter()
                    .map(|k| brut(&x[*k]))
                    .collect(),
            );
        }
        let index = x["index"].as_i64().unwrap_or(0);
        if t == "video" && x["disposition"]["attached_pic"].as_i64().unwrap_or(0) == 0 && s.video.is_none() {
            let (mut w, mut h) = (x["width"].as_i64().unwrap_or(0), x["height"].as_i64().unwrap_or(0));
            let rot = x["side_data_list"].as_array().unwrap_or(&vide).iter().find(|y| !y["rotation"].is_null()).map(|y| fr(&y["rotation"]) as i64).unwrap_or(0);
            if rot.abs() % 180 == 90 {
                std::mem::swap(&mut w, &mut h);
            }
            s.video = Some(index);
            s.vcodec = txt(&x["codec_name"]);
            (s.w, s.h) = (w, h);
            s.ips = ou(ou(fr(&x["avg_frame_rate"]), fr(&x["r_frame_rate"])), 25.0);
            s.hdr = matches!(x["color_transfer"].as_str(), Some("smpte2084" | "arib-std-b67"));
            s.entrelace = matches!(x["field_order"].as_str(), Some("tt" | "bb" | "tb" | "bt"));
            s.duree = ou(s.duree, fr(&x["duration"]));
            let n = fmt["format_name"].as_str().unwrap_or("");
            s.image = n.ends_with("_pipe") || n == "image2";
        } else if t == "audio" {
            s.audio.push(Piste {
                index,
                codec: txt(&x["codec_name"]),
                canaux: x["channels"].as_i64().unwrap_or(2),
                hz: ou(fr(&x["sample_rate"]), 48000.0) as i64,
            });
        } else if t == "subtitle" {
            s.subs.push(txt(&x["codec_name"]));
        }
    }
    Ok(s)
}

/// Réunit plusieurs mesures de `cropdetect` et garde le cadre le plus large.
pub fn cadre_commun(cadres: &[(i64, i64, i64, i64)], src: &Sonde) -> Option<(i64, i64, i64, i64)> {
    let x = cadres.iter().map(|c| c.2).min()?;
    let y = cadres.iter().map(|c| c.3).min()?;
    let x2 = cadres.iter().map(|c| c.2 + c.0).max()?;
    let y2 = cadres.iter().map(|c| c.3 + c.1).max()?;
    let (w, h) = ((x2 - x) / 2 * 2, (y2 - y) / 2 * 2);
    if w < 32 || h < 32 || (w >= src.w - 2 && h >= src.h - 2) { None } else { Some((w, h, x, y)) }
}

// ---------------------------------------------------------------- construction

struct Cases(HashMap<String, Reglages>);
impl Cases {
    fn a(&self, k: &str) -> bool {
        self.0.contains_key(k)
    }
    fn s(&self, k: &str, c: &str) -> String {
        self.0.get(k).and_then(|r| r.get(c)).map(brut).unwrap_or_default()
    }
    fn v(&self, k: &str) -> String {
        self.s(k, "v")
    }
    fn n(&self, k: &str, c: &str) -> f64 {
        self.0.get(k).and_then(|r| r.get(c)).map(nombre).unwrap_or(0.0)
    }
    fn i(&self, k: &str, c: &str) -> i64 {
        self.n(k, c) as i64
    }
}

fn lier(fc: &str, src: &Sonde, i: usize) -> String {
    fc.replace("{L}", &i.to_string()).replace("{V}", &format!("0:{}", src.video.unwrap_or(0)))
}

fn passe_stab(t: &mut Travail, entree: &[String], src: &Sonde, stab: &str, duree: f64) {
    let mut a = entree.to_vec();
    a.extend(args!["-map", format!("0:{}", src.video.unwrap_or(0)), "-vf", stab, "-an", "-f", "null", "-"]);
    t.etape("Analyse des tremblements", a, duree);
}

/// Retire son et sous-titres de la première passe (l'image seule compte).
fn sans_son(s: &[String]) -> Vec<String> {
    let (mut r, mut i, mut map_vue) = (vec![], 0, false);
    while i < s.len() {
        match s[i].as_str() {
            "-an" => i += 1,
            "-af" | "-c:s" | "-metadata:s:s:0" => i += 2,
            "-filter_complex" => {
                // la sortie [a] doit être branchée quelque part : on la jette
                let g: Vec<&str> = s[i + 1].split(';').filter(|x| !["[a]", "[mus]", "[voix]"].iter().any(|f| x.ends_with(f))).collect();
                if !g.is_empty() {
                    r.extend(args!["-filter_complex", g.join(";")]);
                }
                i += 2;
            }
            "-map" if map_vue => i += 2,
            x => {
                map_vue |= x == "-map";
                r.push(s[i].clone());
                i += 1;
            }
        }
    }
    r
}

pub fn construire(d: &Demande) -> Res<Travail> {
    let mut o = Cases(d.etat.iter().filter(|(k, _)| option(k).is_some()).map(|(k, v)| (k.clone(), completer(k, v))).collect());
    let mut t = Travail { tmp: d.tmp.to_path_buf(), ..Default::default() };
    let titre_de = |k: &str| option(k).map(|o| o.titre.clone()).unwrap_or_default();
    let (caps, ex, tmp) = (d.caps, d.expert, d.tmp);
    let mut src = d.sources.first().ok_or("Importe d'abord un fichier.")?.clone();
    let mut nom = tronc(&src.chemin);
    let mut ext0 = extension(&src.chemin);
    let dossier = d.dossier.map(String::from).unwrap_or_else(|| Path::new(&src.chemin).parent().map(chaine).unwrap_or_default());
    let hw = if o.a("materiel") { caps.hw.clone() } else { None };
    let (img, extrait) = (d.apercu == Apercu::Image, d.apercu == Apercu::Extrait);

    for k in ["musique", "remplacer_son", "logo", "st_incruster", "st_piste"] {
        if o.a(k) && !Path::new(&o.s(k, "f")).is_file() {
            t.note(format!("« {} » : choisis le fichier à utiliser.", titre_de(k)));
            o.0.remove(k);
        }
    }
    for (k, c) in [("texte", "t"), ("titre", "v"), ("auteur", "v")] {
        if o.a(k) && o.s(k, c).trim().is_empty() {
            t.note(format!("« {} » : le texte est vide.", titre_de(k)));
            o.0.remove(k);
        }
    }

    // -- assemblage préalable, en qualité quasi parfaite
    let assemble = o.a("assembler") && d.sources.len() > 1;
    if assemble && !img {
        src = assembler(&mut t, d.sources, tmp)?;
        ext0 = extension(&src.chemin);
        nom += "_assemblé";
    } else if o.a("assembler") && !assemble {
        t.note("Assembler : importe au moins deux fichiers.");
    }

    let (vid, son) = (src.video.is_some(), !src.audio.is_empty());
    let mut mode: Option<&str> = if img { None } else { SORTIES.into_iter().find(|k| o.a(k)) };
    if let Some(m) = mode {
        if !vid && ["gif", "images", "miniature", "planche"].contains(&m) {
            return Err(format!("« {} » a besoin d'une vidéo : ce fichier ne contient que du son.", titre_de(m)));
        }
    }
    if mode == Some("st_extraire") {
        if src.subs.is_empty() {
            return Err("Ce fichier ne contient pas de sous-titres à extraire.".into());
        }
        t.sortie = libre(&joindre(&dossier, &format!("{nom}.srt")));
        let a = args!["-i", src.chemin, "-map", "0:s:0", "-c:s", "srt", t.sortie.clone()];
        t.etape("Extraction des sous-titres", a, src.duree);
        return Ok(t);
    }
    if mode == Some("audio_seul") && !son && !o.a("remplacer_son") && !o.a("musique") {
        return Err("Ce fichier ne contient pas de son à extraire.".into());
    }
    if !vid && mode.is_none() {
        mode = Some("audio_seul");
        if o.a("format") {
            t.note("Ce fichier ne contient que du son : le résultat sera un fichier audio.");
        }
        o.0.remove("format");
        let e = match ext0.as_str() {
            x @ (".mp3" | ".m4a" | ".ogg" | ".opus" | ".flac" | ".wav") => &x[1..],
            _ => "mp3",
        };
        o.0.insert("audio_seul".into(), [("v".to_string(), Value::from(e))].into_iter().collect());
    }
    let audio_seul = mode == Some("audio_seul");
    if audio_seul && o.a("muet") {
        return Err("« Supprimer le son » ne laisserait rien : le résultat est un fichier audio.".into());
    }

    // -- durée
    let total = src.duree;
    let mut debut = if o.a("debut") { o.n("debut", "v") } else { 0.0 };
    let mut fin = if o.a("fin") { o.n("fin", "v") } else { total };
    if total > 0.0 && debut >= total {
        return Err("Le début choisi est après la fin de la vidéo.".into());
    }
    if total > 0.0 && fin > total {
        fin = total;
    }
    if o.a("fin") && fin <= debut {
        return Err("La fin choisie est avant le début.".into());
    }
    let mut duree = (fin - debut).max(0.0);
    let vit = if o.a("vitesse") { o.n("vitesse", "v") } else { 1.0 };
    let dref = duree / vit; // durée réelle, pour le calcul du poids
    if extrait && duree > 10.0 * vit {
        if !o.a("debut") && total > 60.0 && !o.a("fondu") {
            debut += total * 0.2;
        }
        duree = 10.0 * vit;
    }
    let dsortie = duree / vit;
    let coupe = debut > 0.0 || (duree > 0.0 && duree < total - 0.05);
    let mut entree: Vec<String> = vec![];
    if debut > 0.0 {
        entree.extend(args!["-ss", g(debut)]);
    }
    if coupe {
        entree.extend(args!["-t", rogne(s3(duree))]);
    }
    let mut inst = d.instant.unwrap_or(if o.a("miniature") { o.n("miniature", "v") } else { debut + duree * 0.3 });
    if total > 0.0 && inst >= total {
        inst = total * 0.9;
    }
    let decal = if img { inst } else { debut };

    // -- filtres vidéo
    let mut vf: Vec<String> = vec![];
    let (mut w, mut h) = (src.w, src.h);
    let mut logo: Vec<String> = vec![];
    let mut fc = String::new();
    let mut stab: Option<String> = None;
    let fixe = img || matches!(mode, Some("miniature" | "planche" | "images"));
    if vid && !audio_seul {
        if o.a("desentrelacer") {
            vf.push("yadif".into());
        } else if src.entrelace && d.apercu == Apercu::Non {
            t.note("Cette vidéo est entrelacée : coche « Supprimer l'effet de peigne ».");
        }
        if o.a("bandes_auto") {
            if let Some(b) = d.bandes {
                (w, h) = (b.0, b.1);
                vf.push(format!("crop={}:{}:{}:{}", b.0, b.1, b.2, b.3));
            } else if !img {
                t.note("Aucune bande noire détectée.");
            }
        }
        if o.a("rogner") {
            let r = |c| o.i("rogner", c);
            let (w2, h2) = ((w - r("g") - r("d")).div_euclid(2) * 2, (h - r("h") - r("b")).div_euclid(2) * 2);
            if w2 < 16 || h2 < 16 {
                return Err("Le rognage enlève toute l'image : diminue les valeurs.".into());
            }
            if (w2, h2) != (w, h) {
                vf.push(format!("crop={w2}:{h2}:{}:{}", r("g"), r("h")));
                (w, h) = (w2, h2);
            }
        }
        if o.a("zone_floue") {
            let z = |c| o.i("zone_floue", c);
            let (x, y) = (z("x").min(w - 16), z("y").min(h - 16));
            let (l, h1) = (z("l").min(w - x), z("h").min(h - y));
            vf.push(format!(
                "split[zf1][zf2];[zf2]crop={l}:{h1}:{x}:{y},scale={}:{},scale={l}:{h1}:flags=neighbor[zf3];[zf1][zf3]overlay={x}:{y}",
                (l / 24).max(2),
                (h1 / 24).max(2)
            ));
        }
        if o.a("rotation") {
            match o.v("rotation").as_str() {
                "180" => vf.push("hflip,vflip".into()),
                r => {
                    vf.push(if r == "gauche" { "transpose=2" } else { "transpose=1" }.into());
                    (w, h) = (h, w);
                }
            }
        }
        if o.a("miroir_h") {
            vf.push("hflip".into());
        }
        if o.a("miroir_v") {
            vf.push("vflip".into());
        }
        if o.a("hdr") {
            if src.hdr {
                vf.push("zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p".into());
            } else {
                t.note("Cette vidéo n'est pas en HDR : la conversion est ignorée.");
            }
        } else if src.hdr {
            t.note("Vidéo HDR : coche « Convertir une vidéo HDR » pour éviter des couleurs pâles.");
        }
        if o.a("debruiter") {
            vf.push(format!("hqdn3d={}", o.v("debruiter")));
        }
        if o.a("stabiliser") && !img && matches!(mode, None | Some("gif")) {
            if caps.filtres.contains_key("vidstabdetect") {
                // nom relatif : les « : » d'un chemin Windows seraient mal compris dans un filtre
                let mut v = vf.clone();
                v.push("vidstabdetect=shakiness=6:accuracy=12:result=mouvements.trf".into());
                stab = Some(v.join(","));
                vf.push(format!("vidstabtransform=input=mouvements.trf:smoothing={}:zoom=1,unsharp=5:5:0.4", o.v("stabiliser")));
            } else {
                vf.push("deshake".into());
            }
        }
        if o.a("taille_image") && !o.a("ratio") && mode != Some("gif") {
            let c = o.i("taille_image", "v");
            // vidéo verticale : on compte sur la largeur
            let (w2, h2) = if h >= w { (c, pair(h as f64 * c as f64 / w as f64)) } else { (pair(w as f64 * c as f64 / h as f64), c) };
            if h2 > h {
                t.note("L'image est agrandie : le poids augmente, pas la finesse.");
            }
            vf.push(format!("scale={w2}:{h2}:flags=lanczos"));
            (w, h) = (w2, h2);
        }
        if o.a("ratio") {
            let r = o.v("ratio");
            let (x, y) = r.split_once(':').map(|(a, b)| (a.parse::<f64>().unwrap_or(16.0), b.parse::<f64>().unwrap_or(9.0))).unwrap_or((16.0, 9.0));
            let m = o.s("ratio", "m");
            let (fw, fh) = (w as f64, h as f64);
            let large = fw * y > fh * x;
            let (mut w2, mut h2);
            if o.a("taille_image") {
                let p = o.n("taille_image", "v");
                (w2, h2) = if x >= y { (pair(p * x / y) as f64, p) } else { (p, pair(p * y / x) as f64) };
            } else if m == "rogner" {
                (w2, h2) = if large { (pair(fh * x / y) as f64, fh) } else { (fw, pair(fw * y / x) as f64) };
            } else {
                (w2, h2) = if large { (fw, pair(fw * y / x) as f64) } else { (pair(fh * x / y) as f64, fh) };
                // évite une image géante
                if w2.max(h2) > 1920.0 && w2.max(h2) > fw.max(fh) {
                    let k = fw.max(fh).max(1920.0) / w2.max(h2);
                    (w2, h2) = (w2 * k, h2 * k);
                }
            }
            let (w2, h2) = (pair(w2), pair(h2));
            vf.push(match m.as_str() {
                "bandes" => format!("scale={w2}:{h2}:force_original_aspect_ratio=decrease,pad={w2}:{h2}:(ow-iw)/2:(oh-ih)/2,setsar=1"),
                "rogner" => format!("scale={w2}:{h2}:force_original_aspect_ratio=increase,crop={w2}:{h2},setsar=1"),
                _ => {
                    let (a, b) = (w2 / 8 * 2, h2 / 8 * 2);
                    format!(
                        "split[bf1][bf2];[bf1]scale={a}:{b}:force_original_aspect_ratio=increase,crop={a}:{b},boxblur=12:2,scale={w2}:{h2},setsar=1[bf3];\
                         [bf2]scale={w2}:{h2}:force_original_aspect_ratio=decrease,setsar=1[bf4];[bf3][bf4]overlay=(W-w)/2:(H-h)/2"
                    )
                }
            });
            (w, h) = (w2, h2);
        }
        if o.a("couleurs_auto") {
            vf.push(if img { "normalize" } else { "normalize=smoothing=50" }.into());
        }
        let eq: Vec<String> = [("luminosite", "brightness"), ("contraste", "contrast"), ("saturation", "saturation"), ("gamma", "gamma")]
            .iter()
            .filter(|(k, _)| o.a(k))
            .map(|(k, n)| format!("{n}={}", gn(o.n(k, "v"), 3)))
            .collect();
        if !eq.is_empty() {
            vf.push(format!("eq={}", eq.join(":")));
        }
        if o.a("temperature") {
            let s = if o.v("temperature") == "chaud" { 0.12 } else { -0.12 };
            vf.push(format!("colorbalance=rm={}:bm={}:rh={}:bh={}", s, -s, s / 2.0, -s / 2.0));
        }
        if o.a("nettete") {
            vf.push(format!("unsharp=5:5:{}", o.v("nettete")));
        }
        for (k, f) in [("nb", "hue=s=0"), ("sepia", "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131"), ("negatif", "negate")] {
            if o.a(k) {
                vf.push(f.into());
            }
        }
        if o.a("flou") {
            vf.push(format!("boxblur={}:2", o.i("flou", "v").min((w.min(h) / 5).max(1))));
        }
        if o.a("vignettage") {
            vf.push("vignette".into());
        }
        if o.a("grain") {
            vf.push(format!("noise=alls={}:allf=t", o.v("grain")));
        }
        if !fixe {
            if o.a("fluide") {
                vf.push(format!("minterpolate=fps={}:mi_mode=mci", o.v("fluide")));
            } else if o.a("ips") && mode != Some("gif") {
                vf.push(format!("fps={}", o.v("ips")));
            }
        }
        for (n, p) in &ex.filtres {
            if caps.filtres.get(n).is_some_and(|f| f.0 == "V->V") {
                vf.push(if p.is_empty() { n.clone() } else { format!("{n}={p}") });
            }
        }
        // logo : entrée supplémentaire
        if o.a("logo") {
            logo = args!["-i", o.s("logo", "f")];
            let (x, y) = place(&o.s("logo", "pos"), "w", "h", "W", "H", 20);
            let alpha = if o.n("logo", "op") != 1.0 { format!(",colorchannelmixer=aa={}", o.s("logo", "op")) } else { String::new() };
            fc = format!(
                "[{{L}}:v:0]scale={}:-2,format=rgba{alpha}[logo];[{{V}}]{{AVANT}}[fond];[fond][logo]overlay={x}:{y}:eof_action=repeat",
                pair(w as f64 * o.n("logo", "taille"))
            );
        }
        let mut apres: Vec<String> = vec![];
        let marge = (h / 30).max(8);
        if o.a("texte") {
            t.fichiers.push(Fichier::Texte(tmp.join("texte.txt"), o.s("texte", "t")));
            t.fichiers.push(Fichier::Police(tmp.join("police.ttf"), false));
            let taille = (h / o.i("texte", "taille").max(1)).max(8);
            let (x, y) = place(&o.s("texte", "pos"), "tw", "th", "w", "h", marge);
            let coul = o.s("texte", "coul");
            let bord = if coul == "black" { "white" } else { "black" };
            apres.push(format!(
                "drawtext=fontfile=police.ttf:textfile=texte.txt:expansion=none:fontsize={taille}:fontcolor={coul}:borderw={}:bordercolor={bord}@0.8:x={x}:y={y}",
                (taille / 14).max(1)
            ));
        }
        if o.a("chrono") {
            t.fichiers.push(Fichier::Police(tmp.join("police-fixe.ttf"), true));
            let (x, y) = place(&o.s("chrono", "pos"), "tw", "th", "w", "h", marge);
            apres.push(format!(
                "drawtext=fontfile=police-fixe.ttf:text='%{{pts\\:hms}}':fontsize={}:fontcolor=white:box=1:boxcolor=black@0.5:boxborderw=6:x={x}:y={y}",
                (h / 22).max(8)
            ));
        }
        if o.a("st_incruster") {
            let f = o.s("st_incruster", "f");
            let p = format!("sous-titres{}", extension(&f));
            t.fichiers.push(Fichier::SousTitres(tmp.join(&p), f));
            apres.push(if decal > 0.0 { format!("setpts=PTS+{0}/TB,subtitles={p},setpts=PTS-{0}/TB", g(decal)) } else { format!("subtitles={p}") });
        }
        if !fixe {
            if o.a("envers") {
                let poids = (w * h) as f64 * 1.5 * (if o.a("ips") { o.n("ips", "v") } else { src.ips }) * duree;
                if poids > 2.5e9 {
                    return Err(format!(
                        "Lire à l'envers demande de garder toute la vidéo en mémoire : coupe un extrait d'environ {} s au maximum, ou réduis la taille de l'image.",
                        ((duree * 2.5e9 / poids) as i64).max(1)
                    ));
                }
                apres.push("reverse".into());
            }
            if vit != 1.0 {
                apres.push(format!("setpts=PTS/{}", g(vit)));
                if vit > 1.0 && !o.a("ips") {
                    apres.push(format!("fps={}", g((src.ips * 1000.0).round() / 1000.0)));
                }
            }
            if o.a("fondu") {
                let f = o.n("fondu", "v").min(dsortie / 2.0);
                let mut x = format!("fade=t=in:d={}", g(f));
                if dsortie > 0.0 {
                    x += &format!(",fade=t=out:st={}:d={}", s3((dsortie - f).max(0.0)), g(f));
                }
                apres.push(x);
            }
        }
        if !fc.is_empty() {
            fc = fc.replace("{AVANT}", &if vf.is_empty() { "null".into() } else { vf.join(",") });
            if !apres.is_empty() {
                fc += &format!(",{}", apres.join(","));
            }
        } else {
            vf.extend(apres);
        }
    }

    entree.extend(args!["-i", src.chemin.clone()]);
    let piste_v = format!("0:{}", src.video.unwrap_or(0));

    // -- aperçu : une image fixe
    if img {
        if !vid {
            return Err("Pas d'image à montrer.".into());
        }
        let mut a = if src.image { vec![] } else { args!["-ss", format!("{:.2}", inst.max(0.0))] };
        a.extend(args!["-i", src.chemin.clone()]);
        t.sortie = chaine(&tmp.join("apercu.png"));
        let fin_c = "scale='min(640,iw)':-2";
        if !fc.is_empty() {
            a.extend(logo);
            a.extend(args!["-filter_complex", format!("{},{fin_c}[v]", lier(&fc, &src, 1)), "-map", "[v]"]);
        } else {
            vf.push(fin_c.into());
            a.extend(args!["-map", piste_v, "-vf", vf.join(",")]);
        }
        a.extend(args!["-frames:v", "1", "-update", "1", t.sortie.clone()]);
        t.etape("Aperçu", a, 0.0);
        return Ok(t);
    }

    // -- filtres audio
    let mut af: Vec<String> = vec![];
    let sonsortie = (son || o.a("musique") || o.a("remplacer_son")) && !o.a("muet") && (mode.is_none() || audio_seul);
    if sonsortie {
        if o.a("mono") {
            af.push(if son && src.audio[0].canaux == 2 { "pan=mono|c0=0.5*c0+0.5*c1" } else { "aformat=channel_layouts=mono" }.into());
        } else if o.a("stereo") {
            af.push("aformat=channel_layouts=stereo".into());
        } else if o.a("inverser_gd") {
            af.push("aformat=channel_layouts=stereo,pan=stereo|c0=c1|c1=c0".into());
        } else if o.a("karaoke") {
            af.push("aformat=channel_layouts=stereo,pan=stereo|c0=c0-c1|c1=c1-c0".into());
        }
        if o.a("decalage") {
            let ms = o.i("decalage", "v");
            af.push(if o.s("decalage", "sens") == "retard" { format!("adelay={ms}:all=1") } else { format!("atrim=start={},asetpts=PTS-STARTPTS", g(ms as f64 / 1000.0)) });
        }
        if o.a("bruit_son") {
            af.push(format!("afftdn=nr={}:nf=-35", o.v("bruit_son")));
        }
        if o.a("voix") {
            af.push("highpass=f=90,lowpass=f=9000,equalizer=f=3000:t=q:w=1:g=3".into());
        }
        if o.a("graves") {
            af.push(format!("bass=g={}", o.v("graves")));
        }
        if o.a("aigus") {
            af.push(format!("treble=g={}", o.v("aigus")));
        }
        if o.a("compresser") {
            af.push("acompressor=threshold=0.08:ratio=4:attack=10:release=250:makeup=2".into());
        }
        if o.a("silences") {
            if audio_seul {
                af.push("silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.7:stop_threshold=-45dB".into());
            } else {
                t.note("Les silences ne sont supprimés que pour un fichier audio, sinon l'image et le son se décaleraient.");
            }
        }
        if o.a("hauteur") {
            let hz = if son { src.audio[0].hz } else { 48000 };
            let k = o.n("hauteur", "v");
            af.extend([format!("aresample={hz}"), format!("asetrate={}", (hz as f64 * k) as i64), format!("aresample={hz}")]);
            af.extend(atempo(1.0 / k));
        }
        if o.a("volume") {
            af.push(format!("volume={}", o.v("volume")));
        }
        if o.a("echo") {
            af.push("aecho=0.8:0.7:400|700:0.35|0.2".into());
        }
        for (n, p) in &ex.filtres {
            if caps.filtres.get(n).is_some_and(|f| f.0 == "A->A") {
                af.push(if p.is_empty() { n.clone() } else { format!("{n}={p}") });
            }
        }
        if o.a("envers") {
            af.push("areverse".into());
        }
        af.extend(atempo(vit));
        if o.a("normaliser") {
            af.push(format!("loudnorm=I={}:TP=-1.5:LRA=11,aresample=48000", o.v("normaliser")));
        }
        if o.a("fondu_son") && dsortie > 0.0 {
            let f = o.n("fondu_son", "v").min(dsortie / 2.0);
            af.push(format!("afade=t=in:d={}", g(f)));
            if o.a("silences") && audio_seul {
                t.note("Pas de fondu final : la durée après suppression des silences n'est pas connue d'avance.");
            } else {
                af.push(format!("afade=t=out:st={}:d={}", s3((dsortie - f).max(0.0)), g(f)));
            }
        }
    }

    // -- images et GIF
    if let Some(m @ ("gif" | "images" | "miniature" | "planche")) = mode {
        let base = if vf.is_empty() { String::new() } else { vf.join(",") + "," };
        let sortir = |entree: &[String], chaine: &str, reste: Vec<String>| {
            let mut a = entree.to_vec();
            if !fc.is_empty() {
                a.extend(logo.clone());
                a.extend(args!["-filter_complex", format!("{},{chaine}[v]", lier(&fc, &src, 1)), "-map", "[v]"]);
            } else {
                a.extend(args!["-map", piste_v.clone(), "-vf", format!("{base}{chaine}")]);
            }
            a.extend(reste);
            a
        };
        match m {
            "gif" => {
                if dsortie > 30.0 {
                    t.note("GIF de plus de 30 s : il sera très lourd. Coupe un court extrait.");
                }
                t.sortie = libre(&joindre(&dossier, &format!("{nom}.gif")));
                if let Some(s) = &stab {
                    passe_stab(&mut t, &entree, &src, s, duree);
                }
                let c = format!(
                    "fps={},scale={}:-2:flags=lanczos,split[g1][g2];[g1]palettegen=stats_mode=diff[g3];[g2][g3]paletteuse=dither=bayer:bayer_scale=4",
                    o.s("gif", "ips"),
                    o.i("gif", "l").min(w)
                );
                let a = sortir(&entree, &c, args!["-an", "-loop", "0", t.sortie.clone()]);
                t.etape("Création du GIF", a, dsortie);
            }
            "miniature" => {
                let inst = o.n("miniature", "v");
                if total > 0.0 && inst >= total {
                    return Err("L'instant choisi est après la fin de la vidéo.".into());
                }
                let mut e = if inst > 0.0 { args!["-ss", g(inst)] } else { vec![] };
                e.extend(args!["-i", src.chemin.clone()]);
                t.sortie = libre(&joindre(&dossier, &format!("{nom}_image.{}", o.s("miniature", "ext"))));
                let a = sortir(&e, "null", args!["-frames:v", "1", "-update", "1", "-q:v", "2", t.sortie.clone()]);
                t.etape("Capture de l'image", a, 0.0);
            }
            "images" => {
                t.sortie = libre(&joindre(&dossier, &format!("{nom}_images")));
                t.fichiers.push(Fichier::Dossier(PathBuf::from(&t.sortie)));
                let f = if o.v("images") == "tout" { "null".into() } else { format!("fps={}:round=up:start_time=0:eof_action=pass", o.v("images")) };
                let but = joindre(&t.sortie.replace('%', "%%"), &format!("image_%05d.{}", o.s("images", "ext")));
                let a = sortir(&entree, &f, args!["-an", "-q:v", "2", but]);
                t.etape("Extraction des images", a, duree);
            }
            _ => {
                let n: f64 = o.v("planche")[..1].parse().unwrap_or(4.0);
                t.sortie = libre(&joindre(&dossier, &format!("{nom}_planche.jpg")));
                let c = format!("fps={:.6},scale=320:-2,tile={n}x{n}:padding=6:margin=6", n * n / duree.max(0.1));
                let a = sortir(&entree, &c, args!["-frames:v", "1", "-update", "1", "-q:v", "2", t.sortie.clone()]);
                t.etape("Création de la planche", a, duree);
            }
        }
        return Ok(t);
    }

    // -- conteneur et codecs
    let mut copie = false;
    let mut ext;
    let mut vcod = String::new();
    let mut acod;
    if audio_seul {
        let e = o.v("audio_seul");
        acod = match e.as_str() {
            "m4a" => "aac",
            "ogg" => "libvorbis",
            "opus" => "libopus",
            "flac" => "flac",
            "wav" => "pcm_s16le",
            _ => "libmp3lame",
        };
        ext = format!(".{e}");
    } else {
        if o.a("format") {
            let f = o.v("format");
            let (c, v) = f.split_once('_').unwrap_or(("mp4", "h264"));
            ext = format!(".{c}");
            copie = v == "copie";
            vcod = if copie { "h264".into() } else { v.into() };
        } else {
            ext = if CONTENEURS.contains(&ext0.as_str()) { ext0.clone() } else { ".mp4".into() };
            vcod = match ext.as_str() {
                ".webm" => "vp9",
                ".mpg" => "mpeg2",
                ".wmv" => "wmv2",
                ".ogv" => "theora",
                _ => "h264",
            }
            .into();
            copie = copie || ext == ext0 || src.vcodec.is_empty();
        }
        acod = match ext.as_str() {
            ".webm" => "libopus",
            ".avi" => "libmp3lame",
            ".mpg" => "mp2",
            ".wmv" => "wmav2",
            ".ogv" => "libvorbis",
            _ => "aac",
        };
        if ext == ".mov" && vcod == "prores" {
            acod = "pcm_s16le";
        }
    }
    let e = ext.as_str();
    let mp4 = [".mp4", ".mov", ".m4v"].contains(&e) && ext != ext0;
    let codec_ko = copie && mp4 && !COPIE_V.contains(&src.vcodec.as_str());
    let son_ko = copie && mp4 && son && !COPIE_A.contains(&src.audio[0].codec.as_str());
    if codec_ko {
        t.note(format!("Le codec {} n'entre pas dans ce format : l'image sera réencodée.", src.vcodec.to_uppercase()));
    }
    let decoupe = ["morceaux", "parts", "instants"].into_iter().find(|k| o.a(k));
    let precis = decoupe.is_some() && o.a("coupe_precise");
    let reenc_v = !audio_seul
        && (!vf.is_empty()
            || !fc.is_empty()
            || ex.venc.is_some()
            || o.a("qualite")
            || o.a("taille")
            || (hw.is_some() && o.a("format"))
            || !copie
            || codec_ko
            || precis
            || (coupe && !o.a("coupe_rapide"))
            || src.image);
    if !audio_seul && copie && !reenc_v && !assemble {
        t.note("Image recopiée sans perte : ce sera très rapide.");
    }
    if o.a("coupe_rapide") && reenc_v {
        t.note("« Couper sans réencoder » est sans effet ici : d'autres cases obligent à réencoder.");
    }
    if o.a("format") && o.v("format").ends_with("copie") && reenc_v {
        t.note("D'autres cases modifient l'image : elle sera réencodée en H.264.");
    }
    if ext == ".mkv" && ext0 == ".mkv" && !o.a("format") && o.a("assembler") {
        ext = ".mp4".into();
    }
    let e = ext.clone();
    let e = e.as_str();
    let reenc_a = sonsortie
        && (!af.is_empty()
            || ["debit_audio", "frequence", "musique", "remplacer_son", "taille"].iter().any(|k| o.a(k))
            || ex.aenc.is_some()
            || !copie
            || son_ko
            || audio_seul
            || (coupe && reenc_v)
            || assemble);

    // -- étiquettes, entrées et graphe
    let mut entrees = entree.clone();
    let mut nent = 1;
    let mut graphe: Vec<String> = vec![];
    let mut amap: Option<String> = None;
    let avec_logo = o.a("logo") && vid && !audio_seul;
    if avec_logo {
        entrees.extend(logo.clone());
        graphe.push(lier(&fc, &src, nent) + "[v]");
        nent += 1;
    }
    if sonsortie && (o.a("musique") || o.a("remplacer_son")) {
        let mus = o.a("musique");
        let f = o.s(if mus { "musique" } else { "remplacer_son" }, "f");
        if mus && duree > 0.0 {
            entrees.extend(args!["-stream_loop", "-1"]);
        }
        entrees.extend(args!["-i", f]);
        // borner la durée d'abord : une musique répétée sans fin remplirait la mémoire
        let mut c = if duree > 0.0 && !(mus && son) { vec![format!("atrim=duration={}", s3(duree))] } else { vec![] };
        c.extend(af.clone());
        let c = if c.is_empty() { "anull".into() } else { c.join(",") };
        let vol = o.s("musique", "vol");
        graphe.push(if mus && son {
            format!(
                "[{nent}:a:0]volume={vol},aresample=48000[mus];[0:{}]{c},aresample=48000[voix];[voix][mus]amix=inputs=2:duration=first:dropout_transition=0,volume=2[a]",
                src.audio[0].index
            )
        } else if mus {
            format!("[{nent}:a:0]volume={vol},{c}[a]")
        } else {
            format!("[{nent}:a:0]{c}[a]")
        });
        amap = Some("[a]".into());
        nent += 1;
        af.clear();
    }
    let mut st = None;
    if o.a("st_piste") && !audio_seul {
        // décalage si on coupe le début, pour rester synchrone
        let f = o.s("st_piste", "f");
        let p = tmp.join(format!("piste{}", extension(&f)));
        if debut > 0.0 {
            entrees.extend(args!["-ss", g(debut)]);
        }
        entrees.extend(args!["-i", chaine(&p)]);
        t.fichiers.push(Fichier::SousTitres(p, f));
        st = Some(nent);
    }

    let mut s: Vec<String> = vec![];
    if !audio_seul {
        s.extend(args!["-map", if avec_logo { "[v]".to_string() } else { piste_v.clone() }]);
    }
    let toutes = o.a("pistes") && amap.is_none();
    if sonsortie {
        s.extend(args!["-map", amap.clone().unwrap_or_else(|| if toutes { "0:a".into() } else { format!("0:{}", src.audio[0].index) })]);
        if !toutes && src.audio.len() > 1 {
            t.note(format!("Ce fichier a {} pistes audio : coche « Garder toutes les pistes » pour ne pas garder que la première.", src.audio.len()));
        }
    } else {
        s.push("-an".into());
    }
    if !audio_seul {
        let texte = match e {
            ".mp4" | ".m4v" | ".mov" => "mov_text",
            ".webm" => "webvtt",
            _ => "srt",
        };
        let refuse = SANS_ST.contains(&e);
        if let Some(n) = st {
            if refuse {
                t.note("Ce format n'accepte pas les sous-titres désactivables : choisis MP4 ou MKV.");
            } else {
                s.extend(args!["-map", format!("{n}:0"), "-c:s", texte, "-metadata:s:s:0", "language=fra"]);
            }
        } else if o.a("pistes") && !src.subs.is_empty() && !refuse {
            if e == ".mkv" {
                s.extend(args!["-map", "0:s", "-c:s", if src.subs.iter().all(|x| x == "mov_text") { "srt" } else { "copy" }]);
            } else if src.subs.iter().any(|x| ["hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"].contains(&x.as_str())) {
                t.note("Ces sous-titres sont des images : seul le format MKV peut les garder.");
            } else {
                s.extend(args!["-map", "0:s", "-c:s", texte]);
            }
        }
    }
    if !graphe.is_empty() {
        let mut x = args!["-filter_complex", graphe.join(";")];
        x.extend(s);
        s = x;
    }
    if !vf.is_empty() && !o.a("logo") && !audio_seul {
        s.extend(args!["-vf", vf.join(",")]);
    }
    if !af.is_empty() {
        s.extend(args!["-af", af.join(",")]);
    }

    // -- instants de découpe, comptés dans la vidéo finale
    let fois = if o.a("boucle") { o.n("boucle", "v") } else { 1.0 };
    let mut coupes: Vec<String> = vec![];
    if let (Some(dec), Apercu::Non) = (decoupe, d.apercu) {
        let lg = dsortie * fois;
        if lg <= 0.0 {
            return Err("Durée inconnue : impossible de découper.".into());
        }
        let c: Vec<f64> = match dec {
            "parts" => {
                let n = o.i("parts", "v");
                (1..n).map(|i| lg * i as f64 / n as f64).collect()
            }
            "morceaux" => {
                let m = o.n("morceaux", "v");
                (1..=(lg / m) as i64).map(|i| m * i as f64).collect()
            }
            _ => lire_instants(&o.v("instants"))?,
        };
        if dec == "instants" && c.iter().any(|x| *x >= lg - 0.05) {
            return Err(format!("Un instant de découpe dépasse la durée ({lg:.0} s)."));
        }
        coupes = c.iter().filter(|x| **x < lg - 0.05).map(|x| s3(*x)).collect();
        if coupes.is_empty() {
            return Err(if dec != "instants" { "La vidéo est plus courte qu'un morceau : il n'y a rien à découper." } else { "Écris au moins un instant de découpe, par exemple 1:30." }.into());
        }
        t.note(format!("Découpe en {} fichiers, rangés dans un nouveau dossier.", coupes.len() + 1));
    }

    // -- encodage vidéo
    let mut deux_passes = false;
    let mut ca: Vec<String> = vec![];
    let mut adebit = if o.a("debit_audio") { Some(o.i("debit_audio", "v")) } else { None };
    if !audio_seul {
        if !reenc_v {
            ca = args!["-c:v", "copy"];
        } else if let Some(x) = &ex.venc {
            ca = args!["-c:v", x.clone()];
        } else {
            let crf = if o.a("qualite") { o.i("qualite", "v") } else { 21 };
            let pre = if o.a("vitesse_enc") { o.v("vitesse_enc") } else if extrait { "veryfast".into() } else { "medium".into() };
            let mut enc = encodeur(&vcod).to_string();
            let mut hwok = false;
            if let Some(m) = &hw {
                hwok = vcod == "h264" || (vcod == "h265" && caps.hw_hevc);
                if hwok {
                    enc = format!("{}_{m}", if vcod == "h264" { "h264" } else { "hevc" });
                } else if vcod == "h265" {
                    t.note("Cette carte graphique ne sait pas encoder en H.265 : le processeur s'en charge.");
                } else {
                    t.note("La carte graphique ne sert que pour H.264 et H.265.");
                }
            }
            if !caps.encodeurs.contains_key(&enc) {
                return Err(format!("Le ffmpeg fourni ne sait pas encoder dans ce format ({enc})."));
            }
            ca = args!["-c:v", enc.clone()];
            let x26 = enc == "libx264" || enc == "libx265";
            if o.a("taille") {
                if dref <= 0.0 {
                    return Err("Durée inconnue : impossible de calculer le poids.".into());
                }
                let tot = o.n("taille", "v") * 8000.0 * 0.95 / (dref * fois); // kb/s
                let ad = *adebit.get_or_insert(if tot > 900.0 { 128 } else if tot > 400.0 { 96 } else { 64 });
                let mut debit = (tot - if sonsortie { ad as f64 } else { 0.0 }) as i64;
                let src_kb = if total > 0.0 { src.taille as f64 * 8.0 / 1000.0 / total } else { 0.0 };
                if src_kb > 0.0 && debit as f64 > src_kb * 1.1 {
                    // inutile de gonfler un fichier déjà léger
                    debit = ((src_kb * 1.1) as i64).max(100);
                    t.note("Le fichier est déjà sous cette limite : son poids ne sera pas gonflé.");
                }
                if debit < 40 {
                    return Err("Limite trop basse pour cette durée : choisis un poids plus grand ou coupe la vidéo.".into());
                }
                if (debit as f64) < (w * h) as f64 * src.ips * 0.00003 {
                    t.note("Poids très bas pour cette durée : réduis aussi la taille de l'image.");
                }
                ca.extend(args!["-b:v", format!("{debit}k")]);
                if x26 {
                    ca.extend(args!["-maxrate", format!("{}k", debit * 2), "-bufsize", format!("{}k", debit * 4)]);
                }
                deux_passes = (x26 || enc == "libvpx-vp9") && d.apercu == Apercu::Non;
            } else if hwok {
                ca.extend(qualite_materiel(&enc, crf + 2));
            } else {
                match enc.as_str() {
                    "libx264" => ca.extend(args!["-crf", crf.to_string()]),
                    "libx265" => ca.extend(args!["-crf", (crf + 2).to_string()]),
                    "libsvtav1" => ca.extend(args!["-crf", (crf + 12).to_string()]),
                    "libvpx-vp9" => ca.extend(args!["-crf", (crf + 10).to_string(), "-b:v", "0"]),
                    "libtheora" => ca.extend(args!["-q:v", match crf { 16 => "10", 20 => "9", 27 => "6", 32 => "4", _ => "8" }]),
                    "mpeg2video" | "wmv2" => ca.extend(args!["-q:v", match crf { 16 => "2", 23 => "4", 27 => "7", 32 => "12", _ => "3" }]),
                    "prores_ks" => ca.extend(args!["-profile:v", "3"]),
                    _ => {}
                }
            }
            let rang = ["ultrafast", "veryfast", "medium", "slow", "veryslow"].iter().position(|x| *x == pre).unwrap_or(2);
            if x26 {
                ca.extend(args!["-preset", pre]);
            } else if enc == "libsvtav1" {
                ca.extend(args!["-preset", ["12", "10", "8", "5", "3"][rang]]);
            } else if enc == "libvpx-vp9" {
                ca.extend(args!["-row-mt", "1", "-cpu-used", ["6", "5", "3", "2", "1"][rang]]);
            }
            ca.extend(args!["-pix_fmt", if hwok { pixels_materiel(&enc) } else if vcod == "prores" { "yuv422p10le" } else { "yuv420p" }]);
        }
        if vcod == "h265" && reenc_v && (e == ".mp4" || e == ".mov") {
            ca.extend(args!["-tag:v", "hvc1"]);
        }
        if !coupes.is_empty() && reenc_v {
            ca.extend(args!["-force_key_frames", coupes.join(",")]);
        }
    }

    // -- encodage audio
    let mut ac: Vec<String> = vec![];
    if sonsortie {
        if !reenc_a {
            ac = args!["-c:a", "copy"];
        } else {
            let enc = ex.aenc.clone().unwrap_or_else(|| acod.into());
            ac = args!["-c:a", enc.clone()];
            if enc != "flac" && enc != "pcm_s16le" {
                ac.extend(args!["-b:a", format!("{}k", adebit.unwrap_or(192))]);
            }
            if o.a("frequence") {
                let mut f = o.i("frequence", "v");
                if enc == "libopus" && (f == 22050 || f == 44100) {
                    f = 48000;
                    t.note("Opus n'accepte pas 44,1 kHz : 48 kHz sera utilisé.");
                }
                if e == ".mpg" && f < 44100 {
                    f = 48000;
                    t.note("Le format MPG demande au moins 44,1 kHz : 48 kHz sera utilisé.");
                }
                ac.extend(args!["-ar", f.to_string()]);
            }
        }
    }
    let boucle = o.a("boucle") && d.apercu == Apercu::Non;
    let morceaux = !coupes.is_empty();
    let mut fa: Vec<String> = vec![];
    if amap.is_some() && dsortie > 0.0 {
        fa.extend(args!["-t", s3(dsortie)]);
    }
    if o.a("meta_suppr") {
        fa.extend(args!["-map_metadata", "-1", "-map_metadata:s", "-1", "-fflags", "+bitexact"]);
    }
    if o.a("meta_suppr") || o.a("chapitres_suppr") {
        fa.extend(args!["-map_chapters", "-1"]);
    }
    for (k, n) in [("titre", "title"), ("auteur", "artist"), ("annee", "date")] {
        if o.a(k) {
            fa.extend(args!["-metadata", format!("{n}={}", if k == "annee" { o.i(k, "v").to_string() } else { o.v(k) })]);
        }
    }
    if o.a("web") && [".mp4", ".mov", ".m4v", ".m4a"].contains(&e) && !morceaux {
        fa.extend(args!["-movflags", "+faststart"]);
    }
    if o.a("doux") {
        let n = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2);
        fa.extend(args!["-threads", (n / 2).max(1).to_string()]);
    }
    fa.extend(ex.libre.clone());

    if src.image && !audio_seul {
        return Err("C'est une image fixe : coche « Capturer une seule image » pour la convertir ou la retoucher.".into());
    }

    // -- étapes
    if let (Some(x), true) = (&stab, reenc_v) {
        passe_stab(&mut t, &entree, &src, x, duree);
    }
    let suf = if audio_seul && ext != ext0 { "" } else { "_modifié" };
    let fin_c = if d.apercu == Apercu::Non { joindre(&dossier, &format!("{nom}{suf}{ext}")) } else { chaine(&tmp.join(format!("extrait{ext}"))) };
    let cible = chaine(&tmp.join(format!("avant-boucle{ext}")));
    if deux_passes {
        let x265 = ca.iter().any(|x| x == "libx265");
        let p = |n: u8| if x265 { args!["-x265-params", format!("pass={n}:stats=passe.log")] } else { args!["-pass:v", n.to_string(), "-passlogfile:v", "passe"] };
        let mut a = entrees.clone();
        a.extend(sans_son(&s));
        a.extend(ca.clone());
        a.extend(p(1));
        a.extend(args!["-an", "-sn", "-f", "null", "-"]);
        t.etape("Analyse pour le poids demandé", a, dsortie);
        ca.extend(p(2));
    }
    let ecrire = |t: &mut Travail| -> Vec<String> {
        if morceaux {
            t.sortie = libre(&joindre(&dossier, &format!("{nom}_morceaux")));
            t.fichiers.push(Fichier::Dossier(PathBuf::from(&t.sortie)));
            let but = joindre(&t.sortie.replace('%', "%%"), &format!("{}%03d{ext}", format!("{nom}_partie_").replace('%', "%%")));
            return args!["-f", "segment", "-segment_times", coupes.join(","), "-reset_timestamps", "1", but];
        }
        t.sortie = if d.apercu == Apercu::Non { libre(&fin_c) } else { fin_c.clone() };
        vec![t.sortie.clone()]
    };
    let mut a = entrees;
    for x in [s, ca, ac, fa] {
        a.extend(x);
    }
    a.extend(if boucle { vec![cible.clone()] } else { ecrire(&mut t) });
    t.etape(if audio_seul { "Extraction du son" } else if reenc_v { "Encodage" } else { "Copie" }, a, dsortie);
    if boucle {
        let n = fois as i64;
        let mut a = args!["-stream_loop", (n - 1).to_string(), "-i", cible, "-map", "0", "-c", "copy"];
        if o.a("web") && (e == ".mp4" || e == ".mov") && !morceaux {
            a.extend(args!["-movflags", "+faststart"]);
        }
        a.extend(ecrire(&mut t));
        t.etape(format!("Répétition ({n} fois)"), a, dsortie * fois);
    }
    Ok(t)
}

fn assembler(t: &mut Travail, sources: &[Sonde], tmp: &Path) -> Res<Sonde> {
    let s0 = &sources[0];
    let d: f64 = sources.iter().map(|s| s.duree).sum();
    if !s0.image && sources.iter().all(|s| s.signature == s0.signature && s.signature.len() <= 2) {
        let liste = tmp.join("liste.txt");
        let f = chaine(&tmp.join(format!("assemblage{}", extension(&s0.chemin))));
        let texte = sources.iter().map(|s| format!("file '{}'\n", s.chemin.replace('\'', "'\\''"))).collect();
        t.fichiers.push(Fichier::Texte(liste.clone(), texte));
        t.etape("Assemblage sans perte", args!["-f", "concat", "-safe", "0", "-i", chaine(&liste), "-map", "0", "-c", "copy", f.clone()], d);
        t.note("Fichiers identiques en format : regroupés sans réencoder.");
        let pos = |g: &str| s0.signature.iter().rposition(|x| x[0] == g).unwrap_or(0) as i64;
        let mut r = Sonde { chemin: f, duree: d, subs: vec![], taille: sources.iter().map(|s| s.taille).sum(), ..s0.clone() };
        r.video = r.video.map(|_| pos("video"));
        for x in &mut r.audio {
            x.index = pos("audio");
        }
        return Ok(r);
    }
    let vid = sources.iter().any(|s| s.video.is_some());
    if vid && !sources.iter().all(|s| s.video.is_some()) {
        return Err("Impossible d'assembler des vidéos avec des fichiers audio seuls.".into());
    }
    if sources.iter().any(|s| s.image) {
        return Err("L'assemblage ne prend que des vidéos ou des sons, pas des images fixes.".into());
    }
    let son = sources.iter().any(|s| !s.audio.is_empty());
    let (w, h) = (pair(s0.w as f64), pair(s0.h as f64));
    let ips = ou((s0.ips * 1000.0).round() / 1000.0, 25.0).min(60.0);
    let (mut a, mut gr, mut lab) = (vec![], vec![], String::new());
    for (i, s) in sources.iter().enumerate() {
        a.extend(args!["-i", s.chemin.clone()]);
        if let Some(v) = s.video {
            gr.push(format!("[{i}:{v}]scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={},format=yuv420p[v{i}]", g(ips)));
            lab += &format!("[v{i}]");
        }
        if son {
            let fmt = "aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo";
            gr.push(match s.audio.first() {
                Some(p) => format!("[{i}:{}]{fmt}[a{i}]", p.index),
                None => format!("anullsrc=r=48000:cl=stereo,atrim=duration={},{fmt}[a{i}]", s3(s.duree)),
            });
            lab += &format!("[a{i}]");
        }
    }
    gr.push(format!("{lab}concat=n={}:v={}:a={}{}{}", sources.len(), vid as u8, son as u8, if vid { "[v]" } else { "" }, if son { "[a]" } else { "" }));
    let f = chaine(&tmp.join(if vid { "assemblage.mkv" } else { "assemblage.flac" }));
    a.extend(args!["-filter_complex", gr.join(";")]);
    if vid {
        a.extend(args!["-map", "[v]", "-c:v", "libx264", "-crf", "18", "-preset", "veryfast"]);
    }
    if son {
        a.extend(args!["-map", "[a]", "-c:a", "flac"]);
    }
    a.push(f.clone());
    t.etape("Assemblage", a, d);
    Ok(Sonde {
        chemin: f,
        duree: d,
        video: vid.then_some(0),
        w,
        h,
        ips,
        subs: vec![],
        entrelace: false,
        taille: 0,
        audio: if son { vec![Piste { index: vid as i64, codec: "flac".into(), canaux: 2, hz: 48000 }] } else { vec![] },
        ..s0.clone()
    })
}

/// Conversions conseillées pour ce fichier : (format, titre, raison).
pub fn propositions(s: &Sonde) -> Vec<[String; 3]> {
    let mut r: Vec<[String; 3]> = vec![];
    let mut p = |a: &str, b: &str, c: &str| r.push([a.into(), b.into(), c.into()]);
    if s.image {
        return r;
    }
    let son = s.audio.first().map(|a| a.codec.as_str());
    if s.video.is_none() {
        let c = son.unwrap_or("");
        if c.starts_with("pcm") || c == "flac" {
            p("mp3", "MP3", "Bien plus léger, lisible partout");
            if c != "flac" {
                p("flac", "FLAC", "Plus léger, sans aucune perte");
            }
        } else if c != "mp3" {
            p("mp3", "MP3", "Lisible partout");
        } else {
            p("wav", "WAV", "Pour un logiciel de montage");
        }
        return r;
    }
    let simple = s.vcodec == "h264" && COPIE_A.contains(&son.unwrap_or("aac"));
    let ext = extension(&s.chemin);
    if ext != ".mp4" && ext != ".m4v" {
        if s.vcodec == "h264" || s.vcodec == "hevc" {
            p("mp4_copie", "MP4 instantané", "Même image, aucune perte, quelques secondes");
        }
        if !simple {
            p("mp4_h264", "MP4", "Le format actuel n'est pas lu partout");
        }
    } else if s.vcodec != "h264" {
        p("mp4_h264", "MP4 compatible", &format!("{} n'est pas lu par tous les appareils", s.vcodec.to_uppercase()));
    }
    let pix = (s.w * s.h) as f64 * ou(s.ips, 25.0);
    if !["hevc", "av1", "vp9"].contains(&s.vcodec.as_str()) && s.duree > 0.0 && s.taille as f64 * 8.0 / s.duree > pix * 0.06 {
        p("mp4_h265", "MP4 léger", "Ce fichier est lourd pour sa taille d'image");
    }
    if son.is_some() {
        p("mp3", "MP3", "Garder seulement le son");
    }
    if s.duree > 0.0 && s.duree <= 20.0 {
        p("gif", "GIF animé", "Extrait assez court pour un GIF");
    }
    r.truncate(4);
    r
}

/// Découpe une ligne de paramètres comme le ferait un terminal (guillemets simples ou doubles).
pub fn decouper_ligne(s: &str) -> Res<Vec<String>> {
    let (mut r, mut mot, mut dans, mut q) = (vec![], String::new(), false, None);
    for c in s.chars() {
        match (q, c) {
            (Some(x), c) if c == x => q = None,
            (Some(_), c) => mot.push(c),
            (None, '"' | '\'') => {
                q = Some(c);
                dans = true;
            }
            (None, c) if c.is_whitespace() => {
                if dans {
                    r.push(std::mem::take(&mut mot));
                }
                dans = false;
            }
            (None, c) => {
                mot.push(c);
                dans = true;
            }
        }
    }
    if q.is_some() {
        return Err("Paramètres libres : il manque un guillemet.".into());
    }
    if dans {
        r.push(mot);
    }
    Ok(r)
}

/// Écrit un argument pour l'invite de commandes Windows.
fn citer(a: &str) -> String {
    if !a.is_empty() && a.chars().all(|c| c.is_alphanumeric() || "-_.:\\/+@#=".contains(c)) {
        a.into()
    } else {
        format!("\"{}\"", a.replace('"', "\\\""))
    }
}

/// Commande équivalente, à coller dans l'invite de commandes.
pub fn commande(t: &Travail, ffmpeg: &str) -> String {
    let mut l = vec![];
    // les filtres désignent leurs petits fichiers par un nom relatif au dossier de travail
    if t.fichiers.iter().any(|f| !matches!(f, Fichier::Dossier(_))) || t.etapes.len() > 1 {
        l.push(format!("cd /d {}", citer(&chaine(&t.tmp))));
    }
    for f in &t.fichiers {
        if let Fichier::Dossier(p) = f {
            l.push(format!("mkdir {}", citer(&chaine(p))));
        }
    }
    for e in &t.etapes {
        let a: Vec<String> = e.args[3..].iter().map(|x| citer(x)).collect();
        l.push(format!("{} {}", citer(ffmpeg), a.join(" ")));
    }
    l.join(" && ")
}
