#![cfg_attr(windows, windows_subsystem = "windows")]
//! CyberNAS – découverte de la cybersécurité (Bac pro CIEL), progression façon PIX.

mod cours;
mod quiz;


use egui::{Color32, RichText};
use quiz::*;
use serde::{Deserialize, Serialize};

const DOSSIER_COMPTES: &str = "comptes";
const ANCIEN_FICHIER_PROFILS: &str = "cyberquest_profils.json";
const FICHIER_CONFIG: &str = "cybernas_config.json";
/// Clé secrète du code de contrôle (intégrée au programme, absente des fichiers).
const CLE_CONTROLE: &str = "CyberNAS-CIEL-7f3a91c2-integrite-des-comptes-2026";
const PIX_PAR_BONNE: u32 = PIX_PAR_NIVEAU / 2; // chaque bonne réponse capitalisée rapporte 4 pix
const ERREURS_MAX: u8 = 3;

// ---------------------------------------------------------------------------
// Données persistantes
// ---------------------------------------------------------------------------
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
struct Profil {
    pseudo: String,
    /// Empreinte SHA-256 du mot de passe (salée avec le pseudo) : le mot de passe n'est jamais stocké en clair.
    mdp: String,
    classe: u8,
    /// Note en quarts de point (0..=80) : +1 par bonne réponse, −1 par erreur, en parcours évalué.
    note_quarts: u32,
    /// Bonnes réponses capitalisées par compétence (0..=10) : 2 par niveau.
    acquis: [u8; NB_DOMAINES],
    sombre: bool,
    questions: u32,
    /// Code de contrôle : empreinte du contenu + clé secrète. Détecte une modification à la main.
    controle: String,
    /// Vrai si le fichier a été modifié en dehors du logiciel (non enregistré).
    #[serde(skip)]
    altere: bool,
    bonnes: u32,
    derniere: String,
}

impl Profil {
    fn cle(&self) -> String {
        self.pseudo.trim().to_lowercase()
    }
    fn niveau(&self, d: usize) -> usize {
        (self.acquis[d] / 2) as usize
    }
    fn pix(&self) -> u32 {
        domaines_de(self.classe).iter().map(|d| self.acquis[*d] as u32 * PIX_PAR_BONNE).sum()
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
struct Config {
    code: String,
    aide_pendant_parcours: bool,
}
impl Default for Config {
    fn default() -> Self {
        Config { code: "CIEL".into(), aide_pendant_parcours: true }
    }
}

fn note_sur_20(p: &Profil) -> f32 {
    p.note_quarts.min(80) as f32 / 4.0
}

fn empreinte(pseudo: &str, mdp: &str) -> String {
    use sha2::{Digest, Sha256};
    let h = Sha256::digest(format!("cyberquest:{}:{}", pseudo.trim().to_lowercase(), mdp).as_bytes());
    h.iter().map(|b| format!("{:02x}", b)).collect()
}

fn dossier() -> std::path::PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| std::path::PathBuf::from("."))
}

fn dossier_comptes() -> std::path::PathBuf {
    dossier().join(DOSSIER_COMPTES)
}

fn chemin_compte(p: &Profil) -> std::path::PathBuf {
    dossier_comptes().join(format!("{}.json", p.cle()))
}

