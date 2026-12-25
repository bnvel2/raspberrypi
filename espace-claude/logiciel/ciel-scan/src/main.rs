//! ciel-scan : scanner réseau pédagogique (bac pro CIEL).
//!
//! Programme écrit de zéro à partir de protocoles publics (ICMP, ARP, TCP, DNS,
//! SNMP, SMB, Wake-on-LAN). Il ne reprend ni code ni fichier de données
//! d'un logiciel tiers.

mod arp;
mod cible;
mod flux;
mod oui;
mod ping;
mod ports;
mod shares;
mod snmp;
mod vulns;
mod wol;

use clap::{Args, Parser, Subcommand};
use std::net::{IpAddr, Ipv4Addr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Duration;

#[derive(Parser)]
#[command(
    name = "ciel-scan",
    version,
    about = "Scanner réseau pédagogique (bac pro CIEL). N'analysez que des réseaux dont vous avez l'autorisation."
)]
struct Cli {
    #[command(subcommand)]
    commande: Commande,
}

#[derive(Subcommand)]
enum Commande {
    /// Détecte les machines d'une cible et collecte leurs informations
    Scan(ArgsScan),
    /// Envoie un paquet Wake-on-LAN (réveil réseau) à une adresse MAC
    Wol(ArgsWol),
}

#[derive(Args)]
struct ArgsScan {
    /// Cible : 192.168.1.10, 192.168.1.0/24, 192.168.1.10-50, ou une liste séparée par des virgules
    cible: String,
    /// Ports TCP à tester : « defaut », « etendu » (tous les ports de la base des vulnérabilités), ou une liste comme 22,80,8000-8010
    #[arg(long, default_value = "defaut")]
    ports: String,
    /// Délai d'attente par test, en millisecondes
    #[arg(long, default_value_t = 400)]
    delai_ms: u64,
    /// Nombre de machines analysées en parallèle
    #[arg(long, default_value_t = 64)]
    threads: usize,
    /// Base des fabricants (IEEE oui.txt / oui.csv, ou « manuf » de Wireshark)
    #[arg(long, value_name = "FICHIER")]
    oui: Option<PathBuf>,
    /// Interroge SNMP v2c ; communauté facultative (« public » par défaut)
    #[arg(long, value_name = "COMMUNAUTE", num_args = 0..=1, default_missing_value = "public")]
    snmp: Option<String>,
    /// Liste les dossiers partagés (SMB) des machines qui ont le port 445 ouvert (Windows)
    #[arg(long)]
    partages: bool,
    /// Enregistre le résultat dans un fichier CSV (séparateur « ; », lisible par Excel)
    #[arg(long, value_name = "FICHIER")]
    csv: Option<PathBuf>,
    /// Affiche aussi les adresses qui ne répondent pas
    #[arg(long)]
    tout: bool,
    /// Masque le tableau des vulnérabilités et solutions des ports ouverts
    #[arg(long)]
    sans_vulns: bool,
    /// Sortie en direct, une ligne JSON par événement (utilisée par l'interface graphique)
    #[arg(long)]
    flux: bool,
    /// Autorise l'analyse d'adresses publiques (uniquement avec l'accord écrit du propriétaire)
    #[arg(long)]
    autoriser_public: bool,
}

#[derive(Args)]
struct ArgsWol {
    /// Adresse MAC de la machine à réveiller (AA:BB:CC:DD:EE:FF)
    mac: String,
    /// Adresse de diffusion du réseau (par défaut 255.255.255.255)
    #[arg(long, default_value = "255.255.255.255")]
    diffusion: Ipv4Addr,
}

struct Reglages {
    ports: Vec<u16>,
    delai_ms: u64,
    oui: oui::BaseOui,
    snmp: Option<String>,
    partages: bool,
}

struct Hote {
    ip: Ipv4Addr,
    ping: Option<f32>,
    ports: Vec<u16>,
    nom: Option<String>,
    mac: Option<arp::Mac>,
    fabricant: Option<String>,
    snmp: Option<snmp::InfoSnmp>,
    partages: Option<Result<Vec<shares::Partage>, String>>,
}

