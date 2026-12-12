//! Cours (aide) : un chapitre par compétence, des sections numérotées « Aide c.s ».
//! Chaque section porte des mots-clés qui servent à relier une question à la bonne section.

pub struct Section {
    pub titre: &'static str,
    pub texte: &'static str,
    pub mots: &'static [&'static str],
}

pub struct Chapitre {
    pub titre: &'static str,
    pub classes: &'static str,
    pub sections: &'static [Section],
}

const fn sec(titre: &'static str, texte: &'static str, mots: &'static [&'static str]) -> Section {
    Section { titre, texte, mots }
}

pub const CHAPITRES: [Chapitre; 8] = [
    Chapitre { titre: "Hygiène numérique & mots de passe", classes: "2nde, 1re, Tle", sections: &[
        sec("Les bons réflexes au quotidien",
"• Verrouiller sa session dès qu'on quitte le poste : touches Windows + L.\n\
• Installer rapidement les mises à jour : elles corrigent des failles connues des attaquants.\n\
• Ne jamais brancher une clé USB inconnue : elle peut lancer un programme malveillant. On la remet au responsable informatique.\n\
• Utiliser un compte standard au quotidien ; le compte administrateur ne sert qu'à l'administration.\n\
• Principe du moindre privilège : chacun n'a que les droits nécessaires à son travail.\n\
• L'ANSSI publie le « Guide d'hygiène informatique » (42 mesures) pour les organisations.",
            &["verrouill", "mise à jour", "mises à jour", "clé usb", "standard", "moindre privilège", "administrateur", "anssi", "42 mesures", "hygiène"]),
        sec("Un bon mot de passe",
"• Long avant tout : au moins 12 caractères, ou une phrase de passe de plusieurs mots sans lien (ex. Tortue-Velo-Nuage-42).\n\
• Jamais d'informations personnelles (prénom, date de naissance, nom du chien) ni de suites du clavier (azerty, 123456).\n\
• Un mot de passe différent par compte : sinon, un site piraté ouvre tous les autres (« credential stuffing »).\n\
• Stockage : un gestionnaire de mots de passe (KeePass, Bitwarden), jamais un post-it ou un fichier texte.\n\
• Changer immédiatement les mots de passe par défaut des appareils (caméras, box : admin/admin).",
            &["robuste", "mot de passe", "même mot de passe", "gestionnaire", "par défaut", "admin / admin", "phrase de passe"]),
        sec("Compter les combinaisons et les bits",
"Nombre de combinaisons = N^L, où N = nombre de symboles possibles et L = longueur.\n\
  Exemples : 10 chiffres → N = 10 ; minuscules → 26 ; minuscules + majuscules → 52 ; lettres + chiffres → 62 ; tous les caractères du clavier → 94.\n\
  Un code PIN de 4 chiffres : 10^4 = 10 000 combinaisons seulement.\n\
Force en bits = L × log₂(N). Si N = 16 → 4 bits par caractère ; 32 → 5 bits ; 64 → 6 bits.\n\
  Exemple : 12 caractères parmi 64 → 12 × 6 = 72 bits.\n\
Chaque bit de plus double le travail de l'attaquant. Allonger le mot de passe (exposant) est plus efficace que varier les symboles.",
            &["combinaisons", "combien de combinaisons possibles", "bits", "log", "entropie", "force en bits", "aléatoire"]),
        sec("L'authentification multifacteur (MFA)",
"Trois familles de facteurs :\n\
• Ce que je sais : mot de passe, code PIN.\n\
• Ce que je possède : téléphone recevant un code, application d'authentification, clé de sécurité physique (FIDO2).\n\
• Ce que je suis : empreinte digitale, visage.\n\
La MFA combine au moins deux familles différentes : un mot de passe volé ne suffit plus.\n\
Les clés FIDO2 / passkeys sont liées au vrai nom de domaine : elles ne répondent pas à un faux site, ce qui bloque l'hameçonnage.",
            &["double authentification", "mfa", "facteur", "possède", "fido", "passkey"]),
    ]},
    Chapitre { titre: "Menaces & attaques", classes: "2nde, 1re, Tle", sections: &[
        sec("Les logiciels malveillants",
"• Virus : s'attache à un fichier et se déclenche quand on l'ouvre.\n\
• Ver : se propage tout seul de machine en machine en exploitant une faille réseau.\n\
• Cheval de Troie : programme d'apparence utile (jeu gratuit, fausse mise à jour) qui ouvre un accès caché.\n\
• Rançongiciel (ransomware) : chiffre les fichiers et réclame une rançon. Réaction : isoler du réseau, prévenir, ne pas payer.\n\
• Logiciel espion / keylogger : enregistre les frappes clavier et les envoie à l'attaquant.\n\
• Botnet : réseau de machines infectées (« zombies ») pilotées à distance, utilisé pour le spam ou le DDoS.",
            &["malveillant", "malware", "virus", "ver", "cheval de troie", "rançongiciel", "ransomware", "keylogger", "espion", "botnet", "frappe"]),
        sec("Les attaques sur les personnes",
"• Hameçonnage (phishing) : faux message imitant un organisme pour voler identifiants ou carte bancaire (voir chapitre 3).\n\
• Ingénierie sociale : manipuler une personne (faux technicien, faux prestataire) pour obtenir une information ou un accès.\n\
• Fraude au président : faux dirigeant qui exige un virement urgent et confidentiel. Parade : double validation et contre-appel.",
            &["ingénierie sociale", "faux technicien", "président", "virement", "manipul", "hameçonnage", "phishing"]),
        sec("Les attaques sur les réseaux et les services",
"• Force brute / dictionnaire : essayer des milliers de mots de passe. Parade : mots de passe longs, blocage après échecs (fail2ban), MFA.\n\
• Déni de service distribué (DDoS) : saturer un service depuis des milliers de machines → atteinte à la Disponibilité.\n\
• Homme du milieu (MITM) : s'intercaler entre deux machines pour lire ou modifier les échanges (Wi-Fi public, faux point d'accès). Parade : HTTPS, VPN.\n\
• Injection SQL : glisser du code SQL dans un champ (' OR '1'='1). Parade : requêtes préparées.\n\
• Défiguration : remplacer la page d'un site, souvent via un CMS non mis à jour.",
            &["force brute", "ddos", "déni de service", "homme du milieu", "mitm", "injection", "défiguration", "saturer", "disponible"]),
        sec("Vulnérabilités, CVE et zero-day",
"• Vulnérabilité : faiblesse d'un logiciel ou d'une configuration qu'un attaquant peut exploiter.\n\
• CVE : identifiant public d'une vulnérabilité connue (ex. CVE-2021-44228 = Log4Shell).\n\
• Zero-day : faille exploitée avant qu'un correctif existe.\n\
• Mouvement latéral : l'attaquant rebondit d'une machine compromise vers les autres. Parade : segmentation (VLAN, pare-feu interne), comptes admin limités.",
            &["zero-day", "cve", "vulnérabilité", "mouvement latéral", "faille"]),
    ]},
    Chapitre { titre: "Hameçonnage (e-mails, URL)", classes: "2nde, 1re, Tle", sections: &[
        sec("Reconnaître un message piégé",
"Indices typiques :\n\
• urgence ou menace (« compte suspendu sous 24 h ») ;\n\
• demande d'identifiant, de mot de passe ou de carte bancaire (un organisme sérieux ne le fait jamais par e-mail) ;\n\
• adresse de l'expéditeur dont le domaine n'est pas celui de l'organisme ;\n\
• lien dont la vraie destination (visible au survol de la souris) n'est pas le site officiel ;\n\
• gain inespéré, petite somme à payer (« colis bloqué, 1,99 € »).\n\
Variantes : smishing = par SMS ; vishing = par appel ; quishing = par QR code ; spear phishing = ciblé sur une personne.",
            &["hameçonnage", "e-mail", "expéditeur", "urgence", "smishing", "vishing", "quishing", "spear", "colis", "message"]),
        sec("Lire une adresse web (URL)",
"Structure : https:// sous-domaine . DOMAINE . extension / chemin\n\
Le domaine réel = les deux dernières parties du nom d'hôte, juste avant le premier « / ».\n\
  https://www.ameli.fr/compte → ameli.fr (officiel)\n\
  https://www.ameli.fr.secure-login.net/compte → secure-login.net (piège : « ameli.fr » n'est qu'un sous-domaine)\n\
  https://ameli.fr@verif-client.com/… → verif-client.com (tout ce qui est avant « @ » est ignoré)\n\
  Cas particulier : impots.gouv.fr compte trois parties.\n\
Pièges fréquents : lettre remplacée (paypa1, arnazon), mot ajouté (ameli-securite.com), autre extension (.com au lieu de .fr).\n\
Le cadenas (HTTPS) signifie « connexion chiffrée », pas « site honnête ».",
            &["adresse", "url", "domaine", "lien", "survol", "cadenas", "officiel"]),
        sec("Que faire ?",
"• Ne pas cliquer, ne pas répondre, ne rien saisir.\n\
• SMS frauduleux : le signaler au 33700.\n\
• Aide aux victimes : cybermalveillance.gouv.fr.\n\
• Si un mot de passe a été saisi sur un faux site : le changer tout de suite (et partout où il était réutilisé), prévenir le support, surveiller le compte.",
            &["33700", "cybermalveillance", "signaler", "saisi son mot de passe", "que faire"]),
    ]},
    Chapitre { titre: "Cadre légal & acteurs", classes: "2nde, 1re, Tle", sections: &[
        sec("Les acteurs à connaître",
"• CNIL : protège les données personnelles, contrôle le RGPD, reçoit les notifications de violation de données.\n\
• ANSSI : autorité nationale de la sécurité des systèmes d'information (guides, appui aux victimes majeures, NIS 2).\n\
• cybermalveillance.gouv.fr : assistance et conseils aux particuliers, entreprises et collectivités victimes.\n\
• Police / gendarmerie : dépôt de plainte.\n\
• 33700 : signalement des SMS et appels frauduleux.\n\
• DPO (délégué à la protection des données) : veille au RGPD dans l'organisme (obligatoire dans le public).",
            &["cnil", "anssi", "rôle de la cnil", "rôle de l'anssi", "cybermalveillance", "police", "gendarmerie", "plainte", "dpo", "délégué", "contacter", "rôle"]),
        sec("Le RGPD et les données personnelles",
"RGPD = Règlement général sur la protection des données (européen, appliqué depuis le 25 mai 2018).\n\
• Donnée personnelle : toute information permettant d'identifier une personne, directement (nom, photo) ou indirectement (numéro d'élève, plaque d'immatriculation, adresse IP d'un particulier).\n\
• Données sensibles : santé, opinions politiques ou religieuses, origine ethnique, orientation sexuelle, biométrie… : traitement en principe interdit sauf exceptions.\n\
• Droits des personnes : accès, rectification, effacement, opposition, limitation, portabilité.\n\
• Violation de données : notifier la CNIL sous 72 heures.\n\
• Sanctions : jusqu'à 20 millions d'euros ou 4 % du chiffre d'affaires annuel mondial.",
            &["rgpd", "donnée personnelle", "données personnelles", "sensibles", "droit d'accès", "72", "amende", "violation"]),
        sec("Le Code pénal et les tests d'intrusion",
"• Article 323-1 : accéder ou se maintenir frauduleusement dans un système informatique est un délit, puni de 3 ans de prison et 100 000 € d'amende (peines aggravées s'il y a suppression ou modification de données, ou si le système est celui de l'État).\n\
• Connaître le mot de passe d'un camarade ne donne aucun droit d'utiliser son compte.\n\
• Un test d'intrusion (pentest) n'est légal qu'avec une autorisation écrite du propriétaire, avec périmètre et dates.",
            &["323", "code pénal", "délit", "frauduleux", "pentest", "intrusion", "compte ent"]),
        sec("NIS 2",
"La directive européenne NIS 2 renforce les obligations de cybersécurité des entités essentielles et importantes (énergie, santé, transport, eau, numérique, administrations…) : mesures de sécurité, déclaration des incidents (à l'ANSSI en France), responsabilité de la direction.",
            &["nis"]),
    ]},
    Chapitre { titre: "Protection des données", classes: "2nde, 1re, Tle", sections: &[
        sec("DICP : les besoins de sécurité",
"• D – Disponibilité : la donnée ou le service est accessible quand on en a besoin (panne, DDoS, sauvegarde absente → atteinte à D).\n\
• I – Intégrité : la donnée n'est pas modifiée sans autorisation (note modifiée, virement altéré → atteinte à I).\n\
• C – Confidentialité : seules les personnes autorisées y accèdent (vol d'un portable non chiffré, mot de passe en clair → atteinte à C).\n\
• P – Preuve / traçabilité : on peut savoir qui a fait quoi (journaux effacés ou absents → atteinte à P).",
            &["dicp", "disponibilité", "intégrité", "confidentialité", "preuve", "traçabilité", "critère"]),
        sec("Les sauvegardes",
"Règle 3-2-1 : 3 copies des données, sur 2 supports différents, dont 1 hors site (ou hors ligne).\n\
La copie hors ligne survit à un rançongiciel qui chiffre tout le réseau.\n\
Une sauvegarde doit être testée : il faut savoir la restaurer.",
            &["sauvegarde", "3-2-1", "restaur"]),
        sec("Le chiffrement de César (chiffrement symétrique simple)",
"On décale chaque lettre d'un nombre fixe de rangs (la clé).\n\
  Décalage 3 : A→D, B→E, … X→A, Y→B, Z→C.\n\
  Chiffrer : avancer de k rangs. Déchiffrer : reculer de k rangs.\n\
  Exemple : RESEAU avec k = 3 → UHVHDX.\n\
Alphabet : A B C D E F G H I J K L M N O P Q R S T U V W X Y Z\n\
C'est un chiffrement symétrique très faible : 25 essais suffisent pour le casser.",
            &["césar", "cesar", "décalage", "chiffrez", "déchiffrez"]),
        sec("Chiffrement symétrique et asymétrique",
"• Symétrique : la même clé chiffre et déchiffre (ex. AES). Rapide, mais il faut partager la clé secrètement.\n\
• Asymétrique : chaque personne a une paire de clés, publique (diffusée) et privée (gardée secrète) (ex. RSA).\n\
  – Pour envoyer un message confidentiel à Bob : on chiffre avec la clé PUBLIQUE de Bob ; Bob déchiffre avec sa clé PRIVÉE.\n\
  – Pour signer : Alice utilise sa clé PRIVÉE ; tout le monde vérifie avec la clé PUBLIQUE d'Alice.\n\
• Certificat HTTPS : prouve l'identité du serveur et transmet sa clé publique.\n\
• Chiffrement de disque (BitLocker, LUKS) : protège les données d'un portable volé ou perdu.",
            &["symétrique", "asymétrique", "clé publique", "clé privée", "signer", "signature", "certificat", "bitlocker", "chiffrer un fichier", "chiffrement"]),
        sec("Le hachage",
"Une fonction de hachage (SHA-256…) calcule une empreinte de taille fixe :\n\
• même fichier → même empreinte ; un seul bit modifié → empreinte totalement différente ;\n\
• impossible de retrouver le fichier à partir de l'empreinte.\n\
Usages : vérifier l'intégrité d'un fichier téléchargé, stocker les mots de passe (hachés et « salés »).",
            &["hachage", "sha", "empreinte", "haché"]),
    ]},
    Chapitre { titre: "Services réseau sécurisés", classes: "2nde, 1re, Tle", sections: &[
        sec("Ports et services à connaître",
"Le port identifie le service sur la machine (l'adresse IP identifie la machine).\n\
  FTP 21/TCP • SSH 22/TCP • Telnet 23/TCP • SMTP 25/TCP • DNS 53/UDP • DHCP 67/UDP\n\
  HTTP 80/TCP • POP3 110/TCP • NTP 123/UDP • IMAP 143/TCP • SNMP 161/UDP\n\
  HTTPS 443/TCP • SMB 445/TCP • IMAPS 993/TCP • POP3S 995/TCP • RDP 3389/TCP",
            &["port", "service", "scan"]),
        sec("Protocoles en clair et protocoles chiffrés",
"Un protocole « en clair » laisse lire les données (et les mots de passe) avec une capture réseau (Wireshark).\n\
  HTTP (80) → HTTPS (443)\n\
  Telnet (23) → SSH (22)\n\
  FTP (21) → SFTP (via SSH, 22)\n\
  POP3 (110) → POP3S (995) ; IMAP (143) → IMAPS (993)",
            &["sécurisé", "en clair", "remplacer", "telnet", "chiffré"]),
        sec("Wi-Fi, VLAN et VPN",
"• Wi-Fi : WPA3 (ou WPA2-AES). WEP et WPA-TKIP sont cassables ; masquer le SSID ne protège pas. Wi-Fi public : risque d'homme du milieu.\n\
• VLAN : sépare logiquement des groupes (élèves, administration, caméras) ; ils ne communiquent que via un routeur/pare-feu où l'on filtre.\n\
• VPN : tunnel chiffré à travers Internet (télétravail, liaison entre sites).",
            &["wi-fi", "wifi", "wpa", "vlan", "vpn"]),
        sec("Durcir un équipement Cisco",
"  Switch(config)# interface range f0/10 - 24\n\
  Switch(config-if-range)# shutdown                       (ports inutilisés éteints)\n\
  Switch(config-if)# switchport port-security               (limite les adresses MAC)\n\
  R1(config)# service password-encryption                   (masque les mots de passe)\n\
  R1(config)# enable secret MotDePasseFort                  (mot de passe privilégié haché)\n\
  R1(config)# ip domain-name ciel.local\n\
  R1(config)# crypto key generate rsa                       (clés pour SSH)\n\
  R1(config)# line vty 0 15\n\
  R1(config-line)# transport input ssh                      (SSH uniquement, pas Telnet)\n\
  R1(config-line)# login local",
            &["port-security", "shutdown", "vty", "transport input", "password-encryption", "ports inutilisés"]),
    ]},
    Chapitre { titre: "Pare-feu & filtrage", classes: "1re, Tle", sections: &[
        sec("Rôle du pare-feu et DMZ",
"Le pare-feu autorise ou bloque chaque flux selon : source, destination, protocole (TCP/UDP), port.\n\
Architecture type : LAN (réseau interne) – PARE-FEU – Internet, avec une DMZ (zone démilitarisée) pour les serveurs accessibles depuis Internet (web, mail).\n\
Si un serveur de la DMZ est piraté, le pare-feu empêche l'attaquant d'atteindre le LAN.\n\
Pare-feu « à états » : il suit les connexions et laisse passer automatiquement les réponses aux flux autorisés.",
            &["rôle d'un pare-feu", "dmz", "à états", "stateful"]),
        sec("Lire une table de règles",
"1. On lit les règles de HAUT en BAS.\n\
2. On s'arrête à la PREMIÈRE règle qui correspond en même temps à la source, à la destination ET au service.\n\
3. Si aucune règle précise ne correspond, la dernière règle (politique par défaut « tout refuser ») s'applique.\n\
Piège : une règle générale (« LAN → DMZ SSH refuser ») placée AVANT une règle précise (« PC admin → DMZ SSH autoriser ») la masque.\n\
Politique recommandée : tout refuser sauf ce qui est explicitement autorisé (liste blanche).",
            &["règle", "flux", "autorisé", "première", "ordre", "politique par défaut"]),
        sec("Ajouter une règle « au plus juste »",
"On n'ouvre que le nécessaire : la bonne source, la bonne destination, le bon protocole et le bon port.\n\
  Exemple : publier le site sécurisé → Internet → WEB 172.16.0.10 : TCP 443 → Autoriser.\n\
À éviter : « Tout » comme service, une source trop large, une règle dans le mauvais sens.",
            &["ajouter", "besoin :", "au plus juste", "quelle règle faut-il ajouter"]),
        sec("ACL étendues Cisco (Terminale)",
"Syntaxe : access-list N permit|deny protocole SOURCE DESTINATION eq port   (N de 100 à 199)\n\
  Une machine : host 172.16.0.10 • n'importe qui : any • un réseau : 192.168.10.0 0.0.0.255\n\
  R1(config)# access-list 110 permit tcp any host 172.16.0.10 eq 443\n\
  R1(config)# access-list 110 deny tcp 192.168.10.0 0.0.0.255 host 172.16.0.10 eq 23\n\
Masque générique (wildcard) = 255.255.255.255 − masque : /24 → 0.0.0.255 ; /25 → 0.0.0.127 ; /26 → 0.0.0.63 ; /27 → 0.0.0.31 ; /28 → 0.0.0.15 ; /29 → 0.0.0.7 ; /30 → 0.0.0.3.\n\
Appliquer : R1(config)# interface g0/1  puis  R1(config-if)# ip access-group 110 in\n\
Toute ACL se termine par un « deny any » implicite. Placer une ACL étendue près de la source.",
            &["acl", "access-list", "wildcard", "générique", "access-group", "deny any"]),
    ]},
    Chapitre { titre: "Gestion d'incidents & journaux", classes: "Tle", sections: &[
        sec("Les étapes de traitement d'un incident",
"1. Détecter et qualifier (ouvrir un ticket, classer sa criticité).\n\
2. Contenir : isoler la machine du réseau (câble, Wi-Fi) sans l'éteindre brutalement (traces en mémoire).\n\
3. Éradiquer : supprimer la cause (compte, logiciel malveillant, faille).\n\
4. Restaurer : remettre en service (sauvegardes saines, mises à jour).\n\
5. Tirer les leçons : rapport d'incident (chronologie, impact, cause, actions, recommandations).\n\
Escalader = transmettre au niveau de support supérieur quand on ne peut pas résoudre, avec toutes les informations.",
            &["incident", "isoler", "escalad", "rapport", "ordre", "infecté", "éteindre"]),
        sec("Classer un ticket par criticité",
"  P1 – Critique : arrêt général ou attaque en cours (rançongiciel, site de vente coupé, comptes admin inconnus).\n\
  P2 – Haute : un service entier bloqué, logiciel malveillant détecté.\n\
  P3 – Moyenne : gêne limitée, signalement suspect sans dommage.\n\
  P4 – Basse : demande de confort sans risque.\n\
On croise l'impact (combien de personnes, quelles données) et l'urgence.",
            &["ticket", "criticité", "p1", "priorité"]),
        sec("Lire un journal (log)",
"• /var/log/auth.log (Linux) : « Failed password for root from 203.0.113.7 » répété = force brute SSH. « Accepted » = connexion réussie.\n\
• access.log (serveur web) : ' OR '1'='1 ou UNION SELECT = injection SQL ; ../../etc/passwd = traversée de répertoires.\n\
• Journal du pare-feu : une même source qui essaie les ports 21, 22, 23, 25, 80… = scan de ports (reconnaissance).\n\
Méthode : repérer l'IP source qui se répète, compter les échecs, regarder les horaires rapprochés.",
            &["journal", "log", "auth.log", "failed", "tentatives", "adresse ip mène", "activité malveillante"]),
        sec("Remédier et surveiller",
"• fail2ban : bloque automatiquement une IP après plusieurs échecs.\n\
• SSH : PermitRootLogin no, authentification par clés uniquement.\n\
• Ne jamais supprimer les journaux : ce sont des preuves.\n\
• SIEM : centralise et corrèle les journaux ; SOC : équipe qui surveille la sécurité en continu.",
            &["fail2ban", "remédiation", "siem", "soc", "mesure"]),
    ]},
];