fn calcul_controle(p: &Profil) -> String {
    use sha2::{Digest, Sha256};
    let mut copie = p.clone();
    copie.controle.clear();
    let json = serde_json::to_string(&copie).unwrap_or_default();
    let h = Sha256::digest(format!("{}|{}", CLE_CONTROLE, json).as_bytes());
    h.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Pseudo accepté : 3 à 20 caractères, lettres sans accent, chiffres, - et _.
fn pseudo_valide(p: &str) -> bool {
    let n = p.chars().count();
    (3..=20).contains(&n) && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn lire_un(chemin: &std::path::Path) -> Option<Profil> {
    let txt = std::fs::read_to_string(chemin).ok()?;
    let mut p: Profil = serde_json::from_str(&txt).ok()?;
    p.altere = p.controle != calcul_controle(&p);
    Some(p)
}

/// Lit tous les comptes du dossier « comptes » (un fichier par élève).
fn lire_profils() -> Vec<Profil> {
    importer_ancien_fichier();
    let mut v = vec![];
    if let Ok(rd) = std::fs::read_dir(dossier_comptes()) {
        for e in rd.flatten() {
            let ch = e.path();
            if ch.extension().map(|x| x == "json").unwrap_or(false) {
                if let Some(p) = lire_un(&ch) {
                    v.push(p);
                }
            }
        }
    }
    v
}

fn lire_profil(cle: &str) -> Option<Profil> {
    importer_ancien_fichier();
    lire_un(&dossier_comptes().join(format!("{}.json", cle)))
}

/// Enregistre le compte d'un élève dans son propre fichier (écriture atomique).
fn sauver_profil(p: &Profil) -> Result<(), String> {
    std::fs::create_dir_all(dossier_comptes()).map_err(|e| e.to_string())?;
    let mut p = p.clone();
    p.altere = false;
    p.controle = calcul_controle(&p);
    let json = serde_json::to_string_pretty(&p).map_err(|e| e.to_string())?;
    let final_ = chemin_compte(&p);
    let tmp = dossier_comptes().join(format!(".{}.{}.tmp", p.cle(), Rng::new().range(0, 1_000_000)));
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    if std::fs::rename(&tmp, &final_).is_err() {
        // Certains partages réseau refusent de remplacer un fichier existant par renommage.
        let _ = std::fs::remove_file(&final_);
        std::fs::rename(&tmp, &final_).map_err(|e| {
            let _ = std::fs::remove_file(&tmp);
            e.to_string()
        })?;
    }
    Ok(())
}

fn supprimer_profil(p: &Profil) -> Result<(), String> {
    std::fs::remove_file(chemin_compte(p)).map_err(|e| e.to_string())
}

/// Reprend les comptes de l'ancien fichier unique (Cyber Quest) s'il existe.
fn importer_ancien_fichier() {
    let ancien = dossier().join(ANCIEN_FICHIER_PROFILS);
    if !ancien.exists() {
        return;
    }
    let v: Vec<Profil> = std::fs::read_to_string(&ancien).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    let mut ok = true;
    for p in v.iter().filter(|p| pseudo_valide(&p.pseudo)) {
        if !chemin_compte(p).exists() && sauver_profil(p).is_err() {
            ok = false;
        }
    }
    if ok {
        let _ = std::fs::rename(&ancien, dossier().join("cyberquest_profils.importe.json"));
    }
}

fn lire_config() -> Config {
    std::fs::read_to_string(dossier().join(FICHIER_CONFIG))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn ecrire_config(c: &Config) {
    if let Ok(s) = serde_json::to_string_pretty(c) {
        let _ = std::fs::write(dossier().join(FICHIER_CONFIG), s);
    }
}

fn date_du_jour() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let z = secs / 86_400 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{:02}/{:02}/{}", d, m, y)
}

// ---------------------------------------------------------------------------
// Session de jeu
// ---------------------------------------------------------------------------
#[derive(Clone, Copy, Default)]
struct DomEtat {
    niv: usize, // niveau en cours 1..=5, 6 = terminé
    bons: u8,
    erreurs: u8,
    bloque: bool,
}

#[derive(PartialEq, Clone, Copy)]
enum Mode {
    Parcours,
    Libre(usize, usize),
}

struct Run {
    mode: Mode,
    q: Question,
    aide: (usize, usize),
    selection: Option<usize>,
    saisie: String,
    resultat: Option<bool>,
    message: String,
    etats: [DomEtat; NB_DOMAINES],
    deja: Vec<String>,
    dernier_dom: usize,
    pix_debut: u32,
    note_debut: u32,
    fini: bool,
    nb: u32,
    nb_bonnes: u32,
}

#[derive(PartialEq)]
enum Ecran {
    Accueil,
    Menu,
    Jeu,
    ChoixEntrainement,
    Cours,
    Profil,
    ProfCode,
    Prof,
}

struct App {
    ecran: Ecran,
    profils: Vec<Profil>,
    eleve: Option<Profil>,
    run: Option<Run>,
    rng: Rng,
    cfg: Config,
    // formulaire
    f_pseudo: String,
    f_mdp: String,
    f_mdp2: String,
    c_mdp: String,
    f_classe: u8,
    recherche: String,
    // cours
    chap: usize,
    surligne: Option<(usize, usize)>,
    defiler: bool,
    retour_jeu: bool,
    // prof
    code: String,
    info: String,
    sombre_global: bool,
}

impl App {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        // Ajoute la police Hack en dernier recours (flèches →, etc.)
        let mut polices = egui::FontDefinitions::default();
        if let Some(prop) = polices.families.get_mut(&egui::FontFamily::Proportional) {
            if !prop.iter().any(|n| n == "Hack") {
                prop.push("Hack".into());
            }
        }
        cc.egui_ctx.set_fonts(polices);
        cc.egui_ctx.all_styles_mut(|style| {
            for (_, f) in style.text_styles.iter_mut() {
                f.size *= 1.15;
            }
            style.spacing.item_spacing = egui::vec2(8.0, 7.0);
            style.spacing.button_padding = egui::vec2(10.0, 5.0);
        });
        cc.egui_ctx.set_visuals(egui::Visuals::light());
        App {
            ecran: Ecran::Accueil,
            profils: lire_profils(),
            eleve: None,
            run: None,
            rng: Rng::new(),
            cfg: lire_config(),
            f_pseudo: String::new(),
            f_mdp: String::new(),
            f_mdp2: String::new(),
            c_mdp: String::new(),
            f_classe: 0,
            recherche: String::new(),
            chap: 0,
            surligne: None,
            defiler: false,
            retour_jeu: false,
            code: String::new(),
            info: String::new(),
            sombre_global: false,
        }
    }

    fn sombre(&self) -> bool {
        self.eleve.as_ref().map(|e| e.sombre).unwrap_or(self.sombre_global)
    }

    fn sauver(&mut self) {
        if let Some(e) = &self.eleve {
            if let Err(err) = sauver_profil(e) {
                self.info = format!("⚠ Impossible d'enregistrer la progression : {}", err);
            }
        }
    }

    // ----- déroulement
    fn demarrer(&mut self, mode: Mode) {
        let e = self.eleve.clone().unwrap();
        let mut etats = [DomEtat::default(); NB_DOMAINES];
        for d in 0..NB_DOMAINES {
            let a = e.acquis[d] as usize;
            etats[d] = DomEtat { niv: (a / 2 + 1).min(6), bons: (a % 2) as u8, erreurs: 0, bloque: false };
        }
        let dom0 = match mode {
            Mode::Libre(d, _) => d,
            Mode::Parcours => *domaines_de(e.classe).first().unwrap(),
        };
        let mut run = Run {
            mode,
            q: generer(&mut self.rng, dom0, 1, e.classe, &[]),
            aide: (0, 0),
            selection: None,
            saisie: String::new(),
            resultat: None,
            message: String::new(),
            etats,
            deja: vec![],
            dernier_dom: usize::MAX,
            pix_debut: e.pix(),
            note_debut: e.note_quarts,
            fini: false,
            nb: 0,
            nb_bonnes: 0,
        };
        self.suivante(&mut run);
        self.run = Some(run);
        self.ecran = Ecran::Jeu;
    }

    fn suivante(&mut self, run: &mut Run) {
        let classe = self.eleve.as_ref().unwrap().classe;
        run.selection = None;
        run.saisie.clear();
        run.resultat = None;
        run.message.clear();
        let (d, niv) = match run.mode {
            Mode::Libre(d, n) => (d, n),
            Mode::Parcours => {
                let doms = domaines_de(classe);
                let dispo: Vec<usize> = doms.iter().copied().filter(|d| !run.etats[*d].bloque && run.etats[*d].niv <= NB_NIVEAUX).collect();
                if dispo.is_empty() {
                    run.fini = true;
                    return;
                }
                // tourner entre les compétences, en commençant après la dernière
                let start = doms.iter().position(|x| *x == run.dernier_dom).map(|p| p + 1).unwrap_or(0);
                let mut choix = dispo[0];
                for k in 0..doms.len() {
                    let cand = doms[(start + k) % doms.len()];
                    if dispo.contains(&cand) {
                        choix = cand;
                        break;
                    }
                }
                (choix, run.etats[choix].niv)
            }
        };
        run.dernier_dom = d;
        run.q = generer(&mut self.rng, d, niv, classe, &run.deja);
        run.deja.push(run.q.enonce.clone());
        let reste = format!("{} {}", run.q.bonne_reponse(), run.q.explication);
        run.aide = (d, cours::section_pour(d, &run.q.enonce, &reste));
    }

    fn valider(&mut self) {
        let mut run = self.run.take().unwrap();
        let juste = match &run.q.rep {
            Rep::Qcm { bonne, .. } => run.selection == Some(*bonne),
            Rep::Saisie { .. } => verifier_saisie(&run.q, &run.saisie),
        };
        run.resultat = Some(juste);
        run.nb += 1;
        if juste {
            run.nb_bonnes += 1;
        }
        let d = run.q.domaine;
        if let Some(e) = self.eleve.as_mut() {
            e.questions += 1;
            if juste {
                e.bonnes += 1;
            }
            e.derniere = date_du_jour();
            if run.mode == Mode::Parcours {
                if juste {
                    e.note_quarts = (e.note_quarts + 1).min(80);
                } else {
                    e.note_quarts = e.note_quarts.saturating_sub(1);
                }
                let et = &mut run.etats[d];
                if juste {
                    et.bons += 1;
                    let capital = (2 * (et.niv - 1) + et.bons as usize).min(10) as u8;
                    let gain = capital.saturating_sub(e.acquis[d]) as u32 * PIX_PAR_BONNE;
                    e.acquis[d] = e.acquis[d].max(capital);
                    if et.bons >= 2 {
                        run.message = format!("+0,25 point • 🎉 Niveau « {} » validé en {} ! +{} pix", NIVEAUX[et.niv - 1], DOMAINES_COURT[d], gain);
                        et.niv += 1;
                        et.bons = 0;
                        et.erreurs = 0;
                    } else if gain > 0 {
                        run.message = format!("+0,25 point • +{} pix — encore une bonne réponse pour valider ce niveau", gain);
                    } else {
                        run.message = "+0,25 point".into();
                    }
                } else {
                    et.erreurs += 1;
                    if et.erreurs >= ERREURS_MAX {
                        et.bloque = true;
                        run.message = format!("−0,25 point • Palier atteint en {} pour cette session. Relis l'{} puis réessaie lors d'une prochaine session.", DOMAINES_COURT[d], cours::reference(run.aide.0, run.aide.1));
                    } else {
                        run.message = format!("−0,25 point • {} erreur(s) sur {} autorisées à ce niveau.", et.erreurs, ERREURS_MAX);
                    }
                }
            }
        }
        self.run = Some(run);
        self.sauver();
    }

    // ----- écrans
    fn barre_haut(&mut self, ui: &mut egui::Ui) {
        egui::Panel::top("haut").show(ui, |ui| {
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("🛡 CyberNAS").size(24.0).strong().color(Color32::from_rgb(30, 140, 220)));
                ui.label(RichText::new("Cybersécurité – Bac pro CIEL").italics());
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let sombre = self.sombre();
                    if ui.button(if sombre { "☀ Mode clair" } else { "🌙 Mode sombre" }).clicked() {
                        if let Some(e) = self.eleve.as_mut() {
                            e.sombre = !e.sombre;
                        } else {
                            self.sombre_global = !self.sombre_global;
                        }
                        self.sauver();
                    }
                    if self.eleve.is_some() && ui.button("⏏ Se déconnecter").clicked() {
                        self.eleve = None;
                        self.run = None;
                        self.recherche.clear();
                        self.c_mdp.clear();
                        self.profils = lire_profils();
                        self.ecran = Ecran::Accueil;
                    }
                    if let Some(e) = &self.eleve {
                        let note = note_sur_20(e);
                        ui.label(RichText::new(format!("{} pix • {}/20", e.pix(), note_txt(note))).strong().size(18.0));
                        ui.label(format!("👤 {} ({})", e.pseudo, CLASSES_COURT[e.classe as usize]));
                    }
                });
            });
            ui.add_space(4.0);
        });
    }

    fn accueil(&mut self, ui: &mut egui::Ui) {
        ui.columns(2, |cols| {
            let ui = &mut cols[0];
            ui.heading("🔑 Connexion");
            ui.label("Je reprends ma partie avec mon pseudo et mon mot de passe.");
            let mut valider = false;
            egui::Grid::new("connexion").num_columns(2).spacing([10.0, 10.0]).show(ui, |ui| {
                ui.label("Pseudo :");
                ui.text_edit_singleline(&mut self.recherche);
                ui.end_row();
                ui.label("Mot de passe :");
                let r = ui.add(egui::TextEdit::singleline(&mut self.c_mdp).password(true));
                if r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                    valider = true;
                }
                ui.end_row();
            });
            ui.add_space(6.0);
            if ui.button(RichText::new("➡ Se connecter").size(18.0)).clicked() {
                valider = true;
            }
            if valider {
                let cle = self.recherche.trim().to_lowercase();
                let trouve = if pseudo_valide(&cle) { lire_profil(&cle) } else { None };
                match trouve.as_ref() {
                    Some(p) if p.mdp == empreinte(&p.pseudo, &self.c_mdp) && p.altere => {
                        self.c_mdp.clear();
                        self.info = "⚠ Ton compte a été modifié en dehors du logiciel. Il est bloqué : va voir le professeur.".into();
                    }
                    Some(p) if p.mdp == empreinte(&p.pseudo, &self.c_mdp) => {
                        self.eleve = Some(p.clone());
                        self.c_mdp.clear();
                        self.info.clear();
                        self.ecran = Ecran::Menu;
                    }
                    _ => {
                        self.c_mdp.clear();
                        self.info = "Pseudo ou mot de passe incorrect. Mot de passe oublié ? Demande au professeur de le réinitialiser.".into();
                    }
                }
            }

            let ui = &mut cols[1];
            ui.heading("✚ Première connexion : je crée mon compte");
            egui::Grid::new("nouveau").num_columns(2).spacing([10.0, 10.0]).show(ui, |ui| {
                ui.label("Pseudo :");
                ui.text_edit_singleline(&mut self.f_pseudo);
                ui.end_row();
                ui.label("Mot de passe :");
                ui.add(egui::TextEdit::singleline(&mut self.f_mdp).password(true));
                ui.end_row();
                ui.label("Confirmation :");
                ui.add(egui::TextEdit::singleline(&mut self.f_mdp2).password(true));
                ui.end_row();
                ui.label("Classe :");
                ui.horizontal(|ui| {
                    for (i, c) in CLASSES.iter().enumerate() {
                        ui.radio_value(&mut self.f_classe, i as u8, *c);
                    }
                });
                ui.end_row();
            });
            ui.label(RichText::new("Pseudo : lettres sans accent, chiffres, - ou _. Mot de passe : au moins 6 caractères. Ne le donne à personne !").small().italics());
            ui.add_space(8.0);
            let pseudo = self.f_pseudo.trim().to_string();
            let ok = !pseudo.is_empty() && !self.f_mdp.is_empty();
            if ui.add_enabled(ok, egui::Button::new(RichText::new("✚ Créer mon compte").size(18.0))).clicked() {
                if !pseudo_valide(&pseudo) {
                    self.info = "Pseudo : 3 à 20 caractères, lettres sans accent, chiffres, - ou _ (pas d'espace).".into();
                } else if self.f_mdp.chars().count() < 6 {
                    self.info = "Le mot de passe doit contenir au moins 6 caractères.".into();
                } else if self.f_mdp != self.f_mdp2 {
                    self.info = "Les deux mots de passe ne sont pas identiques.".into();
                } else if lire_profil(&pseudo.to_lowercase()).is_some() {
                    self.info = "Ce pseudo est déjà pris : choisis-en un autre (ou connecte-toi à gauche).".into();
                } else {
                    let p = Profil {
                        mdp: empreinte(&pseudo, &self.f_mdp),
                        pseudo,
                        classe: self.f_classe,
                        derniere: date_du_jour(),
                        ..Default::default()
                    };
                    self.eleve = Some(p);
                    self.sauver();
                    self.profils = lire_profils();
                    self.f_pseudo.clear();
                    self.f_mdp.clear();
                    self.f_mdp2.clear();
                    self.info.clear();
                    self.ecran = Ecran::Menu;
                }
            }
            ui.add_space(30.0);
            ui.separator();
            ui.horizontal(|ui| {
                if ui.button("📖 Consulter le cours").clicked() {
                    self.retour_jeu = false;
                    self.surligne = None;
                    self.ecran = Ecran::Cours;
                }
                if ui.button("🔒 Espace professeur").clicked() {
                    self.code.clear();
                    self.ecran = Ecran::ProfCode;
                }
            });
        });
    }

    fn menu(&mut self, ui: &mut egui::Ui) {
        let e = self.eleve.clone().unwrap();
        ui.add_space(10.0);
        ui.heading(format!("Bonjour {} !", e.pseudo));
        ui.label(format!(
            "Classe de {} : {} compétences. Dans le parcours évalué, chaque bonne réponse rapporte +0,25 point sur 20, chaque erreur retire 0,25 point. 2 bonnes réponses valident un niveau (+{} pix).",
            CLASSES[e.classe as usize], domaines_de(e.classe).len(), PIX_PAR_NIVEAU
        ));
        ui.label("Bloqué sur une question ? Le bouton 📖 « Aide x.y » au-dessus de chaque question ouvre directement la bonne page du cours.");
        ui.add_space(14.0);
        ui.horizontal(|ui| {
            let big = |t: &str| egui::Button::new(RichText::new(t).size(20.0)).min_size(egui::vec2(260.0, 90.0));
            if ui.add(big("🎯 Parcours évalué\n(gagner des pix)")).clicked() {
                self.demarrer(Mode::Parcours);
            }
            if ui.add(big("🏋 Entraînement libre\n(sans pix, avec correction)")).clicked() {
                self.ecran = Ecran::ChoixEntrainement;
            }
            if ui.add(big("📖 Aide & cours")).clicked() {
                self.retour_jeu = false;
                self.surligne = None;
                self.ecran = Ecran::Cours;
            }
            if ui.add(big("🏅 Mon profil")).clicked() {
                self.ecran = Ecran::Profil;
            }
        });
        ui.add_space(16.0);
        self.rosace(ui, &e, 300.0);
    }

    fn rosace(&self, ui: &mut egui::Ui, e: &Profil, taille: f32) {
        let doms = domaines_de(e.classe);
        let (rect, _) = ui.allocate_exact_size(egui::vec2(taille * 2.4, taille), egui::Sense::hover());
        let p = ui.painter_at(rect);
        let c = rect.center();
        let rmax = taille * 0.36;
        let fond = if self.sombre() { Color32::from_gray(70) } else { Color32::from_gray(215) };
        for k in 1..=NB_NIVEAUX {
            p.circle_stroke(c, rmax * k as f32 / NB_NIVEAUX as f32, egui::Stroke::new(1.0, fond));
        }
        let n = doms.len() as f32;
        for (i, d) in doms.iter().enumerate() {
            let a0 = std::f32::consts::TAU * i as f32 / n - std::f32::consts::FRAC_PI_2;
            let a1 = std::f32::consts::TAU * (i + 1) as f32 / n - std::f32::consts::FRAC_PI_2;
            let r = rmax * e.acquis[*d] as f32 / 10.0;
            let [cr, cg, cb] = COULEURS[*d];
            if r > 0.0 {
                let mut pts = vec![c];
                for s in 0..=16 {
                    let a = a0 + (a1 - a0) * s as f32 / 16.0;
                    pts.push(c + egui::vec2(a.cos(), a.sin()) * r);
                }
                p.add(egui::Shape::convex_polygon(pts, Color32::from_rgba_unmultiplied(cr, cg, cb, 210), egui::Stroke::new(1.0, Color32::WHITE)));
            }
            let am = (a0 + a1) / 2.0;
            let pos = c + egui::vec2(am.cos(), am.sin()) * (rmax + 28.0);
            let couleur = if self.sombre() { Color32::WHITE } else { Color32::BLACK };
            p.text(pos, egui::Align2::CENTER_CENTER,
                   format!("{}\nniv. {}/5", DOMAINES_COURT[*d], e.niveau(*d)),
                   egui::FontId::proportional(14.0), Color32::from_rgb(cr, cg, cb).lerp_to_gamma(couleur, 0.25));
        }
    }

    fn profil(&mut self, ui: &mut egui::Ui) {
        let e = self.eleve.clone().unwrap();
        if ui.button("⬅ Retour").clicked() {
            self.ecran = Ecran::Menu;
        }
        ui.heading(format!("Profil de {}", e.pseudo));
        ui.label(format!(
            "{} pix sur {} • Note : {}/20 • {} réponses justes sur {} • dernière activité : {}",
            e.pix(), pix_max(e.classe), note_txt(note_sur_20(&e)),
            e.bonnes, e.questions, e.derniere
        ));
        ui.add_space(8.0);
        ui.horizontal(|ui| {
            self.rosace(ui, &e, 320.0);
        });
        egui::Grid::new("detail").striped(true).num_columns(4).show(ui, |ui| {
            ui.strong("Compétence");
            ui.strong("Niveau validé");
            ui.strong("Pix");
            ui.strong("Cours");
            ui.end_row();
            for d in domaines_de(e.classe) {
                ui.label(RichText::new(DOMAINES[d]).color(col(d)));
                let n = e.niveau(d);
                ui.label(if n == 0 { "—".to_string() } else { format!("{} / 5 ({})", n, NIVEAUX[n - 1]) });
                ui.label(format!("{}", e.acquis[d] as u32 * PIX_PAR_BONNE));
                if ui.link(format!("📖 Chapitre {}", d + 1)).clicked() {
                    self.chap = d;
                    self.surligne = None;
                    self.retour_jeu = false;
                    self.ecran = Ecran::Cours;
                }
                ui.end_row();
            }
        });
    }

    fn choix_entrainement(&mut self, ui: &mut egui::Ui) {
        let e = self.eleve.clone().unwrap();
        if ui.button("⬅ Retour").clicked() {
            self.ecran = Ecran::Menu;
        }
        ui.heading("Entraînement libre : choisis une compétence et un niveau");
        ui.label("Aucun pix en jeu : tu peux te tromper, la correction et la référence du cours s'affichent à chaque question.");
        ui.add_space(10.0);
        let mut lancer = None;
        egui::Grid::new("entr").spacing([10.0, 10.0]).show(ui, |ui| {
            for d in domaines_de(e.classe) {
                ui.label(RichText::new(DOMAINES[d]).strong().color(col(d)));
                for n in 1..=NB_NIVEAUX {
                    if ui.button(format!("{} {}", n, NIVEAUX[n - 1])).clicked() {
                        lancer = Some((d, n));
                    }
                }
                ui.end_row();
            }
        });
        if let Some((d, n)) = lancer {
            self.demarrer(Mode::Libre(d, n));
        }
    }

    fn jeu(&mut self, ui: &mut egui::Ui) {
        let mut run = match self.run.take() {
            Some(r) => r,
            None => {
                self.ecran = Ecran::Menu;
                return;
            }
        };
        let mut action_valider = false;
        let mut action_suivante = false;
        let mut action_quitter = false;
        let mut ouvrir_aide = false;
        let sombre = self.sombre();

        ui.horizontal(|ui| {
            if ui.button("⬅ Arrêter et revenir au menu").clicked() {
                action_quitter = true;
            }
            ui.label(format!("Questions : {}  •  Bonnes réponses : {}", run.nb, run.nb_bonnes));
            if run.mode == Mode::Parcours {
                if let Some(e) = &self.eleve {
                    let ecart = e.note_quarts as i64 - run.note_debut as i64;
                    let signe = if ecart >= 0 { "+" } else { "−" };
                    ui.label(RichText::new(format!("Session : {}{} point(s) sur 20 • +{} pix", signe, note_txt(ecart.unsigned_abs() as f32 / 4.0), e.pix().saturating_sub(run.pix_debut))).strong().color(if ecart >= 0 { Color32::from_rgb(46, 160, 67) } else { Color32::from_rgb(210, 50, 50) }));
                }
            }
        });
        ui.separator();

        if run.fini {
            let e = self.eleve.clone().unwrap();
            ui.heading("🏁 Session terminée !");
            ui.label(format!("Pix gagnés : {}. Total : {} pix — note {}/20.", e.pix().saturating_sub(run.pix_debut), e.pix(), note_txt(note_sur_20(&e))));
            ui.label("Relis le cours des compétences bloquées, puis relance un parcours : tu repartiras de ton niveau actuel.");
            self.rosace(ui, &e, 300.0);
            if ui.button("Retour au menu").clicked() {
                action_quitter = true;
            }
        } else {
            egui::Panel::right("progression").resizable(false).default_size(250.0).show(ui, |ui| {
                if run.mode == Mode::Parcours {
                    ui.strong("Progression de la session");
                    let classe = self.eleve.as_ref().unwrap().classe;
                    for d in domaines_de(classe) {
                        let et = run.etats[d];
                        let acq = self.eleve.as_ref().unwrap().acquis[d];
                        ui.label(RichText::new(DOMAINES_COURT[d]).color(col(d)).strong());
                        ui.add(egui::ProgressBar::new(acq as f32 / 10.0).desired_width(220.0).text(
                            if et.niv > NB_NIVEAUX { "Expert ✔".to_string() }
                            else if et.bloque { format!("Palier {} — bloqué", et.niv) }
                            else { format!("Niveau {} • erreurs {}/{}", et.niv, et.erreurs, ERREURS_MAX) }));
                    }
                } else {
                    ui.strong("Entraînement libre");
                    ui.label("Pas de pix : la question suivante reste au même niveau.");
                }
            });

            let q = run.q.clone();
            ui.horizontal(|ui| {
                ui.label(RichText::new(DOMAINES[q.domaine]).strong().color(col(q.domaine)).size(18.0));
                ui.label(RichText::new(format!("Niveau {} – {}", q.niveau, NIVEAUX[q.niveau - 1])).italics());
            });
            // lien vers l'aide
            let montrer_aide = run.mode != Mode::Parcours || self.cfg.aide_pendant_parcours || run.resultat.is_some();
            if montrer_aide {
                let t = format!("📖 {}", cours::reference(run.aide.0, run.aide.1));
                if ui.add(egui::Button::new(RichText::new(t).color(Color32::from_rgb(30, 120, 200)))).on_hover_text("Ouvre le cours à la bonne section, puis reviens à ta question").clicked() {
                    ouvrir_aide = true;
                }
            }
            ui.add_space(6.0);
            egui::ScrollArea::vertical().id_salt("q").show(ui, |ui| {
                ui.label(RichText::new(&q.enonce).size(19.0));
                ui.add_space(6.0);
                dessiner_schema(ui, &q.schema, sombre);
                ui.add_space(8.0);
                let repondu = run.resultat.is_some();
                match &q.rep {
                    Rep::Qcm { choix, bonne } => {
                        for (i, c) in choix.iter().enumerate() {
                            let lettre = (b'A' + i as u8) as char;
                            let mut txt = RichText::new(format!("{}.  {}", lettre, c)).size(17.0);
                            if repondu && i == *bonne {
                                txt = txt.color(Color32::from_rgb(30, 150, 60)).strong();
                            } else if repondu && Some(i) == run.selection {
                                txt = txt.color(Color32::from_rgb(210, 50, 50)).strikethrough();
                            }
                            if c.contains("(config") || c.contains("# ") {
                                txt = txt.monospace();
                            }
                            let sel = run.selection == Some(i);
                            if ui.add_enabled(!repondu, egui::Button::selectable(sel, txt).min_size(egui::vec2(ui.available_width(), 34.0))).clicked() {
                                run.selection = Some(i);
                            }
                        }
                    }
                    Rep::Saisie { indice, .. } => {
                        ui.horizontal(|ui| {
                            ui.label("Ta réponse :");
                            let r = ui.add_enabled(!repondu, egui::TextEdit::singleline(&mut run.saisie).hint_text(indice.as_str()).desired_width(360.0).font(egui::TextStyle::Monospace));
                            if r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) && !repondu {
                                action_valider = true;
                            }
                        });
                    }
                }
                ui.add_space(10.0);
                match run.resultat {
                    None => {
                        let pret = match &q.rep {
                            Rep::Qcm { .. } => run.selection.is_some(),
                            Rep::Saisie { .. } => !run.saisie.trim().is_empty(),
                        };
                        if ui.add_enabled(pret, egui::Button::new(RichText::new("✔ Valider").size(18.0))).clicked() {
                            action_valider = true;
                        }
                    }
                    Some(juste) => {
                        let (t, c) = if juste {
                            ("✅ Bonne réponse !", Color32::from_rgb(30, 150, 60))
                        } else {
                            ("❌ Ce n'est pas la bonne réponse.", Color32::from_rgb(210, 50, 50))
                        };
                        ui.label(RichText::new(t).size(20.0).strong().color(c));
                        if !juste {
                            ui.label(RichText::new(format!("Réponse attendue : {}", q.bonne_reponse())).strong());
                        }
                        if !run.message.is_empty() {
                            ui.label(RichText::new(&run.message).strong());
                        }
                        egui::Frame::group(ui.style()).show(ui, |ui| {
                            ui.label(&q.explication);
                            if ui.link(format!("Pour aller plus loin : {}", cours::reference(run.aide.0, run.aide.1))).clicked() {
                                ouvrir_aide = true;
                            }
                        });
                        ui.add_space(6.0);
                        if ui.button(RichText::new("➡ Question suivante").size(18.0)).clicked() || ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                            action_suivante = true;
                        }
                    }
                }
            });
        }

        if ouvrir_aide {
            self.chap = run.aide.0;
            self.surligne = Some(run.aide);
            self.defiler = true;
            self.retour_jeu = true;
            self.ecran = Ecran::Cours;
        }
        if action_suivante {
            self.suivante(&mut run);
        }
        self.run = Some(run);
        if action_valider {
            self.valider();
        }
        if action_quitter {
            self.run = None;
            self.ecran = Ecran::Menu;
        }
    }

    fn cours(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            let retour = if self.retour_jeu { "⬅ Revenir à ma question" } else { "⬅ Retour" };
            if ui.button(RichText::new(retour).strong()).clicked() {
                self.ecran = if self.retour_jeu && self.run.is_some() {
                    Ecran::Jeu
                } else if self.eleve.is_some() {
                    Ecran::Menu
                } else {
                    Ecran::Accueil
                };
            }
            ui.heading("Aide & cours");
        });
        ui.separator();
        egui::Panel::left("chapitres").resizable(false).default_size(290.0).show(ui, |ui| {
            egui::ScrollArea::vertical().id_salt("sommaire").show(ui, |ui| {
                for (i, c) in cours::CHAPITRES.iter().enumerate() {
                    if ui.selectable_label(self.chap == i, RichText::new(format!("{}. {}", i + 1, c.titre)).strong().color(col(i))).clicked() {
                        self.chap = i;
                        self.surligne = None;
                    }
                    if self.chap == i {
                        for (j, s) in c.sections.iter().enumerate() {
                            if ui.link(format!("    {}.{} {}", i + 1, j + 1, s.titre)).clicked() {
                                self.surligne = Some((i, j));
                                self.defiler = true;
                            }
                        }
                    }
                }
                if ui.selectable_label(self.chap == 99, RichText::new("★ Mémento").strong()).clicked() {
                    self.chap = 99;
                }
            });
        });
        egui::ScrollArea::vertical().id_salt("texte_cours").show(ui, |ui| {
            if self.chap == 99 {
                ui.heading("Mémento");
                ui.label(RichText::new(cours::MEMENTO).monospace().size(15.0));
                return;
            }
            let c = &cours::CHAPITRES[self.chap];
            ui.heading(RichText::new(format!("Chapitre {} – {}", self.chap + 1, c.titre)).color(col(self.chap)));
            ui.label(RichText::new(format!("Classes concernées : {}", c.classes)).italics());
            ui.add_space(6.0);
            for (j, s) in c.sections.iter().enumerate() {
                let cible = self.surligne == Some((self.chap, j));
                let fond = if cible {
                    if self.sombre() { Color32::from_rgb(70, 60, 10) } else { Color32::from_rgb(255, 246, 190) }
                } else {
                    Color32::TRANSPARENT
                };
                let r = egui::Frame::new().fill(fond).inner_margin(8.0).corner_radius(6.0).show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.label(RichText::new(format!("Aide {}.{} – {}", self.chap + 1, j + 1, s.titre)).size(20.0).strong());
                    let mono = s.texte.contains("(config") || s.texte.contains(" • ");
                    let t = RichText::new(s.texte).size(16.0);
                    ui.label(if mono && s.texte.contains("(config") { t.monospace() } else { t });
                });
                if cible && self.defiler {
                    r.response.scroll_to_me(Some(egui::Align::TOP));
                    self.defiler = false;
                }
                ui.add_space(6.0);
            }
        });
    }

    fn prof_code(&mut self, ui: &mut egui::Ui) {
        if ui.button("⬅ Retour").clicked() {
            self.ecran = Ecran::Accueil;
        }
        ui.heading("Espace professeur");
        ui.horizontal(|ui| {
            ui.label("Code :");
            let r = ui.add(egui::TextEdit::singleline(&mut self.code).password(true));
            let ok = ui.button("Entrer").clicked() || (r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)));
            if ok {
                if self.code.trim() == self.cfg.code {
                    self.profils = lire_profils();
                    self.ecran = Ecran::Prof;
                } else {
                    self.info = "Code incorrect.".into();
                }
            }
        });
    }

    fn prof(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            if ui.button("⬅ Quitter l'espace professeur").clicked() {
                self.ecran = Ecran::Accueil;
            }
            if ui.button("🔄 Recharger").clicked() {
                self.profils = lire_profils();
            }
            if ui.button("💾 Exporter en CSV (Excel / LibreOffice)").clicked() {
                self.info = exporter_csv(&self.profils);
            }
        });
        ui.separator();
        ui.label("Note sur 20 : +0,25 par bonne réponse et −0,25 par erreur dans le parcours évalué (entre 0 et 20). L'entraînement libre ne compte pas.");
        ui.horizontal(|ui| {
            let mut a = self.cfg.aide_pendant_parcours;
            if ui.checkbox(&mut a, "Afficher le lien vers l'aide avant de répondre, pendant le parcours évalué").changed() {
                self.cfg.aide_pendant_parcours = a;
                ecrire_config(&self.cfg);
            }
        });
        ui.label(format!("Dossier des comptes (un fichier par élève) : {}", dossier_comptes().display()));
        let nb_alt = self.profils.iter().filter(|p| p.altere).count();
        if nb_alt > 0 {
            ui.label(RichText::new(format!("⚠ {} compte(s) modifié(s) en dehors du logiciel (en rouge) : l'élève ne peut plus se connecter. « ✔ Accepter » garde le fichier tel quel, « RAZ » remet la progression à zéro.", nb_alt)).strong().color(Color32::from_rgb(210, 50, 50)));
        }
        ui.separator();
        let mut modifies: Vec<usize> = vec![];
        let mut supprimer = None;
        let mut nouveau_mdp: Option<String> = None;
        egui::ScrollArea::both().show(ui, |ui| {
            egui::Grid::new("prof").striped(true).spacing([12.0, 6.0]).show(ui, |ui| {
                ui.strong("Pseudo");
                ui.strong("Classe");
                for d in 0..NB_DOMAINES {
                    ui.strong(DOMAINES_COURT[d]);
                }
                ui.strong("Pix");
                ui.strong("Note/20");
                ui.strong("Réussite");
                ui.strong("Dernière");
                ui.strong("");
                ui.end_row();
                let mut idx: Vec<usize> = (0..self.profils.len()).collect();
                idx.sort_by(|a, b| {
                    let (pa, pb) = (&self.profils[*a], &self.profils[*b]);
                    (pa.classe, pa.pseudo.to_lowercase()).cmp(&(pb.classe, pb.pseudo.to_lowercase()))
                });
                for i in idx {
                    let p = &mut self.profils[i];
                    if p.altere {
                        ui.label(RichText::new(format!("⚠ {}", p.pseudo)).strong().color(Color32::from_rgb(210, 50, 50)))
                            .on_hover_text("Fichier modifié en dehors du logiciel (note ou niveaux peut-être falsifiés)");
                    } else {
                        ui.label(RichText::new(&p.pseudo).strong());
                    }
                    let mut c = p.classe;
                    egui::ComboBox::from_id_salt(format!("cl{}", i)).width(70.0).selected_text(CLASSES_COURT[c as usize]).show_ui(ui, |ui| {
                        for k in 0..3u8 {
                            ui.selectable_value(&mut c, k, CLASSES[k as usize]);
                        }
                    });
                    if c != p.classe {
                        p.classe = c;
                        modifies.push(i);
                    }
                    let doms = domaines_de(p.classe);
                    for d in 0..NB_DOMAINES {
                        if doms.contains(&d) {
                            ui.label(format!("{}", p.niveau(d)));
                        } else {
                            ui.label("–");
                        }
                    }
                    ui.label(format!("{}", p.pix()));
                    ui.label(RichText::new(note_txt(note_sur_20(p))).strong());
                    ui.label(if p.questions > 0 { format!("{} %", p.bonnes * 100 / p.questions) } else { "—".into() });
                    ui.label(&p.derniere);
                    ui.horizontal(|ui| {
                        if ui.small_button("RAZ").on_hover_text("Remet la progression à zéro").clicked() {
                            p.acquis = [0; NB_DOMAINES];
                            p.note_quarts = 0;
                            p.questions = 0;
                            p.bonnes = 0;
                            modifies.push(i);
                        }
                        if ui.small_button("🔑").on_hover_text("Mot de passe oublié : en crée un nouveau").clicked() {
                            let nouveau = format!("ciel{:04}", Rng::new().range(0, 10_000));
                            p.mdp = empreinte(&p.pseudo, &nouveau);
                            nouveau_mdp = Some(format!("Nouveau mot de passe de « {} » : {}  (à lui communiquer)", p.pseudo, nouveau));
                            modifies.push(i);
                        }
                        if p.altere && ui.small_button("✔ Accepter").on_hover_text("Garder ce fichier tel quel et débloquer l'élève").clicked() {
                            modifies.push(i);
                        }
                        if ui.small_button("🗑").on_hover_text("Supprimer ce profil").clicked() {
                            supprimer = Some(i);
                        }
                    });
                    ui.end_row();
                }
            });
        });
        if let Some(m) = nouveau_mdp {
            self.info = m;
        }
        for i in modifies {
            if let Err(e) = sauver_profil(&self.profils[i]) {
                self.info = format!("Erreur d'enregistrement : {}", e);
            }
            self.profils[i].altere = false;
        }
        if let Some(i) = supprimer {
            if let Err(e) = supprimer_profil(&self.profils[i]) {
                self.info = format!("Suppression impossible : {}", e);
            }
            self.profils.remove(i);
        }
    }
}