impl Hote {
    fn en_ligne(&self) -> bool {
        self.ping.is_some() || !self.ports.is_empty()
    }
}

fn sonder(ip: Ipv4Addr, cfg: &Reglages) -> Hote {
    let delai = Duration::from_millis(cfg.delai_ms.max(1));
    let mut h = Hote {
        ip,
        ping: ping::mesurer(ip, cfg.delai_ms),
        ports: ports::ports_ouverts(ip, &cfg.ports, delai),
        nom: None,
        mac: None,
        fabricant: None,
        snmp: None,
        partages: None,
    };
    if !h.en_ligne() {
        return h;
    }
    h.nom = dns_lookup::lookup_addr(&IpAddr::V4(ip))
        .ok()
        .filter(|n| *n != ip.to_string());
    h.mac = arp::mac_de(ip);
    h.fabricant = h.mac.as_ref().and_then(|m| cfg.oui.fabricant(m));
    if let Some(communaute) = &cfg.snmp {
        h.snmp = snmp::interroger(
            ip,
            communaute,
            Duration::from_millis(cfg.delai_ms.max(1000)),
        );
    }
    if cfg.partages && h.ports.contains(&445) {
        h.partages = Some(shares::lister(ip));
    }
    h
}

fn tronquer(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        s.to_string()
    } else {
        s.chars().take(n.saturating_sub(1)).collect::<String>() + "…"
    }
}

fn ports_en_texte(p: &[u16]) -> String {
    p.iter()
        .map(|x| format!("{}/{}", x, ports::nom_service(*x)))
        .collect::<Vec<_>>()
        .join(", ")
}

fn partages_en_texte(p: &Option<Result<Vec<shares::Partage>, String>>) -> String {
    match p {
        None => String::new(),
        Some(Err(e)) => format!("(erreur : {e})"),
        Some(Ok(v)) => v
            .iter()
            .map(|s| {
                if s.commentaire.is_empty() {
                    format!("{} [{}]", s.nom, s.genre)
                } else {
                    format!("{} [{}] {}", s.nom, s.genre, s.commentaire)
                }
            })
            .collect::<Vec<_>>()
            .join(", "),
    }
}

/// Coupe un texte en lignes d'au plus `largeur` caractères (sans couper les mots).
fn couper(texte: &str, largeur: usize) -> Vec<String> {
    let mut lignes = Vec::new();
    let mut ligne = String::new();
    for mot in texte.split_whitespace() {
        let n = ligne.chars().count();
        if n > 0 && n + 1 + mot.chars().count() > largeur {
            lignes.push(std::mem::take(&mut ligne));
        }
        if !ligne.is_empty() {
            ligne.push(' ');
        }
        ligne.push_str(mot);
    }
    if !ligne.is_empty() {
        lignes.push(ligne);
    }
    lignes
}

/// Transforme une liste en puces « - … » coupées à la largeur de la colonne.
fn puces(elements: &[&str], largeur: usize) -> Vec<String> {
    let mut sortie = Vec::new();
    for e in elements {
        for (i, l) in couper(e, largeur.saturating_sub(2)).into_iter().enumerate() {
            sortie.push(if i == 0 {
                format!("- {l}")
            } else {
                format!("  {l}")
            });
        }
    }
    sortie
}

const LARG_VULN: usize = 42;
const LARG_SOL: usize = 40;

