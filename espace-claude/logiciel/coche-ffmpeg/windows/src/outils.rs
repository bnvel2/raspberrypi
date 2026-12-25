//! ffmpeg embarqué, exécution des commandes, petites fonctions Windows.
use crate::moteur::*;
#[cfg(windows)]
use std::io::Write;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[cfg(windows)]
static PAQUET: &[u8] = include_bytes!("../ressources/ffmpeg.paquet.xz");
#[cfg(windows)]
const EMPREINTE: &str = include_str!("../ressources/ffmpeg.empreinte");

#[derive(Clone, Default)]
pub struct Outils {
    pub ffmpeg: PathBuf,
    pub ffprobe: PathBuf,
    pub polices: PathBuf,
}

/// Dossier des données : %LOCALAPPDATA%\Coche FFmpeg
#[cfg(windows)]
pub fn dossier_local() -> PathBuf {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join("Coche FFmpeg")
}
pub fn fichier_recettes() -> PathBuf {
    std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join("Coche FFmpeg").join("recettes.json")
}

/// Sort ffmpeg et ses DLL du .exe au premier lancement ; ensuite, vérifie seulement qu'ils sont intacts.
#[cfg(windows)]
pub fn installer(avance: impl Fn(f32)) -> Res<Outils> {
    let base = dossier_local();
    let d = base.join(format!("ffmpeg-{}", EMPREINTE.trim()));
    let o = Outils { ffmpeg: d.join("ffmpeg.exe"), ffprobe: d.join("ffprobe.exe"), polices: d.clone() };
    if intact(&d) {
        return Ok(o);
    }
    let err = |e: std::io::Error| format!("Impossible de préparer ffmpeg dans « {} » : {e}\nIl faut environ 220 Mo libres sur le disque.", base.display());
    let prov = base.join(format!("preparation-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&prov);
    std::fs::create_dir_all(&prov).map_err(err)?;
    let r = deballer(&prov, &avance);
    if let Err(e) = r {
        let _ = std::fs::remove_dir_all(&prov);
        return Err(err(e));
    }
    if !intact(&d) {
        // une autre fenêtre a pu finir avant nous ; sinon, remplacer un dossier abîmé
        let _ = std::fs::remove_dir_all(&d);
        // l'antivirus peut retenir les fichiers un instant
        let mut essai = std::fs::rename(&prov, &d);
        for _ in 0..40 {
            if essai.is_ok() || intact(&d) {
                break;
            }
            std::thread::sleep(Duration::from_millis(250));
            essai = std::fs::rename(&prov, &d);
        }
        if !intact(&d) {
            essai.map_err(err)?;
        }
    }
    let _ = std::fs::remove_dir_all(&prov);
    // anciennes versions
    for e in std::fs::read_dir(&base).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().starts_with("ffmpeg-") && e.path() != d {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }
    Ok(o)
}

#[cfg(windows)]
fn intact(d: &Path) -> bool {
    let Ok(l) = std::fs::read_to_string(d.join("contenu.txt")) else { return false };
    l.lines().count() > 5
        && l.lines().all(|x| x.split_once(' ').is_some_and(|(t, n)| std::fs::metadata(d.join(n)).is_ok_and(|m| m.len().to_string() == t)))
}

#[cfg(windows)]
fn deballer(but: &Path, avance: &impl Fn(f32)) -> std::io::Result<()> {
    struct Compte<'a>(&'a [u8], std::rc::Rc<std::cell::Cell<usize>>);
    impl Read for Compte<'_> {
        fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
            let n = self.0.read(b)?;
            self.1.set(self.1.get() + n);
            Ok(n)
        }
    }
    let lu = std::rc::Rc::new(std::cell::Cell::new(0));
    let mut r = lzma_rust2::XzReader::new(Compte(PAQUET, lu.clone()), false);
    let mut contenu = String::new();
    let mut tampon = vec![0u8; 1 << 20];
    loop {
        let mut n = [0u8; 4];
        r.read_exact(&mut n)?;
        let n = u32::from_le_bytes(n) as usize;
        if n == 0 {
            break;
        }
        let mut nom = vec![0u8; n];
        r.read_exact(&mut nom)?;
        let nom = String::from_utf8_lossy(&nom).into_owned();
        let mut t = [0u8; 8];
        r.read_exact(&mut t)?;
        let taille = u64::from_le_bytes(t);
        let mut f = std::fs::File::create(but.join(&nom))?;
        let mut reste = taille as usize;
        while reste > 0 {
            let k = reste.min(tampon.len());
            r.read_exact(&mut tampon[..k])?;
            f.write_all(&tampon[..k])?;
            reste -= k;
            avance(lu.get() as f32 / PAQUET.len() as f32);
        }
        contenu += &format!("{taille} {nom}\n");
    }
    std::fs::write(but.join("contenu.txt"), contenu)
}