/// Affiche 0 ; 0,25 ; 0,5 ; 0,75 ; 1 … (quarts de point exacts, virgule française).
fn note_txt(n: f32) -> String {
    let t = if n.fract() == 0.0 {
        format!("{:.0}", n)
    } else if (n * 2.0).fract() == 0.0 {
        format!("{:.1}", n)
    } else {
        format!("{:.2}", n)
    };
    t.replace('.', ",")
}

fn col(d: usize) -> Color32 {
    let [r, g, b] = COULEURS[d % NB_DOMAINES];
    Color32::from_rgb(r, g, b)
}

fn exporter_csv(v: &[Profil]) -> String {
    let mut s = String::from("\u{feff}Pseudo;Classe");
    for d in DOMAINES_COURT {
        s.push(';');
        s.push_str(d);
    }
    s.push_str(";Pix;Note/20;Questions;Bonnes;Dernière activité\n");
    for p in v {
        s.push_str(&format!("{};{}", p.pseudo, CLASSES_COURT[p.classe as usize]));
        let doms = domaines_de(p.classe);
        for d in 0..NB_DOMAINES {
            if doms.contains(&d) {
                s.push_str(&format!(";{}", p.niveau(d)));
            } else {
                s.push_str(";");
            }
        }
        s.push_str(&format!(";{};{};{};{};{}\n", p.pix(), note_txt(note_sur_20(p)), p.questions, p.bonnes, p.derniere));
    }
    let chemin = dossier().join("cybernas_resultats.csv");
    match std::fs::write(&chemin, s) {
        Ok(_) => format!("Résultats exportés : {}", chemin.display()),
        Err(e) => format!("Export impossible : {}", e),
    }
}