/// Tableau « Ports ouverts » d'une machine : port, risque, vulnérabilités connues, solutions.
fn afficher_vulns(ports_ouverts: &[u16]) {
    if ports_ouverts.is_empty() {
        return;
    }
    println!(
        "    {:<16} {:<9} {:<LARG_VULN$}  {}",
        "PORT OUVERT", "RISQUE", "VULNÉRABILITÉS CONNUES (possibles)", "SOLUTIONS"
    );
    for &p in ports_ouverts {
        let (service, risque, vulns, sols) = match vulns::fiche(p) {
            Some(f) => (
                f.service,
                f.risque.libelle().to_uppercase(),
                puces(f.vulnerabilites, LARG_VULN),
                puces(f.solutions, LARG_SOL),
            ),
            None => (
                ports::nom_service(p),
                "?".to_string(),
                puces(
                    &["Pas de fiche : identifier le service à la main"],
                    LARG_VULN,
                ),
                puces(&["Fermer le port s'il ne sert pas"], LARG_SOL),
            ),
        };
        let etiquette = tronquer(&format!("{p}/{service}"), 16);
        for i in 0..vulns.len().max(sols.len()) {
            let (col1, col2) = if i == 0 {
                (etiquette.as_str(), risque.as_str())
            } else {
                ("", "")
            };
            println!(
                "    {:<16} {:<9} {:<LARG_VULN$}  {}",
                col1,
                col2,
                vulns.get(i).map(String::as_str).unwrap_or(""),
                sols.get(i).map(String::as_str).unwrap_or("")
            );
        }
    }
    println!();
}

/// Protège contre l'« injection de formule » : un texte venant du réseau qui commence par
/// = + - @ serait interprété comme une formule par Excel.
fn champ_csv(s: &str) -> String {
    let mut texte = s.to_string();
    if texte.starts_with(['=', '+', '-', '@']) {
        texte.insert(0, '\'');
    }
    format!("\"{}\"", texte.replace('"', "\"\""))
}

fn ecrire_csv(chemin: &PathBuf, hotes: &[&Hote]) -> std::io::Result<()> {
    // Le BOM UTF-8 permet à Excel de lire correctement les accents.
    let mut sortie = String::from(
        "\u{FEFF}IP;Nom;MAC;Fabricant;Ports;Risque max;Vulnérabilités connues (ports ouverts);Solutions;SNMP nom;SNMP description;Partages\r\n",
    );
    for h in hotes {
        let (snmp_nom, snmp_desc) = match &h.snmp {
            Some(i) => (
                i.nom.clone().unwrap_or_default(),
                i.description.clone().unwrap_or_default(),
            ),
            None => (String::new(), String::new()),
        };
        let champs = [
            h.ip.to_string(),
            h.nom.clone().unwrap_or_default(),
            h.mac.as_ref().map(arp::formater).unwrap_or_default(),
            h.fabricant.clone().unwrap_or_default(),
            ports_en_texte(&h.ports),
            vulns::risque_max(&h.ports)
                .map(|r| r.libelle().to_string())
                .unwrap_or_default(),
            h.ports
                .iter()
                .map(|p| vulns::vulnerabilites_en_texte(*p))
                .collect::<Vec<_>>()
                .join(" | "),
            h.ports
                .iter()
                .map(|p| vulns::solutions_en_texte(*p))
                .collect::<Vec<_>>()
                .join(" | "),
            snmp_nom,
            snmp_desc,
            partages_en_texte(&h.partages),
        ];
        let ligne: Vec<String> = champs.iter().map(|c| champ_csv(c)).collect();
        sortie.push_str(&ligne.join(";"));
        sortie.push_str("\r\n");
    }
    std::fs::write(chemin, sortie)
}