/// Hors Windows (essais de développement) : ffmpeg du système.
#[cfg(not(windows))]
pub fn installer(_: impl Fn(f32)) -> Res<Outils> {
    Ok(Outils { ffmpeg: "ffmpeg".into(), ffprobe: "ffprobe".into(), polices: "/usr/share/fonts/truetype/dejavu".into() })
}

// ---------------------------------------------------------------- lancement

fn commande_cachee(p: &Path) -> Command {
    let mut c = Command::new(p);
    c.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // pas de fenêtre noire
    }
    c
}

/// Lance et rend (réussite, sortie, erreurs).
pub fn lire(p: &Path, args: &[&str]) -> (bool, String, String) {
    match commande_cachee(p).args(args).output() {
        Ok(o) => (o.status.success(), String::from_utf8_lossy(&o.stdout).into_owned(), String::from_utf8_lossy(&o.stderr).into_owned()),
        Err(e) => (false, String::new(), e.to_string()),
    }
}

/// Lance en arrière-plan, et arrête tout si `annule` devient vrai ou après `limite`.
fn lancer_borne(p: &Path, args: &[String], cwd: Option<&Path>, limite: Duration, annule: &dyn Fn() -> bool) -> bool {
    let mut c = commande_cachee(p);
    c.args(args).stdout(Stdio::null()).stderr(Stdio::null());
    if let Some(d) = cwd {
        c.current_dir(d);
    }
    let Ok(mut e) = c.spawn() else { return false };
    lier_au_logiciel(&e);
    let t0 = Instant::now();
    loop {
        match e.try_wait() {
            Ok(Some(s)) => return s.success(),
            Ok(None) if t0.elapsed() < limite && !annule() => std::thread::sleep(Duration::from_millis(15)),
            _ => {
                let _ = e.kill();
                let _ = e.wait();
                return false;
            }
        }
    }
}

pub fn capacites(o: &Outils) -> Caps {
    let mut c = Caps::default();
    for l in lire(&o.ffmpeg, &["-hide_banner", "-filters"]).1.lines() {
        let m: Vec<&str> = l.split_whitespace().collect();
        if m.len() >= 3 && (2..=3).contains(&m[0].len()) && m[0].chars().all(|c| "TSC.".contains(c)) && m[2].contains("->") {
            c.filtres.insert(m[1].into(), (m[2].into(), m[3..].join(" ")));
        }
    }
    for l in lire(&o.ffmpeg, &["-hide_banner", "-encoders"]).1.lines() {
        let m: Vec<&str> = l.split_whitespace().collect();
        if m.len() >= 3 && m[0].len() == 6 && m[0].starts_with(['V', 'A', 'S']) && m[1] != "=" {
            c.encodeurs.insert(m[1].into(), (m[0].chars().next().unwrap(), m[2..].join(" ")));
        }
    }
    c
}

/// Essaie réellement d'encoder quelques images : seule preuve que ça marche.
pub fn tester_materiel(o: &Outils, caps: &Caps) -> (Option<String>, bool) {
    let essai = |enc: &str| {
        if !caps.encodeurs.contains_key(enc) {
            return false;
        }
        let mut a: Vec<String> = ["-v", "error", "-nostdin", "-f", "lavfi", "-i", "testsrc=s=640x360:r=10", "-frames:v", "5", "-c:v", enc].map(String::from).to_vec();
        a.extend(qualite_materiel(enc, 23));
        a.extend(["-pix_fmt", pixels_materiel(enc), "-f", "null", "-"].map(String::from));
        lancer_borne(&o.ffmpeg, &a, None, Duration::from_secs(20), &|| false)
    };
    for m in ["nvenc", "amf", "qsv"] {
        if essai(&format!("h264_{m}")) {
            return (Some(m.into()), essai(&format!("hevc_{m}")));
        }
    }
    (None, false)
}

pub fn sonder(o: &Outils, chemin: &str) -> Res<Sonde> {
    let (_, s, _) = lire(&o.ffprobe, &["-v", "error", "-of", "json", "-show_format", "-show_streams", "-show_data_hash", "md5", chemin]);
    analyser(&s, chemin)
}