fn dessiner_schema(ui: &mut egui::Ui, s: &Schema, sombre: bool) {
    match s {
        Schema::Aucun => {}
        Schema::Texte { titre, lignes } => {
            ui.label(RichText::new(titre).strong());
            egui::Frame::new()
                .fill(Color32::from_rgb(20, 24, 30))
                .inner_margin(10.0)
                .corner_radius(6.0)
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    for l in lignes {
                        ui.label(RichText::new(l).monospace().size(14.0).color(Color32::from_rgb(170, 230, 170)));
                    }
                });
        }
        Schema::Mail { de, objet, corps, lien, survol } => {
            let fond = if sombre { Color32::from_gray(45) } else { Color32::from_gray(248) };
            egui::Frame::group(ui.style()).fill(fond).inner_margin(12.0).show(ui, |ui| {
                ui.set_width(ui.available_width().min(760.0));
                ui.label(RichText::new("✉ Messagerie").strong());
                ui.label(format!("De : {}", de));
                ui.label(format!("Objet : {}", objet));
                ui.separator();
                for l in corps {
                    ui.label(l);
                }
                ui.add_space(4.0);
                ui.label(RichText::new(format!("👉 {}", lien)).underline().color(Color32::from_rgb(30, 100, 220)));
                ui.label(RichText::new(format!("(survol de la souris : {})", survol)).small().italics());
            });
        }
        Schema::PareFeu { regles, flux } => {
            dessiner_reseau(ui, sombre);
            ui.add_space(4.0);
            ui.label(RichText::new(format!("Flux à analyser :  {}", flux)).strong().size(17.0).color(Color32::from_rgb(200, 60, 150)));
            ui.add_space(4.0);
            egui::Grid::new("regles").striped(true).spacing([14.0, 4.0]).show(ui, |ui| {
                ui.strong("N°");
                ui.strong("Source");
                ui.strong("Destination");
                ui.strong("Service");
                ui.strong("Action");
                ui.end_row();
                for r in regles {
                    ui.label(format!("{}", r.num));
                    ui.label(&r.src);
                    ui.label(&r.dst);
                    ui.label(&r.service);
                    if r.autorise {
                        ui.label(RichText::new("Autoriser").color(Color32::from_rgb(30, 150, 60)).strong());
                    } else {
                        ui.label(RichText::new("Refuser").color(Color32::from_rgb(210, 50, 50)).strong());
                    }
                    ui.end_row();
                }
            });
        }
    }
}