fn commande_scan(a: ArgsScan) -> Result<(), String> {
    let ips = cible::analyser_cibles(&a.cible)?;
    cible::verifier_perimetre(&ips, a.autoriser_public)?;
    let liste_ports = ports::analyser_ports(&a.ports)?;

    let mut base = oui::BaseOui::integree();
    if let Some(chemin) = &a.oui {
        let n = base
            .charger_fichier(chemin)
            .map_err(|e| format!("lecture de {} impossible : {e}", chemin.display()))?;
        eprintln!(
            "Base des fabricants : {n} entrées chargées depuis {}",
            chemin.display()
        );
    } else {
        eprintln!(
            "Base des fabricants : liste d'exemples seulement (voir --oui pour la base complète)."
        );
    }

    let cfg = Reglages {
        ports: liste_ports,
        delai_ms: a.delai_ms,
        oui: base,
        snmp: a.snmp.clone(),
        partages: a.partages,
    };

    if a.flux {
        flux::debut(ips.len(), &cfg.ports);
    }
    eprintln!(
        "Analyse de {} adresse(s), {} port(s) par machine, {} machine(s) en parallèle…",
        ips.len(),
        cfg.ports.len(),
        a.threads.clamp(1, 512).min(ips.len())
    );

    let suivant = AtomicUsize::new(0);
    let resultats: Mutex<Vec<Hote>> = Mutex::new(Vec::new());
    let nb_threads = a.threads.clamp(1, 512).min(ips.len());
    std::thread::scope(|s| {
        for _ in 0..nb_threads {
            s.spawn(|| loop {
                let i = suivant.fetch_add(1, Ordering::Relaxed);
                if i >= ips.len() {
                    break;
                }
                let h = sonder(ips[i], &cfg);
                if a.flux {
                    flux::hote(&h);
                }
                resultats.lock().unwrap().push(h);
            });
        }
    });
    let mut hotes = resultats.into_inner().unwrap();
    hotes.sort_by_key(|h| h.ip);
    if a.flux {
        flux::fin(hotes.iter().filter(|h| h.en_ligne()).count());
        return Ok(());
    }

    let affiches: Vec<&Hote> = hotes.iter().filter(|h| a.tout || h.en_ligne()).collect();
    println!(
        "{:<16} {:<26} {:<17} {:<26} PORTS OUVERTS",
        "ADRESSE IP", "NOM", "MAC", "FABRICANT"
    );
    for h in &affiches {
        let etat = if h.en_ligne() {
            ""
        } else {
            "(pas de réponse)"
        };
        println!(
            "{:<16} {:<26} {:<17} {:<26} {}{}",
            h.ip,
            tronquer(h.nom.as_deref().unwrap_or("-"), 26),
            h.mac
                .as_ref()
                .map(arp::formater)
                .unwrap_or_else(|| "-".into()),
            tronquer(h.fabricant.as_deref().unwrap_or("-"), 26),
            ports_en_texte(&h.ports),
            etat
        );
        if let Some(info) = &h.snmp {
            println!(
                "    SNMP  nom : {}   description : {}",
                info.nom.as_deref().unwrap_or("-"),
                tronquer(info.description.as_deref().unwrap_or("-"), 80)
            );
        }
        match &h.partages {
            Some(Ok(v)) if !v.is_empty() => {
                println!("    Partages : {}", partages_en_texte(&h.partages))
            }
            Some(Ok(_)) => println!("    Partages : aucun"),
            Some(Err(e)) => println!("    Partages : {e}"),
            None => {}
        }
        if !a.sans_vulns {
            afficher_vulns(&h.ports);
        }
    }
    let en_ligne = hotes.iter().filter(|h| h.en_ligne()).count();
    println!(
        "\n{} machine(s) détectée(s) sur {} adresse(s) analysée(s).",
        en_ligne,
        ips.len()
    );
    if !a.sans_vulns && affiches.iter().any(|h| !h.ports.is_empty()) {
        println!(
            "Vulnérabilités déduites du seul numéro de port : elles sont possibles, pas confirmées.\n\
             Vérifiez la version installée et ses mises à jour (références sur https://www.cve.org)."
        );
    }

    if let Some(chemin) = &a.csv {
        let a_ecrire: Vec<&Hote> = hotes.iter().filter(|h| a.tout || h.en_ligne()).collect();
        ecrire_csv(chemin, &a_ecrire)
            .map_err(|e| format!("écriture de {} impossible : {e}", chemin.display()))?;
        println!("Résultat enregistré dans {}", chemin.display());
    }
    Ok(())
}

