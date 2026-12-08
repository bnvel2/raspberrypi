//! Vulnérabilités connues des services courants et solutions pour les corriger.
//!
//! ATTENTION : le scanner ne connaît que le NUMÉRO du port ouvert, pas la version du
//! logiciel qui l'écoute. Les vulnérabilités listées ici sont donc celles qui EXISTENT
//! pour ce type de service : elles sont « possibles », pas « confirmées ». Pour savoir si
//! une machine est réellement touchée, il faut vérifier la version installée et ses mises
//! à jour (exercice possible en TP).
//!
//! Les références CVE renvoient à la base publique https://www.cve.org.

/// Niveau de risque d'un port laissé ouvert sur un réseau local.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Risque {
    Faible,
    Moyen,
    Eleve,
    Critique,
}

impl Risque {
    pub fn libelle(self) -> &'static str {
        match self {
            Risque::Faible => "faible",
            Risque::Moyen => "moyen",
            Risque::Eleve => "élevé",
            Risque::Critique => "critique",
        }
    }
}

/// Fiche d'un service : vulnérabilités connues et solutions.
pub struct Fiche {
    pub port: u16,
    pub service: &'static str,
    pub risque: Risque,
    pub vulnerabilites: &'static [&'static str],
    pub solutions: &'static [&'static str],
}