fn dessiner_reseau(ui: &mut egui::Ui, sombre: bool) {
    let (rect, _) = ui.allocate_exact_size(egui::vec2(760.0, 190.0), egui::Sense::hover());
    let p = ui.painter_at(rect);
    let o = rect.min;
    let txt = if sombre { Color32::WHITE } else { Color32::BLACK };
    let trait_ = egui::Stroke::new(2.0, if sombre { Color32::from_gray(180) } else { Color32::from_gray(90) });
    let boite = |x: f32, y: f32, w: f32, h: f32, coul: Color32, titre: &str, sous: &str| {
        let r = egui::Rect::from_min_size(o + egui::vec2(x, y), egui::vec2(w, h));
        p.rect_filled(r, 8.0, coul);
        p.text(r.center() - egui::vec2(0.0, 9.0), egui::Align2::CENTER_CENTER, titre, egui::FontId::proportional(15.0), Color32::WHITE);
        p.text(r.center() + egui::vec2(0.0, 10.0), egui::Align2::CENTER_CENTER, sous, egui::FontId::proportional(12.0), Color32::WHITE);
        r
    };
    let lan = boite(10.0, 20.0, 220.0, 60.0, Color32::from_rgb(46, 140, 70), "LAN 192.168.10.0/24", "PC élève .25 • PC admin .5");
    let fw = boite(300.0, 20.0, 150.0, 60.0, Color32::from_rgb(200, 60, 60), "🔥 PARE-FEU", "règles ci-dessous");
    let net = boite(520.0, 20.0, 220.0, 60.0, Color32::from_rgb(80, 100, 140), "☁ INTERNET", "203.0.113.50 …");
    let dmz = boite(255.0, 120.0, 240.0, 60.0, Color32::from_rgb(220, 140, 30), "DMZ 172.16.0.0/24", "WEB .10 • MAIL .20");
    p.line_segment([lan.right_center(), fw.left_center()], trait_);
    p.line_segment([fw.right_center(), net.left_center()], trait_);
    p.line_segment([fw.center_bottom(), dmz.center_top()], trait_);
    let _ = txt;
}