/// Mesure les bandes noires à plusieurs endroits de la vidéo.
pub fn detecter_bandes(o: &Outils, src: &Sonde) -> Option<(i64, i64, i64, i64)> {
    let carte = format!("0:{}", src.video?);
    let mut cadres = vec![];
    for k in [0.15, 0.4, 0.65, 0.85] {
        let ss = format!("{:.2}", src.duree * k);
        let (_, _, e) = lire(
            &o.ffmpeg,
            &["-hide_banner", "-nostdin", "-ss", &ss, "-i", &src.chemin, "-map", &carte, "-frames:v", "40", "-vf", "cropdetect=24:2:0", "-f", "null", "-"],
        );
        if let Some((_, r)) = e.rsplit_once("crop=") {
            let n: Vec<i64> = r.split_whitespace().next().unwrap_or("").split(':').filter_map(|x| x.parse().ok()).collect();
            if let [w, h, x, y] = n[..] {
                cadres.push((w, h, x, y));
            }
        }
    }
    cadre_commun(&cadres, src)
}

/// Les .srt anciens sont souvent en Windows-1252 : on les passe en UTF-8.
fn vers_utf8(b: Vec<u8>) -> Vec<u8> {
    const HAUT: [char; 32] = [
        '€', '\u{fffd}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{fffd}', 'Ž', '\u{fffd}', '\u{fffd}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š',
        '›', 'œ', '\u{fffd}', 'ž', 'Ÿ',
    ];
    if b.starts_with(&[0xff, 0xfe]) || b.starts_with(&[0xfe, 0xff]) {
        let gros = b[0] == 0xfe;
        let u: Vec<u16> = b[2..].chunks_exact(2).map(|c| if gros { u16::from_be_bytes([c[0], c[1]]) } else { u16::from_le_bytes([c[0], c[1]]) }).collect();
        return String::from_utf16_lossy(&u).into_bytes();
    }
    if std::str::from_utf8(&b).is_ok() {
        return b;
    }
    b.iter().map(|&c| if (0x80..0xa0).contains(&c) { HAUT[c as usize - 0x80] } else { c as char }).collect::<String>().into_bytes()
}

/// Écrit les petits fichiers dont ffmpeg a besoin, juste avant de lancer.
pub fn preparer(o: &Outils, t: &Travail, dossiers: bool) -> Res<()> {
    for f in &t.fichiers {
        match f {
            Fichier::Texte(p, c) => std::fs::write(p, c),
            Fichier::SousTitres(p, s) => std::fs::read(s).and_then(|b| std::fs::write(p, vers_utf8(b))),
            Fichier::Police(p, fixe) => std::fs::copy(o.polices.join(if *fixe { "DejaVuSansMono.ttf" } else { "DejaVuSans.ttf" }), p).map(|_| ()),
            Fichier::Dossier(p) if dossiers => std::fs::create_dir_all(p),
            Fichier::Dossier(_) => Ok(()),
        }
        .map_err(|e| format!("Fichier impossible à préparer : {e}"))?;
    }
    Ok(())
}

/// Après échec ou arrêt : enlève le résultat incomplet.
pub fn nettoyer(t: &Travail) {
    let p = Path::new(&t.sortie);
    if t.sortie.is_empty() {
    } else if p.is_dir() {
        let _ = std::fs::remove_dir_all(p);
    } else if p.exists() {
        let _ = std::fs::remove_file(p);
    }
}

pub fn image_apercu(o: &Outils, t: &Travail, annule: &dyn Fn() -> bool) -> Option<image::RgbaImage> {
    preparer(o, t, false).ok()?;
    if !lancer_borne(&o.ffmpeg, &t.etapes.first()?.args, Some(&t.tmp), Duration::from_secs(40), annule) {
        return None;
    }
    Some(image::open(&t.sortie).ok()?.into_rgba8())
}

/// Permet d'arrêter ou de suspendre le ffmpeg en cours depuis la fenêtre.
#[derive(Default)]
pub struct Controle {
    pub stop: AtomicBool,
    /// le travail est terminé et le ménage fait
    pub fini: AtomicBool,
    enfant: Mutex<Option<Child>>,
}

impl Controle {
    pub fn arreter(&self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(e) = self.enfant.lock().unwrap().as_mut() {
            let _ = e.kill();
        }
    }
    pub fn arrete(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }
    pub fn suspendre(&self, oui: bool) {
        if let Some(e) = self.enfant.lock().unwrap().as_ref() {
            suspendre(e, oui);
        }
    }
}

pub fn hms(s: f64) -> String {
    let s = s.round().max(0.0) as i64;
    if s >= 3600 { format!("{}:{:02}:{:02}", s / 3600, s / 60 % 60, s % 60) } else { format!("{}:{:02}", s / 60, s % 60) }
}