/// Section d'aide la plus pertinente pour un texte de question, dans le chapitre `chap`.
/// L'énoncé compte dix fois plus que la réponse et l'explication.
pub fn section_pour(chap: usize, enonce: &str, reste: &str) -> usize {
    let e = enonce.to_lowercase();
    let t = reste.to_lowercase();
    let mut best = (0usize, 0usize);
    for (i, s) in CHAPITRES[chap].sections.iter().enumerate() {
        let score: usize = s
            .mots
            .iter()
            .map(|m| {
                let m = m.to_lowercase();
                m.len() * (if e.contains(&m) { 10 } else { 0 } + if t.contains(&m) { 1 } else { 0 })
            })
            .sum();
        if score > best.1 {
            best = (i, score);
        }
    }
    best.0
}

pub fn reference(chap: usize, sec: usize) -> String {
    format!("Aide {}.{} – {}", chap + 1, sec + 1, CHAPITRES[chap].sections[sec].titre)
}

/// Mémento affiché en fin de cours.
pub const MEMENTO: &str = "\
DICP : Disponibilité • Intégrité • Confidentialité • Preuve
Sauvegarde 3-2-1 : 3 copies • 2 supports • 1 hors site
MFA : ce que je sais + ce que je possède + ce que je suis
Ports : 21 FTP • 22 SSH • 23 Telnet • 25 SMTP • 53 DNS • 80 HTTP • 443 HTTPS • 3389 RDP
Clés : confidentialité → clé publique du destinataire • signature → clé privée de l'expéditeur
Pare-feu : première règle qui correspond • par défaut tout refuser
Incident : détecter → contenir → éradiquer → restaurer → leçons
Contacts : CNIL • ANSSI • cybermalveillance.gouv.fr • police/gendarmerie • 33700";