// ---------------------------------------------------------------------------
impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        ui.ctx().set_visuals(if self.sombre() { egui::Visuals::dark() } else { egui::Visuals::light() });
        self.barre_haut(ui);
        if !self.info.is_empty() {
            egui::Panel::bottom("info").show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new(&self.info).strong());
                    if ui.small_button("✖").clicked() {
                        self.info.clear();
                    }
                });
            });
        }
        egui::CentralPanel::default().show(ui, |ui| match self.ecran {
            Ecran::Accueil => self.accueil(ui),
            Ecran::Menu => self.menu(ui),
            Ecran::Jeu => self.jeu(ui),
            Ecran::ChoixEntrainement => self.choix_entrainement(ui),
            Ecran::Cours => self.cours(ui),
            Ecran::Profil => self.profil(ui),
            Ecran::ProfCode => self.prof_code(ui),
            Ecran::Prof => self.prof(ui),
        });
    }
}

// ---------------------------------------------------------------------------
// Lancement avec repli OpenGL
// ---------------------------------------------------------------------------
fn journal_chemin() -> std::path::PathBuf {
    dossier().join("cybernas_erreur.txt")
}

fn journal(msg: &str) {
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(journal_chemin()) {
        let _ = writeln!(f, "[{}] {}", date_du_jour(), msg);
    }
}