/// Base des fiches, triée par numéro de port.
pub const FICHES: &[Fiche] = &[
    Fiche {
        port: 21,
        service: "ftp",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Identifiants et fichiers transmis en clair (capturables avec Wireshark)",
            "Connexion anonyme parfois autorisée",
            "Porte dérobée de vsftpd 2.3.4 (CVE-2011-2523)",
            "Attaque par force brute des mots de passe",
        ],
        solutions: &[
            "Remplacer par SFTP (via SSH) ou FTPS",
            "Désactiver le compte anonyme",
            "Mettre à jour le serveur FTP",
            "Fermer le port s'il ne sert pas",
        ],
    },
    Fiche {
        port: 22,
        service: "ssh",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Force brute sur les mots de passe",
            "regreSSHion : exécution de code à distance sur OpenSSH 8.5p1 à 9.7p1 (CVE-2024-6387)",
            "Terrapin : affaiblissement du chiffrement (CVE-2023-48795)",
        ],
        solutions: &[
            "Authentification par clé, désactiver les mots de passe",
            "Interdire la connexion root (PermitRootLogin no)",
            "Mettre à jour OpenSSH",
            "Limiter les adresses autorisées, fail2ban",
        ],
    },
    Fiche {
        port: 23,
        service: "telnet",
        risque: Risque::Critique,
        vulnerabilites: &[
            "Tout circule en clair, mots de passe compris",
            "Identifiants par défaut exploités par les botnets (Mirai)",
        ],
        solutions: &[
            "Désactiver Telnet",
            "Utiliser SSH à la place (Cisco : transport input ssh)",
            "Changer les mots de passe par défaut",
        ],
    },
    Fiche {
        port: 25,
        service: "smtp",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Relais ouvert : envoi de spam par des inconnus",
            "Énumération des comptes avec VRFY / EXPN",
            "Messages transmis en clair sans STARTTLS",
        ],
        solutions: &[
            "Interdire le relais aux machines extérieures",
            "Désactiver VRFY et EXPN",
            "Activer STARTTLS, utiliser 587 avec authentification",
        ],
    },
    Fiche {
        port: 53,
        service: "dns",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Résolveur ouvert utilisé pour des attaques DDoS par amplification",
            "Transfert de zone (AXFR) qui révèle tout le plan du réseau",
            "Empoisonnement du cache (faille Kaminsky, CVE-2008-1447)",
        ],
        solutions: &[
            "Limiter la récursion au réseau local",
            "Interdire AXFR sauf vers les serveurs secondaires",
            "Mettre à jour le serveur DNS, activer DNSSEC",
        ],
    },
    Fiche {
        port: 80,
        service: "http",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Données et mots de passe transmis en clair",
            "Failles des applications web (injection SQL, XSS : top 10 OWASP)",
            "Interfaces d'administration avec mot de passe par défaut (box, caméras, imprimantes)",
        ],
        solutions: &[
            "Rediriger vers HTTPS (443)",
            "Changer les mots de passe par défaut",
            "Mettre à jour le serveur et le micrologiciel",
            "Ne pas exposer l'administration sur Internet",
        ],
    },
    Fiche {
        port: 110,
        service: "pop3",
        risque: Risque::Moyen,
        vulnerabilites: &["Courriels et mots de passe transmis en clair"],
        solutions: &["Utiliser POP3S (port 995)", "Fermer le port 110"],
    },
    Fiche {
        port: 111,
        service: "rpcbind",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Révèle la liste des services RPC/NFS de la machine",
            "Utilisé pour des attaques DDoS par amplification",
        ],
        solutions: &[
            "Désactiver rpcbind si NFS n'est pas utilisé",
            "Filtrer le port au pare-feu",
        ],
    },
    Fiche {
        port: 135,
        service: "rpc",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Ver Blaster via DCOM RPC (CVE-2003-0352, anciens Windows)",
            "Énumération des services Windows",
        ],
        solutions: &[
            "Installer les mises à jour Windows",
            "Bloquer le port depuis l'extérieur du réseau local",
            "Activer le pare-feu Windows",
        ],
    },
    Fiche {
        port: 139,
        service: "netbios",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Énumération des noms, comptes et partages (sessions nulles)",
            "Ancien partage de fichiers SMBv1",
        ],
        solutions: &[
            "Désactiver NetBIOS sur TCP/IP dans la carte réseau",
            "Désactiver SMBv1",
            "Bloquer 137-139 au pare-feu",
        ],
    },
    Fiche {
        port: 143,
        service: "imap",
        risque: Risque::Moyen,
        vulnerabilites: &["Courriels et mots de passe transmis en clair"],
        solutions: &["Utiliser IMAPS (port 993)", "Fermer le port 143"],
    },
    Fiche {
        port: 389,
        service: "ldap",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Connexion anonyme qui révèle l'annuaire (comptes, groupes)",
            "Identifiants transmis en clair",
        ],
        solutions: &[
            "Interdire la connexion anonyme",
            "Utiliser LDAPS (636) et la signature LDAP",
        ],
    },
    Fiche {
        port: 443,
        service: "https",
        risque: Risque::Faible,
        vulnerabilites: &[
            "Anciens protocoles SSLv3 / TLS 1.0 (POODLE, CVE-2014-3566)",
            "Heartbleed sur OpenSSL 1.0.1 à 1.0.1f (CVE-2014-0160)",
            "Certificat expiré ou auto-signé : risque d'interception",
        ],
        solutions: &[
            "N'accepter que TLS 1.2 et 1.3",
            "Mettre à jour OpenSSL et le serveur web",
            "Installer un certificat valide (ex. Let's Encrypt)",
        ],
    },
    Fiche {
        port: 445,
        service: "smb",
        risque: Risque::Critique,
        vulnerabilites: &[
            "EternalBlue / WannaCry sur SMBv1 (MS17-010, CVE-2017-0144)",
            "SMBGhost sur SMBv3.1.1 (CVE-2020-0796)",
            "Partages accessibles sans mot de passe",
            "Propagation des rançongiciels",
        ],
        solutions: &[
            "Installer les mises à jour Windows",
            "Désactiver SMBv1",
            "Ne jamais exposer 445 sur Internet",
            "Activer la signature SMB, vérifier les droits des partages",
        ],
    },
    Fiche {
        port: 502,
        service: "modbus",
        risque: Risque::Critique,
        vulnerabilites: &[
            "Aucune authentification : n'importe qui peut lire et écrire les registres d'un automate",
            "Aucun chiffrement",
        ],
        solutions: &[
            "Isoler les automates dans un VLAN industriel",
            "Filtrer l'accès au port 502 (pare-feu, ACL)",
            "Ne jamais exposer Modbus sur Internet",
        ],
    },
    Fiche {
        port: 554,
        service: "rtsp",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Flux vidéo des caméras visible sans mot de passe",
            "Identifiants par défaut des caméras IP",
            "Micrologiciels de caméras rarement mis à jour",
        ],
        solutions: &[
            "Activer l'authentification RTSP et changer le mot de passe",
            "Mettre à jour le micrologiciel de la caméra",
            "Placer les caméras dans un VLAN séparé",
        ],
    },
    Fiche {
        port: 1433,
        service: "mssql",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Base de données exposée sur le réseau",
            "Force brute sur le compte « sa »",
        ],
        solutions: &[
            "Désactiver ou renommer le compte « sa », mot de passe fort",
            "N'autoriser que les serveurs applicatifs (pare-feu)",
            "Installer les mises à jour SQL Server",
        ],
    },
    Fiche {
        port: 1883,
        service: "mqtt",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Broker sans mot de passe : lecture et pilotage des objets connectés",
            "Messages transmis en clair",
        ],
        solutions: &[
            "Interdire l'accès anonyme (allow_anonymous false)",
            "Créer un compte par appareil",
            "Utiliser MQTT sur TLS (port 8883)",
        ],
    },
    Fiche {
        port: 3306,
        service: "mysql",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Base de données exposée sur le réseau",
            "Compte root sans mot de passe ou faible",
        ],
        solutions: &[
            "Écouter seulement en local (bind-address = 127.0.0.1)",
            "Lancer mysql_secure_installation",
            "Mettre à jour MySQL / MariaDB",
        ],
    },
    Fiche {
        port: 3389,
        service: "rdp",
        risque: Risque::Critique,
        vulnerabilites: &[
            "BlueKeep : exécution de code sans authentification (CVE-2019-0708)",
            "Force brute des mots de passe",
            "Porte d'entrée fréquente des rançongiciels",
        ],
        solutions: &[
            "Installer les mises à jour Windows",
            "Activer l'authentification NLA",
            "Ne jamais exposer RDP sur Internet : passer par un VPN",
            "Verrouillage des comptes après plusieurs échecs, MFA",
        ],
    },
    Fiche {
        port: 5432,
        service: "postgresql",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Base de données exposée sur le réseau",
            "Règles « trust » dans pg_hba.conf : connexion sans mot de passe",
        ],
        solutions: &[
            "Écouter seulement en local (listen_addresses)",
            "Remplacer « trust » par scram-sha-256",
            "Mettre à jour PostgreSQL",
        ],
    },
    Fiche {
        port: 5900,
        service: "vnc",
        risque: Risque::Eleve,
        vulnerabilites: &[
            "Accès sans mot de passe ou mot de passe faible (8 caractères max en VNC classique)",
            "Écran et clavier transmis sans chiffrement",
        ],
        solutions: &[
            "Mot de passe fort, ou désactiver VNC",
            "Passer par un tunnel SSH ou un VPN",
            "Limiter les adresses autorisées",
        ],
    },
    Fiche {
        port: 6379,
        service: "redis",
        risque: Risque::Critique,
        vulnerabilites: &[
            "Pas d'authentification par défaut",
            "Prise de contrôle de la machine en écrivant des fichiers avec CONFIG SET",
        ],
        solutions: &[
            "Écouter seulement en local (bind 127.0.0.1, protected-mode yes)",
            "Définir un mot de passe (requirepass) ou des ACL",
        ],
    },
    Fiche {
        port: 8080,
        service: "http-alt",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Consoles d'administration (ex. Tomcat Manager) avec mots de passe par défaut",
            "Proxy ouvert utilisable par des inconnus",
            "Données transmises en clair",
        ],
        solutions: &[
            "Changer les mots de passe par défaut",
            "Restreindre l'accès aux adresses d'administration",
            "Passer en HTTPS, fermer si inutile",
        ],
    },
    Fiche {
        port: 8123,
        service: "home-assistant",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Interface domotique exposée : pilotage de la maison si le compte est compromis",
            "Failles corrigées dans les anciennes versions",
        ],
        solutions: &[
            "Mettre à jour Home Assistant",
            "Activer l'authentification à deux facteurs",
            "Accès distant par VPN ou Nabu Casa plutôt qu'une redirection de port",
        ],
    },
    Fiche {
        port: 8443,
        service: "https-alt",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Interfaces d'administration (pare-feu, NAS, contrôleurs Wi-Fi) visibles sur le réseau",
            "Certificat auto-signé : risque d'interception",
        ],
        solutions: &[
            "Restreindre l'accès aux postes d'administration",
            "Changer les mots de passe par défaut, mettre à jour",
        ],
    },
    Fiche {
        port: 9100,
        service: "impression",
        risque: Risque::Moyen,
        vulnerabilites: &[
            "Impression brute sans authentification",
            "Commandes PJL qui lisent ou modifient la configuration de l'imprimante",
        ],
        solutions: &[
            "Limiter l'impression aux postes du réseau (ACL de l'imprimante)",
            "Mettre à jour le micrologiciel",
            "Désactiver les protocoles d'impression inutiles",
        ],
    },
    Fiche {
        port: 9200,
        service: "elasticsearch",
        risque: Risque::Critique,
        vulnerabilites: &[
            "Anciennes versions sans authentification : fuites de données massives",
        ],
        solutions: &[
            "Activer la sécurité (xpack.security.enabled: true)",
            "Ne pas exposer le port hors du serveur applicatif",
        ],
    },
    Fiche {
        port: 27017,
        service: "mongodb",
        risque: Risque::Critique,
        vulnerabilites: &[
            "Anciennes installations sans authentification : bases effacées et rançonnées (vagues de 2017)",
        ],
        solutions: &[
            "Activer l'authentification (security.authorization: enabled)",
            "Écouter seulement en local (bindIp 127.0.0.1)",
        ],
    },
];