fn commande_wol(a: ArgsWol) -> Result<(), String> {
    let mac = wol::analyser_mac(&a.mac)?;
    wol::envoyer(&mac, a.diffusion).map_err(|e| format!("envoi impossible : {e}"))?;
    println!(
        "Paquet Wake-on-LAN envoyé à {} via {}:9 (le réveil dépend de la carte réseau et du BIOS).",
        arp::formater(&mac),
        a.diffusion
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coupe_sans_depasser() {
        let l = couper(
            "EternalBlue / WannaCry sur SMBv1 (MS17-010, CVE-2017-0144) et autres",
            20,
        );
        assert!(l.iter().all(|x| x.chars().count() <= 20), "{l:?}");
        assert_eq!(
            l.join(" "),
            "EternalBlue / WannaCry sur SMBv1 (MS17-010, CVE-2017-0144) et autres"
        );
        let p = puces(&["un deux trois quatre cinq six"], 12);
        assert!(p[0].starts_with("- ") && p[1].starts_with("  "));
    }
}

#[cfg(windows)]
fn preparer_console() {
    // Affichage correct des accents dans la console Windows (UTF-8).
    unsafe {
        windows_sys::Win32::System::Console::SetConsoleOutputCP(65001);
    }
}

#[cfg(not(windows))]
fn preparer_console() {}

/// Pose une question dans la console ; Entrée seule renvoie la valeur proposée.
fn demander(question: &str, defaut: &str) -> String {
    use std::io::Write;
    if defaut.is_empty() {
        print!("{question} : ");
    } else {
        print!("{question} [{defaut}] : ");
    }
    let _ = std::io::stdout().flush();
    let mut ligne = String::new();
    if std::io::stdin().read_line(&mut ligne).unwrap_or(0) == 0 {
        return defaut.to_string();
    }
    let ligne = ligne.trim();
    if ligne.is_empty() {
        defaut.to_string()
    } else {
        ligne.to_string()
    }
}

fn attendre_entree() {
    let _ = demander("\nAppuyez sur Entrée pour fermer la fenêtre", "");
}

/// Mode « double-clic » : aucun argument, on pose les questions puis on garde la fenêtre ouverte.
fn mode_interactif() -> Result<(), String> {
    println!(
        "=== ciel-scan v{} : scanner réseau pédagogique (bac pro CIEL) ===",
        env!("CARGO_PKG_VERSION")
    );
    println!("N'analysez que des réseaux dont vous avez l'autorisation.");
    println!("Appuyez sur Entrée pour garder la valeur proposée entre crochets.\n");
    let cible = demander(
        "Réseau ou adresse à analyser (ex. 192.168.1.0/24, 192.168.1.10-50)",
        "192.168.1.0/24",
    );
    let ports = demander(
        "Ports : defaut, etendu (tous les ports connus) ou liste 22,80,443",
        "defaut",
    );
    let csv = demander("Enregistrer le résultat dans resultat.csv ? (o/n)", "n");
    let csv = if csv.to_lowercase().starts_with('o') {
        Some(PathBuf::from("resultat.csv"))
    } else {
        None
    };
    println!();
    commande_scan(ArgsScan {
        cible,
        ports,
        delai_ms: 400,
        threads: 64,
        oui: None,
        snmp: None,
        partages: false,
        csv,
        tout: false,
        sans_vulns: false,
        flux: false,
        autoriser_public: false,
    })
}

fn main() {
    preparer_console();
    if std::env::args_os().len() <= 1 {
        let resultat = mode_interactif();
        if let Err(e) = resultat {
            eprintln!("Erreur : {e}");
        }
        attendre_entree();
        return;
    }
    let cli = Cli::parse();
    let resultat = match cli.commande {
        Commande::Scan(a) => commande_scan(a),
        Commande::Wol(a) => commande_wol(a),
    };
    if let Err(e) = resultat {
        eprintln!("Erreur : {e}");
        std::process::exit(2);
    }
}