#[cfg(windows)]
fn boite_message(texte: &str) {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn MessageBoxW(h: *mut core::ffi::c_void, t: *const u16, c: *const u16, u: u32) -> i32;
    }
    let t: Vec<u16> = texte.encode_utf16().chain([0]).collect();
    let c: Vec<u16> = "CyberNAS".encode_utf16().chain([0]).collect();
    unsafe {
        MessageBoxW(std::ptr::null_mut(), t.as_ptr(), c.as_ptr(), 0x10);
    }
}

#[cfg(not(windows))]
fn boite_message(texte: &str) {
    eprintln!("{}", texte);
}

fn lancer(renderer: eframe::Renderer) -> eframe::Result {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("CyberNAS – Cybersécurité (Bac pro CIEL)")
            .with_inner_size([1280.0, 820.0])
            .with_min_inner_size([1000.0, 650.0]),
        renderer,
        ..Default::default()
    };
    eframe::run_native("CyberNAS", options, Box::new(|cc| Ok(Box::new(App::new(cc)))))
}

fn main() {
    std::panic::set_hook(Box::new(|info| {
        journal(&format!("PLANTAGE : {}", info));
    }));
    let args: Vec<String> = std::env::args().collect();
    let opengl = args.iter().any(|a| a == "--opengl");
    let (renderer, nom) = if opengl {
        (eframe::Renderer::Glow, "OpenGL")
    } else {
        (eframe::Renderer::Wgpu, "DirectX/Vulkan (wgpu)")
    };
    let res = std::panic::catch_unwind(|| lancer(renderer));
    let erreur = match res {
        Ok(Ok(())) => return,
        Ok(Err(e)) => format!("{}", e),
        Err(p) => p
            .downcast_ref::<String>()
            .cloned()
            .or_else(|| p.downcast_ref::<&str>().map(|s| s.to_string()))
            .unwrap_or_else(|| "erreur inconnue".into()),
    };
    journal(&format!("Échec du moteur graphique {} : {}", nom, erreur));
    if !opengl {
        if let Ok(exe) = std::env::current_exe() {
            if std::process::Command::new(exe).arg("--opengl").spawn().is_ok() {
                return;
            }
        }
    }
    boite_message(&format!(
        "CyberNAS n'a pas pu démarrer : aucun moteur graphique compatible (DirectX 12, Vulkan ou OpenGL).\n\nDétail : {}\n\nUn rapport a été écrit dans :\n{}",
        erreur,
        journal_chemin().display()
    ));
}