/// Ports de la base, à utiliser avec « --ports etendu ».
pub fn ports_connus() -> Vec<u16> {
    FICHES.iter().map(|f| f.port).collect()
}

/// Fiche d'un port, s'il est dans la base.
pub fn fiche(port: u16) -> Option<&'static Fiche> {
    FICHES.iter().find(|f| f.port == port)
}

/// Texte court pour un port : « 445/smb [critique] : vuln 1 ; vuln 2 ».
pub fn vulnerabilites_en_texte(port: u16) -> String {
    match fiche(port) {
        Some(f) => format!(
            "{}/{} [{}] : {}",
            port,
            f.service,
            f.risque.libelle(),
            f.vulnerabilites.join(" ; ")
        ),
        None => format!("{port}/? : pas de fiche, vérifier le service à la main"),
    }
}

/// Texte court des solutions pour un port.
pub fn solutions_en_texte(port: u16) -> String {
    match fiche(port) {
        Some(f) => format!("{}/{} : {}", port, f.service, f.solutions.join(" ; ")),
        None => format!("{port}/? : fermer le port s'il ne sert pas"),
    }
}

/// Risque le plus élevé parmi des ports ouverts.
pub fn risque_max(ports: &[u16]) -> Option<Risque> {
    ports
        .iter()
        .filter_map(|p| fiche(*p).map(|f| f.risque))
        .max()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_triee_sans_doublon_et_complete() {
        for w in FICHES.windows(2) {
            assert!(
                w[0].port < w[1].port,
                "base mal triée autour du port {}",
                w[1].port
            );
        }
        for f in FICHES {
            assert!(
                !f.vulnerabilites.is_empty(),
                "port {} sans vulnérabilité",
                f.port
            );
            assert!(!f.solutions.is_empty(), "port {} sans solution", f.port);
        }
    }

    #[test]
    fn ports_par_defaut_tous_documentes() {
        for p in crate::ports::PORTS_PAR_DEFAUT {
            assert!(fiche(*p).is_some(), "port par défaut {p} absent de la base");
        }
    }

    #[test]
    fn textes_et_risque() {
        assert!(vulnerabilites_en_texte(445).contains("CVE-2017-0144"));
        assert!(vulnerabilites_en_texte(445).starts_with("445/smb [critique]"));
        assert!(solutions_en_texte(23).contains("SSH"));
        assert!(vulnerabilites_en_texte(12345).contains("pas de fiche"));
        assert_eq!(risque_max(&[80, 3389, 443]), Some(Risque::Critique));
        assert_eq!(risque_max(&[12345]), None);
    }
}