pub fn executer(o: &Outils, e: &Etape, tmp: &Path, titre: &str, doux: bool, ctl: &Controle, avance: &dyn Fn(f32, String)) -> Res<()> {
    let chemin_journal = tmp.join("journal.txt");
    let mut journal = std::fs::File::options().create(true).truncate(true).read(true).write(true).open(&chemin_journal).map_err(|e| e.to_string())?;
    let mut c = commande_cachee(&o.ffmpeg);
    #[cfg(windows)]
    if doux {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000 | 0x0000_4000); // priorité inférieure à la normale
    }
    let _ = doux;
    c.args(["-progress", "pipe:1", "-nostats", "-loglevel", "warning"]).args(&e.args).current_dir(tmp);
    c.stdout(Stdio::piped()).stderr(journal.try_clone().map_err(|e| e.to_string())?);
    let sortie = {
        let mut place = ctl.enfant.lock().unwrap();
        if ctl.arrete() {
            return Ok(());
        }
        let mut p = c.spawn().map_err(|e| format!("ffmpeg ne démarre pas : {e}"))?;
        lier_au_logiciel(&p);
        let s = p.stdout.take().unwrap();
        *place = Some(p);
        s
    };
    let t0 = Instant::now();
    for l in BufReader::new(sortie).lines().map_while(Result::ok) {
        if let Some(us) = l.trim().strip_prefix("out_time_us=").and_then(|x| x.parse::<f64>().ok()) {
            let f = (us / 1e6 / e.duree).clamp(0.0, 1.0);
            let p = t0.elapsed().as_secs_f64();
            let reste = if f > 0.03 && p > 3.0 { format!(" · reste {}", hms(p / f - p)) } else { String::new() };
            avance(f as f32, format!("{titre} · {:.0} %{reste}", f * 100.0));
        }
    }
    let fini = ctl.enfant.lock().unwrap().take();
    let code = fini.map(|mut p| p.wait()).transpose().map_err(|e| e.to_string())?;
    if code.is_some_and(|c| !c.success()) && !ctl.arrete() {
        let mut b = vec![];
        let _ = journal.seek(SeekFrom::Start(0)).and_then(|_| journal.read_to_end(&mut b));
        let t = String::from_utf8_lossy(&b).into_owned();
        let l: Vec<&str> = t.lines().filter(|x| !x.trim().is_empty()).collect();
        return Err(if l.is_empty() { format!("ffmpeg s'est arrêté ({}).", code.unwrap()) } else { l[l.len().saturating_sub(6)..].join("\n") });
    }
    Ok(())
}

// ---------------------------------------------------------------- Windows

/// Si le logiciel est fermé de force, Windows arrête aussi ce ffmpeg.
#[cfg(windows)]
fn lier_au_logiciel(e: &Child) {
    use std::os::windows::io::AsRawHandle;
    use std::sync::OnceLock;
    use windows_sys::Win32::System::JobObjects::*;
    static GROUPE: OnceLock<usize> = OnceLock::new();
    unsafe {
        let g = *GROUPE.get_or_init(|| {
            let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            let mut i: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            i.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(h, JobObjectExtendedLimitInformation, &i as *const _ as *const _, std::mem::size_of_val(&i) as u32);
            h as usize
        });
        AssignProcessToJobObject(g as _, e.as_raw_handle() as _);
    }
}
#[cfg(not(windows))]
fn lier_au_logiciel(_: &Child) {}

#[cfg(windows)]
fn suspendre(e: &Child, oui: bool) {
    use std::os::windows::io::AsRawHandle;
    #[link(name = "ntdll")]
    extern "system" {
        fn NtSuspendProcess(h: *mut std::ffi::c_void) -> i32;
        fn NtResumeProcess(h: *mut std::ffi::c_void) -> i32;
    }
    unsafe {
        if oui { NtSuspendProcess(e.as_raw_handle() as _) } else { NtResumeProcess(e.as_raw_handle() as _) };
    }
}
#[cfg(not(windows))]
fn suspendre(_: &Child, _: bool) {}

/// Ouvre un fichier ou un dossier avec le logiciel habituel.
#[cfg(windows)]
pub fn ouvrir(c: &str) -> bool {
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let w: Vec<u16> = c.encode_utf16().chain([0]).collect();
    unsafe { ShellExecuteW(std::ptr::null_mut(), std::ptr::null(), w.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) as isize > 32 }
}
#[cfg(not(windows))]
pub fn ouvrir(_: &str) -> bool {
    false
}

/// Ouvre l'Explorateur sur le fichier, déjà sélectionné.
#[cfg(windows)]
pub fn montrer(c: &str) {
    use std::os::windows::process::CommandExt;
    let _ = Command::new("explorer.exe").raw_arg(format!("/select,\"{c}\"")).spawn();
}
#[cfg(not(windows))]
pub fn montrer(_: &str) {}

#[cfg(windows)]
pub fn bip() {
    unsafe { windows_sys::Win32::System::Diagnostics::Debug::MessageBeep(0x40) };
}
#[cfg(not(windows))]
pub fn bip() {}