#[cfg(test)]
mod tests_aide {
    use super::*;
    #[test]
    fn chaque_question_pointe_vers_une_section_pertinente() {
        let mut rng = Rng::graine(3);
        let mut manques = std::collections::BTreeMap::new();
        let mut total = 0;
        for classe in 0..3u8 {
            for d in domaines_de(classe) {
                for niv in 1..=5 {
                    for _ in 0..40 {
                        let q = generer(&mut rng, d, niv, classe, &[]);
                        let t = format!("{} {} {}", q.enonce, q.bonne_reponse(), q.explication).to_lowercase();
                        let sec = cours::section_pour(d, &q.enonce, &format!("{} {}", q.bonne_reponse(), q.explication));
                        let ok = cours::CHAPITRES[d].sections[sec].mots.iter().any(|m| t.contains(&m.to_lowercase()));
                        total += 1;
                        if rng.chance(0.02) { println!("MAP {} -> {}", q.enonce.chars().take(60).collect::<String>().replace('\n'," "), cours::reference(d, sec)); }
                        if !ok {
                            *manques.entry(q.enonce.chars().take(70).collect::<String>()).or_insert(0) += 1;
                        }
                    }
                }
            }
        }
        for (k, v) in &manques {
            println!("SANS SECTION ({}): {}", v, k);
        }
        println!("total {}", total);
        assert!(manques.is_empty());
    }
}

#[cfg(test)]
mod tests_comptes {
    use super::*;
    #[test]
    fn controle_detecte_une_modification() {
        let mut p = Profil { pseudo: "lina59".into(), mdp: empreinte("lina59", "secret12"), note_quarts: 10, ..Default::default() };
        p.controle = calcul_controle(&p);
        let json = serde_json::to_string(&p).unwrap();
        let mut relu: Profil = serde_json::from_str(&json).unwrap();
        assert_eq!(relu.controle, calcul_controle(&relu));
        relu.note_quarts = 80; // l'élève se met 20/20
        assert_ne!(relu.controle, calcul_controle(&relu));
        assert!(pseudo_valide("lina_59") && !pseudo_valide("li") && !pseudo_valide("../x") && !pseudo_valide("élève"));
    }
}
