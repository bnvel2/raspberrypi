//! Générateur de questions de Cyber Quest : 8 compétences × 5 niveaux,
//! adaptées à la classe (0 = Seconde, 1 = Première, 2 = Terminale).

pub const NB_DOMAINES: usize = 8;
pub const NB_NIVEAUX: usize = 5;
pub const PIX_PAR_NIVEAU: u32 = 8;

pub const DOMAINES: [&str; NB_DOMAINES] = [
    "Hygiène numérique & mots de passe",
    "Menaces & attaques",
    "Hameçonnage (e-mails, URL)",
    "Cadre légal & acteurs",
    "Protection des données",
    "Services réseau sécurisés",
    "Pare-feu & filtrage",
    "Gestion d'incidents & journaux",
];
pub const DOMAINES_COURT: [&str; NB_DOMAINES] = [
    "Hygiène", "Menaces", "Hameçonnage", "Légal", "Données", "Réseau", "Pare-feu", "Incidents",
];
pub const COULEURS: [[u8; 3]; NB_DOMAINES] = [
    [46, 160, 67],
    [220, 70, 60],
    [240, 150, 30],
    [120, 90, 200],
    [30, 140, 220],
    [20, 170, 170],
    [200, 60, 150],
    [110, 110, 120],
];
pub const NIVEAUX: [&str; NB_NIVEAUX] = ["Découverte", "Débutant", "Intermédiaire", "Confirmé", "Expert"];
pub const CLASSES: [&str; 3] = ["Seconde", "Première", "Terminale"];
pub const CLASSES_COURT: [&str; 3] = ["2nde", "1re", "Tle"];

/// Compétences travaillées selon la classe.
pub fn domaines_de(classe: u8) -> Vec<usize> {
    match classe {
        0 => vec![0, 1, 2, 3, 4, 5],
        1 => vec![0, 1, 2, 3, 4, 5, 6],
        _ => vec![0, 1, 2, 3, 4, 5, 6, 7],
    }
}

pub fn pix_max(classe: u8) -> u32 {
    domaines_de(classe).len() as u32 * NB_NIVEAUX as u32 * PIX_PAR_NIVEAU
}

// ---------------------------------------------------------------------------
// Hasard
// ---------------------------------------------------------------------------
pub struct Rng(u64);

impl Rng {
    pub fn new() -> Self {
        let t = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0x1234_5678);
        Rng(t ^ 0x9E37_79B9_7F4A_7C15 | 1)
    }
    #[allow(dead_code)]
    pub fn graine(s: u64) -> Self {
        Rng(s | 1)
    }
    pub fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    /// Entier dans [a, b[.
    pub fn range(&mut self, a: usize, b: usize) -> usize {
        if b <= a {
            return a;
        }
        a + (self.next() % (b - a) as u64) as usize
    }
    pub fn chance(&mut self, p: f64) -> bool {
        (self.next() % 10_000) as f64 / 10_000.0 < p
    }
    pub fn pick<'a, T>(&mut self, v: &'a [T]) -> &'a T {
        &v[self.range(0, v.len())]
    }
    pub fn shuffle<T>(&mut self, v: &mut [T]) {
        for i in (1..v.len()).rev() {
            let j = self.range(0, i + 1);
            v.swap(i, j);
        }
    }
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------
#[derive(Clone, Debug)]
pub enum Rep {
    Qcm { choix: Vec<String>, bonne: usize },
    Saisie { attendues: Vec<String>, indice: String },
}

#[derive(Clone, Debug)]
pub struct RegleAff {
    pub num: usize,
    pub src: String,
    pub dst: String,
    pub service: String,
    pub autorise: bool,
}

#[derive(Clone, Debug)]
pub enum Schema {
    Aucun,
    Texte { titre: String, lignes: Vec<String> },
    Mail { de: String, objet: String, corps: Vec<String>, lien: String, survol: String },
    PareFeu { regles: Vec<RegleAff>, flux: String },
}

#[derive(Clone, Debug)]
pub struct Question {
    pub domaine: usize,
    pub niveau: usize, // 1..=5
    pub enonce: String,
    pub schema: Schema,
    pub rep: Rep,
    pub explication: String,
}

impl Question {
    #[allow(dead_code)]
    pub fn est_qcm(&self) -> bool {
        matches!(self.rep, Rep::Qcm { .. })
    }
    pub fn bonne_reponse(&self) -> String {
        match &self.rep {
            Rep::Qcm { choix, bonne } => choix[*bonne].clone(),
            Rep::Saisie { attendues, .. } => attendues[0].clone(),
        }
    }
}

pub fn normaliser(s: &str) -> String {
    let s = s.trim().to_lowercase();
    let s: String = s
        .chars()
        .map(|c| match c {
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'à' | 'â' => 'a',
            'î' | 'ï' => 'i',
            'ô' => 'o',
            'ù' | 'û' => 'u',
            'ç' => 'c',
            '’' => '\'',
            _ => c,
        })
        .collect();
    let s = s.trim_end_matches('.').trim_end_matches('/').to_string();
    let s = s
        .strip_prefix("https://")
        .or_else(|| s.strip_prefix("http://"))
        .unwrap_or(&s)
        .to_string();
    let s = s.strip_prefix("www.").unwrap_or(&s).to_string();
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn verifier_saisie(q: &Question, saisie: &str) -> bool {
    if let Rep::Saisie { attendues, .. } = &q.rep {
        let n = normaliser(saisie);
        if n.is_empty() {
            return false;
        }
        attendues.iter().any(|a| normaliser(a) == n)
    } else {
        false
    }
}

fn qcm(rng: &mut Rng, bonne: &str, fausses: &[String]) -> Rep {
    let mut f: Vec<String> = Vec::new();
    let mut pool: Vec<String> = fausses.iter().filter(|x| x.as_str() != bonne).cloned().collect();
    rng.shuffle(&mut pool);
    for x in pool {
        if !f.contains(&x) && f.len() < 3 {
            f.push(x);
        }
    }
    let mut choix = vec![bonne.to_string()];
    choix.extend(f);
    rng.shuffle(&mut choix);
    let bonne = choix.iter().position(|c| c == bonne).unwrap();
    Rep::Qcm { choix, bonne }
}

fn s(v: &[&str]) -> Vec<String> {
    v.iter().map(|x| x.to_string()).collect()
}

fn q(domaine: usize, niveau: usize, enonce: String, schema: Schema, rep: Rep, explication: String) -> Question {
    Question { domaine, niveau, enonce, schema, rep, explication }
}

fn saisie(att: &[&str], indice: &str) -> Rep {
    Rep::Saisie { attendues: s(att), indice: indice.to_string() }
}

// ---------------------------------------------------------------------------
// Banque de QCM fixes : (niveau, classe minimale, question, bonne, fausses, explication)
// ---------------------------------------------------------------------------
pub struct Item {
    pub n: u8,
    pub c: u8,
    pub q: &'static str,
    pub ok: &'static str,
    pub ko: [&'static str; 3],
    pub e: &'static str,
}

const fn it(n: u8, c: u8, q: &'static str, ok: &'static str, ko: [&'static str; 3], e: &'static str) -> Item {
    Item { n, c, q, ok, ko, e }
}

pub const BANQUE: [&[Item]; NB_DOMAINES] = [
    // 0 — Hygiène numérique
    &[
        it(1, 0, "Que veut dire « double authentification » (MFA) ?",
           "Prouver son identité avec deux facteurs différents (mot de passe + code reçu sur le téléphone)",
           ["Utiliser deux mots de passe identiques", "Se connecter depuis deux appareils en même temps", "Changer son mot de passe deux fois par an"],
           "La MFA combine deux facteurs de nature différente : ce que je sais (mot de passe), ce que je possède (téléphone, clé), ce que je suis (empreinte). Un mot de passe volé ne suffit plus."),
        it(1, 0, "Pourquoi faut-il installer rapidement les mises à jour ?",
           "Elles corrigent des failles de sécurité connues des attaquants",
           ["Elles changent seulement l'apparence du système", "Elles suppriment tous les virus déjà présents", "Elles sont obligatoires pour garder la garantie"],
           "Dès qu'une faille est publiée, les attaquants l'exploitent. Les mises à jour (correctifs) bouchent ces failles : c'est une règle de base de l'hygiène informatique."),
        it(1, 0, "Vous quittez un poste du lycée pour quelques minutes. Que faire ?",
           "Verrouiller la session (touches Windows + L)",
           ["Éteindre seulement l'écran", "Laisser la session ouverte, on revient vite", "Fermer uniquement le navigateur"],
           "Une session ouverte permet à n'importe qui d'agir en votre nom (messages, fichiers, ENT). Windows + L verrouille instantanément."),
        it(2, 0, "Pourquoi ne pas utiliser le même mot de passe sur tous ses comptes ?",
           "Si un site se fait pirater, tous les autres comptes deviennent accessibles",
           ["Les sites refusent les mots de passe déjà utilisés ailleurs", "Cela ralentit la connexion", "Ce n'est pas un problème si le mot de passe est long"],
           "Les attaquants testent automatiquement les identifiants volés sur d'autres sites (« credential stuffing »). Un mot de passe différent par compte limite les dégâts."),
        it(2, 0, "Où conserver ses nombreux mots de passe de façon sûre ?",
           "Dans un gestionnaire de mots de passe (KeePass, Bitwarden…)",
           ["Sur un post-it sous le clavier", "Dans un fichier « motsdepasse.txt » sur le bureau", "Dans un brouillon de messagerie"],
           "Un gestionnaire chiffre tous les mots de passe derrière un seul mot de passe maître robuste, et peut en générer de nouveaux aléatoires."),
        it(2, 0, "Vous trouvez une clé USB sur le parking du lycée. Que faites-vous ?",
           "Je ne la branche pas et je la remets au responsable informatique",
           ["Je la branche pour retrouver son propriétaire", "Je la formate puis je la garde", "Je l'ouvre sur mon ordinateur personnel"],
           "Une clé « perdue » peut être un piège : elle peut contenir un programme malveillant qui s'exécute dès qu'on la branche."),
        it(3, 0, "Quel facteur d'authentification correspond à « ce que je possède » ?",
           "Un téléphone qui reçoit un code, ou une clé de sécurité physique",
           ["Un mot de passe", "Une empreinte digitale", "Un code PIN"],
           "Ce que je sais : mot de passe, PIN. Ce que je possède : téléphone, carte, clé FIDO. Ce que je suis : biométrie (empreinte, visage)."),
        it(3, 1, "Qu'est-ce que le principe du moindre privilège ?",
           "Chaque utilisateur n'a que les droits nécessaires à son travail",
           ["Tout le monde est administrateur pour gagner du temps", "Seul l'administrateur peut se connecter", "Les droits sont donnés selon l'ancienneté"],
           "Moins un compte a de droits, moins un attaquant (ou une erreur) peut faire de dégâts s'il est compromis."),
        it(3, 1, "Pourquoi utiliser un compte standard plutôt qu'un compte administrateur au quotidien ?",
           "Un programme malveillant lancé par erreur aura beaucoup moins de droits",
           ["Le compte standard est plus rapide", "Un administrateur ne peut pas aller sur Internet", "Le compte standard chiffre tous les fichiers"],
           "Le compte administrateur sert uniquement aux tâches d'administration. Au quotidien, un compte standard limite l'impact d'un logiciel malveillant."),
        it(4, 0, "Une caméra IP vient d'être installée avec l'identifiant admin / admin. Que faire ?",
           "Changer immédiatement ce mot de passe par défaut",
           ["Le garder : l'appareil est neuf", "Rien : les attaquants ne le connaissent pas", "Attendre que le fabricant le change"],
           "Les mots de passe par défaut sont publiés dans les notices : des robots scannent Internet pour s'y connecter (ex. le botnet Mirai)."),
        it(4, 1, "Quel organisme publie le « Guide d'hygiène informatique » et ses 42 mesures ?",
           "L'ANSSI",
           ["La CNIL", "L'Arcom", "L'Afnic"],
           "L'ANSSI (Agence nationale de la sécurité des systèmes d'information) publie ce guide de référence de 42 mesures pour les organisations."),
        it(5, 1, "Pourquoi une phrase de passe de 5 mots tirés au hasard est-elle robuste ?",
           "Sa longueur donne un nombre énorme de combinaisons possibles",
           ["Les attaquants n'ont pas de dictionnaire français", "Les espaces sont interdits aux attaquants", "Les mots sont automatiquement chiffrés"],
           "Avec une liste de 7 776 mots, 5 mots donnent 7 776⁵ ≈ 2,8 × 10¹⁹ combinaisons, plus que 8 caractères complexes (94⁸ ≈ 6 × 10¹⁵), tout en restant facile à retenir."),
        it(5, 2, "Une clé de sécurité FIDO2 / passkey protège mieux contre l'hameçonnage car :",
           "Elle vérifie elle-même l'adresse du site et ne répond pas à un faux site",
           ["Elle change de mot de passe toutes les minutes", "Elle bloque tous les e-mails suspects", "Elle chiffre le disque dur"],
           "La clé cryptographique est liée au vrai nom de domaine : sur un site imité, l'authentification échoue, même si l'utilisateur se fait piéger."),
    ],
    // 1 — Menaces
    &[
        it(1, 0, "Qu'est-ce qu'un logiciel malveillant (malware) ?",
           "Un programme conçu pour nuire, voler des données ou prendre le contrôle d'un système",
           ["Un logiciel qui fonctionne mal à cause d'un bug", "Un antivirus gratuit", "Un logiciel trop ancien"],
           "Virus, vers, chevaux de Troie, rançongiciels, logiciels espions… sont tous des logiciels malveillants."),
        it(2, 0, "Un rançongiciel vient de chiffrer votre ordinateur. Quelle est la bonne réaction ?",
           "Débrancher le réseau, prévenir le responsable informatique, ne pas payer",
           ["Payer vite la rançon pour récupérer ses fichiers", "Redémarrer plusieurs fois l'ordinateur", "Supprimer les fichiers chiffrés"],
           "On isole la machine pour éviter la propagation, on alerte, on garde les traces. Payer ne garantit rien et finance les criminels."),
        it(2, 0, "Que veut dire « ingénierie sociale » ?",
           "Manipuler une personne pour qu'elle donne des informations ou fasse une action",
           ["Concevoir des réseaux sociaux", "Programmer en équipe", "Installer un réseau dans une entreprise"],
           "L'attaquant exploite la confiance, l'urgence ou la peur (faux technicien, faux directeur…) plutôt qu'une faille technique."),
        it(3, 1, "Qu'est-ce qu'un botnet ?",
           "Un réseau de machines infectées contrôlées à distance par un attaquant",
           ["Un robot de discussion d'un site web", "Un réseau Wi-Fi public", "Un logiciel de sauvegarde automatique"],
           "Les machines « zombies » (PC, caméras, box) servent à envoyer du spam ou à lancer des attaques DDoS."),
        it(3, 0, "Quelle est la différence entre un virus et un ver ?",
           "Le ver se propage seul par le réseau, le virus a besoin d'un fichier hôte ou d'une action",
           ["Il n'y en a aucune", "Le ver est sans danger", "Le virus n'existe que sur téléphone"],
           "Un virus s'attache à un fichier et se déclenche quand on l'ouvre ; un ver exploite une faille pour se copier tout seul de machine en machine."),
        it(4, 1, "Qu'est-ce qu'une vulnérabilité « zero-day » ?",
           "Une faille exploitée avant qu'un correctif soit disponible",
           ["Une faille corrigée le jour même", "Un virus qui s'efface au bout d'un jour", "Une attaque qui dure moins de 24 h"],
           "« Zéro jour » : l'éditeur a eu zéro jour pour corriger. Seules des mesures de défense en profondeur (pare-feu, segmentation, surveillance) limitent le risque."),
        it(4, 2, "Que désigne un identifiant comme CVE-2021-44228 ?",
           "Une vulnérabilité publique répertoriée (ici Log4Shell)",
           ["Un numéro de licence Windows", "Une adresse IP piratée", "Un numéro de plainte à la gendarmerie"],
           "Les CVE (Common Vulnerabilities and Exposures) sont un catalogue mondial des failles connues, utilisé pour savoir quoi corriger."),
        it(5, 2, "Lors d'une intrusion, que signifie « mouvement latéral » ?",
           "L'attaquant rebondit d'une machine compromise vers d'autres machines du réseau",
           ["L'attaquant change d'adresse IP", "Le virus passe d'un disque à un autre", "Le pirate quitte le réseau sans laisser de trace"],
           "C'est pour freiner le mouvement latéral qu'on segmente le réseau (VLAN, pare-feu interne) et qu'on limite les comptes administrateurs."),
        it(5, 1, "Quel est l'objectif principal d'une attaque DDoS ?",
           "Rendre un service indisponible en le saturant",
           ["Voler les mots de passe", "Chiffrer les fichiers", "Modifier discrètement des données"],
           "Le DDoS vise la Disponibilité (le D de DICP) : des milliers de machines envoient des requêtes en même temps."),
    ],
    // 2 — Hameçonnage
    &[
        it(1, 0, "SMS : « Votre colis est bloqué, payez 1,99 € ici : bit.ly/xY7 ». Que faire ?",
           "Ne pas cliquer, supprimer le SMS et le signaler au 33700",
           ["Cliquer pour vérifier", "Payer : la somme est faible", "Répondre STOP au message"],
           "C'est un « smishing » classique : la petite somme sert à récupérer votre carte bancaire. Le 33700 est le numéro officiel de signalement des SMS frauduleux."),
        it(1, 0, "Le « smishing » est un hameçonnage par :",
           "SMS", ["Appel téléphonique", "QR code", "Clé USB"],
           "Smishing = SMS + phishing. Vishing = par la voix (appel). Quishing = par QR code."),
        it(2, 0, "Le « vishing » est un hameçonnage par :",
           "Appel téléphonique (la voix)", ["SMS", "QR code", "Réseau social"],
           "Un faux conseiller bancaire ou un faux technicien appelle pour obtenir un code ou un mot de passe."),
        it(2, 0, "Le « quishing » utilise :",
           "Un QR code piégé", ["Une pièce jointe Word", "Un appel téléphonique", "Une clé USB"],
           "Un QR code collé sur un parcmètre ou dans un e-mail peut mener à un faux site : on ne voit pas l'adresse avant de scanner."),
        it(2, 0, "Le cadenas dans la barre d'adresse du navigateur garantit :",
           "Que la connexion est chiffrée (HTTPS), pas que le site est honnête",
           ["Que le site est officiel et sans danger", "Que le site a été vérifié par la police", "Que le site ne collecte aucune donnée"],
           "Les sites d'hameçonnage ont souvent un certificat HTTPS valide. Il faut vérifier le nom de domaine, pas seulement le cadenas."),
        it(3, 0, "Avant de cliquer sur un lien dans un e-mail, on peut :",
           "Survoler le lien avec la souris pour lire l'adresse réelle",
           ["Cliquer avec le bouton droit pour l'ouvrir en toute sécurité", "Transférer l'e-mail à ses amis pour avis", "Répondre à l'expéditeur pour lui demander"],
           "Le texte affiché d'un lien peut être différent de sa destination réelle. Le survol affiche la vraie adresse en bas du navigateur ou de la messagerie."),
        it(3, 0, "Quel site public aide les victimes d'hameçonnage et de cybermalveillance ?",
           "cybermalveillance.gouv.fr",
           ["legifrance.gouv.fr", "impots.gouv.fr", "education.gouv.fr"],
           "Cybermalveillance.gouv.fr propose diagnostic, conseils et mise en relation avec des professionnels."),
        it(4, 1, "Le « spear phishing » est :",
           "Un hameçonnage ciblé, préparé pour une personne précise",
           ["Un hameçonnage envoyé à des millions de personnes", "Un hameçonnage par téléphone", "Un logiciel anti-hameçonnage"],
           "L'attaquant utilise des informations réelles (nom, poste, collègues trouvés sur les réseaux sociaux) pour rendre le message crédible."),
        it(4, 0, "Quel indice est le plus typique d'un e-mail d'hameçonnage ?",
           "Une urgence ou une menace (« votre compte sera supprimé sous 24 h »)",
           ["Une signature avec un numéro de téléphone", "Un message reçu le matin", "Un objet écrit en français"],
           "Urgence, peur, gain inespéré, demande d'identifiants ou de paiement : ce sont les leviers habituels de l'hameçonnage."),
        it(5, 2, "Un collaborateur a saisi son mot de passe sur un faux site. Première action ?",
           "Changer immédiatement ce mot de passe (et partout où il était réutilisé) puis prévenir le support",
           ["Attendre de voir s'il se passe quelque chose", "Supprimer l'e-mail et ne rien dire", "Vider le cache du navigateur"],
           "Le mot de passe est compromis : il faut le changer vite, signaler l'incident et vérifier l'activité du compte (connexions, règles de transfert)."),
    ],
    // 3 — Cadre légal
    &[
        it(1, 0, "Que signifie RGPD ?",
           "Règlement général sur la protection des données",
           ["Réseau général de protection des données", "Registre général des personnes et des données", "Règlement de gestion des postes de défense"],
           "Le RGPD est un règlement européen applicable depuis le 25 mai 2018."),
        it(1, 0, "Quel est le rôle de la CNIL ?",
           "Protéger les données personnelles et contrôler le respect du RGPD en France",
           ["Fabriquer des antivirus", "Gérer les noms de domaine en .fr", "Juger les pirates informatiques"],
           "La CNIL (Commission nationale de l'informatique et des libertés) conseille, contrôle et peut sanctionner."),
        it(2, 0, "Quel est le rôle de l'ANSSI ?",
           "C'est l'autorité nationale chargée de la sécurité des systèmes d'information",
           ["Elle délivre les diplômes d'informatique", "C'est une association de hackers", "C'est un service de police judiciaire"],
           "L'ANSSI défend les systèmes de l'État et des opérateurs essentiels, publie des guides (hygiène informatique) et certifie des produits."),
        it(2, 0, "Après une escroquerie en ligne, où porter plainte ?",
           "À la police ou à la gendarmerie",
           ["À la CNIL", "Au fabricant de l'ordinateur", "Nulle part, ce n'est pas un délit"],
           "La plainte se fait auprès de la police ou de la gendarmerie. Cybermalveillance.gouv.fr aide à préparer les démarches."),
        it(3, 0, "Se connecter au compte ENT d'un camarade sans son accord, même « pour rire », c'est :",
           "Un délit : l'accès frauduleux à un système informatique (Code pénal)",
           ["Autorisé si on ne modifie rien", "Interdit seulement aux adultes", "Une simple bêtise sans conséquence"],
           "L'article 323-1 du Code pénal punit le fait d'accéder ou de se maintenir frauduleusement dans un système. Connaître le mot de passe ne donne aucun droit."),
        it(3, 1, "Selon le RGPD, quelles données sont dites « sensibles » ?",
           "Santé, opinions politiques ou religieuses, origine ethnique, orientation sexuelle…",
           ["Le nom et le prénom", "L'adresse e-mail professionnelle", "La date d'achat d'un ordinateur"],
           "Ces catégories particulières sont en principe interdites de traitement, sauf exceptions encadrées (consentement explicite, santé publique…)."),
        it(3, 1, "En cas de violation de données personnelles, l'organisme doit prévenir la CNIL au plus tard :",
           "72 heures après en avoir pris connaissance",
           ["24 heures après", "1 mois après", "1 an après"],
           "Article 33 du RGPD : notification à l'autorité de contrôle dans les 72 h, et information des personnes si le risque est élevé."),
        it(4, 1, "Le droit d'accès du RGPD permet à une personne :",
           "De savoir quelles données un organisme détient sur elle et d'en obtenir une copie",
           ["D'accéder aux données des autres clients", "D'entrer dans la salle des serveurs", "De lire le code source du logiciel"],
           "Autres droits : rectification, effacement, opposition, limitation, portabilité."),
        it(4, 2, "Peine maximale pour accès frauduleux à un système (article 323-1, cas simple) :",
           "3 ans de prison et 100 000 € d'amende",
           ["6 mois de prison et 1 500 € d'amende", "1 an de prison et 15 000 € d'amende", "10 ans de prison et 1 000 000 € d'amende"],
           "Les peines sont aggravées si des données sont supprimées ou modifiées, ou si le système appartient à l'État."),
        it(4, 2, "L'amende maximale prévue par le RGPD peut atteindre :",
           "20 millions d'euros ou 4 % du chiffre d'affaires annuel mondial",
           ["1 500 €", "100 000 € dans tous les cas", "1 % du bénéfice en France"],
           "Le montant le plus élevé des deux est retenu. La CNIL a déjà prononcé des amendes de plusieurs dizaines de millions d'euros."),
        it(5, 1, "Le délégué à la protection des données (DPO) :",
           "Veille au respect du RGPD dans l'organisme et conseille le responsable de traitement",
           ["Répare les ordinateurs", "Gère les sauvegardes", "Est un agent de la CNIL installé dans l'entreprise"],
           "Il est obligatoire dans les organismes publics (lycées, collectivités) et dans certaines entreprises."),
        it(5, 2, "La directive européenne NIS 2 concerne :",
           "Le renforcement de la cybersécurité des entités essentielles et importantes (énergie, santé, transport…)",
           ["La protection des droits d'auteur", "Le commerce en ligne entre particuliers", "La vitesse minimale des connexions Internet"],
           "NIS 2 élargit le nombre d'organisations soumises à des obligations de sécurité et de déclaration d'incidents (auprès de l'ANSSI en France)."),
        it(5, 2, "Un test d'intrusion (pentest) est légal à condition :",
           "D'avoir l'autorisation écrite du propriétaire, avec un périmètre et des dates précis",
           ["De ne rien casser", "De prévenir la victime après coup", "D'utiliser des outils gratuits"],
           "Sans autorisation écrite, un test d'intrusion est un accès frauduleux, même avec de bonnes intentions."),
    ],
    // 4 — Protection des données
    &[
        it(1, 0, "Que dit la règle de sauvegarde 3-2-1 ?",
           "3 copies des données, sur 2 supports différents, dont 1 hors site",
           ["3 sauvegardes par jour, 2 par semaine, 1 par mois", "3 mots de passe, 2 antivirus, 1 pare-feu", "3 disques, 2 serveurs, 1 seul réseau"],
           "Une copie hors site (ou hors ligne) survit à un incendie, un vol ou un rançongiciel qui chiffre tout le réseau."),
        it(1, 0, "Chiffrer un fichier sert à :",
           "Le rendre illisible pour toute personne qui n'a pas la clé",
           ["Le compresser pour gagner de la place", "Le rendre impossible à supprimer", "Compter le nombre de caractères"],
           "Le chiffrement protège la Confidentialité : même volé, le fichier chiffré est inutilisable sans la clé."),
        it(2, 0, "Pourquoi tester régulièrement la restauration des sauvegardes ?",
           "Une sauvegarde qu'on ne sait pas restaurer ne sert à rien",
           ["Pour user les disques", "Parce que la loi l'interdit sinon", "Pour supprimer les anciennes données"],
           "On découvre souvent pendant une crise qu'une sauvegarde est incomplète ou corrompue : il faut le vérifier avant."),
        it(4, 1, "Une fonction de hachage (ex. SHA-256) :",
           "Produit une empreinte de taille fixe, impossible à inverser",
           ["Chiffre un fichier pour le déchiffrer ensuite avec une clé", "Compresse un fichier sans perte", "Donne une empreinte différente à chaque calcul du même fichier"],
           "Même fichier → même empreinte ; un seul bit modifié → empreinte totalement différente. On ne peut pas retrouver le fichier à partir de l'empreinte."),
        it(4, 1, "Pourquoi comparer l'empreinte SHA-256 d'un logiciel téléchargé avec celle du site officiel ?",
           "Pour vérifier son intégrité : il n'a pas été modifié",
           ["Pour le rendre plus rapide", "Pour le déchiffrer", "Pour activer sa licence"],
           "Si les empreintes diffèrent, le fichier a été altéré (téléchargement corrompu ou version piégée)."),
        it(4, 1, "Pourquoi un site doit-il stocker les mots de passe hachés (et salés) ?",
           "En cas de vol de la base, les mots de passe ne sont pas lisibles directement",
           ["Pour pouvoir les renvoyer par e-mail aux utilisateurs", "Pour qu'ils prennent moins de place", "Pour les afficher plus vite"],
           "Le site compare l'empreinte du mot de passe tapé avec l'empreinte stockée. Le « sel » empêche d'utiliser des tables d'empreintes précalculées."),
        it(5, 1, "Chiffrement symétrique :",
           "La même clé sert à chiffrer et à déchiffrer (ex. AES)",
           ["Une clé publique chiffre, une clé privée déchiffre", "Aucune clé n'est nécessaire", "Les données sont chiffrées deux fois"],
           "Symétrique = clé partagée, rapide (AES). Asymétrique = paire clé publique / clé privée (RSA, courbes elliptiques), utile pour échanger les clés et signer."),
        it(5, 2, "Un certificat HTTPS sert à :",
           "Prouver l'identité du serveur et transmettre sa clé publique",
           ["Accélérer le chargement du site", "Bloquer les publicités", "Stocker les mots de passe des visiteurs"],
           "Le certificat est signé par une autorité de certification reconnue par le navigateur ; la clé publique permet d'établir une clé de session chiffrée."),
        it(5, 2, "Le chiffrement intégral du disque d'un portable (BitLocker, LUKS) protège surtout contre :",
           "La lecture des données en cas de vol ou de perte de l'ordinateur",
           ["Les virus reçus par e-mail", "Les attaques DDoS", "Les pannes de disque dur"],
           "Sans la clé (mot de passe, TPM + PIN), le disque retiré de l'ordinateur reste illisible."),
    ],
    // 5 — Services réseau
    &[
        it(1, 0, "Qu'est-ce qu'un port réseau ?",
           "Un numéro qui identifie un service sur une machine (ex. 443 pour le web sécurisé)",
           ["Une prise RJ45 sur le switch uniquement", "L'adresse IP du routeur", "Un câble entre deux bâtiments"],
           "Adresse IP = la machine ; port = le service sur cette machine (web, mail, SSH…). Il y a 65 535 ports TCP et autant en UDP."),
        it(2, 0, "Quelle sécurité Wi-Fi choisir aujourd'hui ?",
           "WPA3 (ou WPA2-AES si WPA3 n'est pas disponible)",
           ["WEP", "Un réseau ouvert mais caché", "WPA avec TKIP"],
           "WEP et WPA-TKIP se cassent en quelques minutes. Masquer le nom du réseau (SSID) ne protège pas."),
        it(2, 0, "Pourquoi éviter les Wi-Fi publics ouverts pour se connecter à sa banque ?",
           "Un pirate sur le même réseau peut intercepter ou imiter le point d'accès",
           ["Le Wi-Fi public est toujours plus lent", "Les banques bloquent les Wi-Fi publics", "Le Wi-Fi public efface les cookies"],
           "Risque d'attaque de l'homme du milieu ou de faux point d'accès. Préférer la 4G/5G ou un VPN de confiance."),
        it(3, 1, "À quoi sert un VLAN du point de vue de la sécurité ?",
           "Séparer logiquement des groupes de machines (élèves, administration, caméras…)",
           ["Augmenter le débit du réseau", "Chiffrer les échanges Wi-Fi", "Remplacer le pare-feu"],
           "Deux VLAN ne communiquent que via un routeur ou un pare-feu, où l'on peut filtrer : un PC élève infecté n'atteint pas directement les serveurs."),
        it(3, 1, "Un VPN sert à :",
           "Créer un tunnel chiffré entre deux points à travers Internet",
           ["Accélérer la connexion Internet", "Remplacer l'antivirus", "Attribuer des adresses IP automatiquement"],
           "Le VPN permet par exemple à un technicien en déplacement d'accéder au réseau de l'entreprise de façon sécurisée."),
        it(4, 1, "La fonction « port-security » d'un switch Cisco permet de :",
           "Limiter les adresses MAC autorisées sur un port",
           ["Chiffrer les trames Ethernet", "Augmenter la vitesse du port", "Créer un VLAN automatiquement"],
           "Si une machine inconnue est branchée, le port peut être bloqué (mode shutdown), ce qui limite les branchements sauvages."),
        it(4, 1, "Pourquoi éteindre (shutdown) les ports inutilisés d'un switch ?",
           "Pour empêcher qu'un intrus branche une machine sur une prise libre",
           ["Pour économiser des adresses IP", "Pour accélérer les autres ports", "Parce que Cisco l'impose"],
           "C'est une mesure simple de durcissement (« hardening ») : on ne laisse ouvert que ce qui sert."),
        it(5, 2, "Commande pour n'autoriser que SSH sur les lignes d'accès à distance (VTY) d'un switch :",
           "Switch(config-line)# transport input ssh",
           ["Switch(config)# ip ssh only", "Switch(config-line)# login ssh enable", "Switch# ssh enable vty"],
           "Sur « line vty 0 15 », « transport input ssh » refuse Telnet. Il faut aussi un nom de domaine, des clés RSA (crypto key generate rsa) et « login local »."),
        it(5, 2, "Un scan de ports montre le port 23 ouvert sur un routeur. Que conclure ?",
           "Telnet est actif : il faut le désactiver et utiliser SSH",
           ["Le web sécurisé est actif", "Le DNS est mal configuré", "Tout va bien, c'est le port du DHCP"],
           "Telnet (port 23) transmet tout en clair, mot de passe compris. SSH (port 22) chiffre la session."),
        it(5, 1, "Quelle commande Cisco chiffre (faiblement) les mots de passe en clair de la configuration ?",
           "R1(config)# service password-encryption",
           ["R1(config)# enable password crypt", "R1# encrypt all", "R1(config)# password secure on"],
           "Cette commande masque les mots de passe dans « show running-config ». Pour le mode privilégié, on préfère « enable secret » (haché)."),
    ],
    // 6 — Pare-feu
    &[
        it(1, 1, "Quel est le rôle d'un pare-feu ?",
           "Autoriser ou bloquer les flux réseau selon des règles",
           ["Supprimer les virus des fichiers", "Sauvegarder les données", "Attribuer des adresses IP"],
           "Le pare-feu examine chaque flux (source, destination, protocole, port) et applique la première règle qui correspond."),
        it(2, 1, "Où placer un serveur web qui doit être accessible depuis Internet ?",
           "Dans la DMZ, une zone isolée du réseau interne",
           ["Dans le réseau des élèves", "Directement sur la box, sans pare-feu", "Dans le même VLAN que les serveurs internes"],
           "Si le serveur exposé est piraté, l'attaquant reste dans la DMZ : le pare-feu l'empêche d'atteindre le LAN."),
        it(2, 1, "Quelle politique par défaut est recommandée sur un pare-feu ?",
           "Tout refuser, sauf ce qui est explicitement autorisé",
           ["Tout autoriser, sauf ce qui est explicitement interdit", "Tout autoriser le jour, tout bloquer la nuit", "Laisser l'utilisateur décider à chaque connexion"],
           "C'est le principe de « liste blanche » : un service oublié est bloqué plutôt qu'exposé."),
        it(3, 1, "Pourquoi l'ordre des règles d'un pare-feu est-il important ?",
           "Le pare-feu applique la première règle qui correspond, puis s'arrête",
           ["Il applique la dernière règle de la liste", "Il fait la moyenne des règles", "L'ordre n'a aucune importance"],
           "Une règle générale placée trop haut peut masquer une règle précise placée en dessous."),
        it(4, 2, "Que se passe-t-il pour un paquet qui ne correspond à aucune ligne d'une ACL Cisco ?",
           "Il est refusé par le « deny any » implicite en fin d'ACL",
           ["Il est autorisé", "Il est envoyé à l'administrateur", "Le routeur redémarre"],
           "Toute ACL se termine par un refus implicite : une ACL qui ne contient que des « deny » bloque donc tout."),
        it(4, 2, "Commande pour appliquer l'ACL 110 en entrée sur l'interface G0/1 :",
           "R1(config-if)# ip access-group 110 in",
           ["R1(config)# access-group 110 in g0/1", "R1(config-if)# ip access-list 110 in", "R1(config-if)# access-class 110 out"],
           "On se place d'abord dans l'interface (R1(config)# interface g0/1), puis « ip access-group numéro in|out ». « access-class » sert aux lignes VTY."),
        it(5, 2, "Où placer de préférence une ACL étendue ?",
           "Au plus près de la source du trafic à filtrer",
           ["Au plus près de la destination", "Sur le switch d'accès uniquement", "N'importe où, cela ne change rien"],
           "Une ACL étendue est précise (source, destination, port) : la placer près de la source évite que le trafic indésirable traverse le réseau."),
        it(5, 1, "Un pare-feu « à états » (stateful) :",
           "Suit les connexions et laisse passer automatiquement les réponses aux flux autorisés",
           ["Bloque tous les flux sortants", "Ne regarde que l'adresse MAC", "Fonctionne uniquement en Wi-Fi"],
           "Il n'est pas nécessaire d'écrire une règle pour le retour : la réponse appartient à une connexion déjà autorisée."),
    ],
    // 7 — Incidents
    &[
        it(1, 2, "Un poste semble infecté. Quelle est la première chose à faire ?",
           "L'isoler du réseau (débrancher le câble, couper le Wi-Fi)",
           ["Le formater immédiatement", "Supprimer les journaux", "Continuer à travailler en surveillant"],
           "On coupe la propagation sans détruire les traces. L'analyse et la remédiation viennent ensuite."),
        it(2, 2, "Dans la gestion des tickets, que signifie « escalader » un incident ?",
           "Le transmettre au niveau de support supérieur quand on ne peut pas le résoudre",
           ["Le fermer sans le traiter", "Le mettre en attente une semaine", "Le supprimer de l'outil de tickets"],
           "Le niveau 1 qualifie et traite les cas simples ; il transmet au niveau 2 ou 3 (experts) avec toutes les informations utiles."),
        it(3, 2, "Que doit contenir un rapport d'incident ?",
           "La chronologie, l'impact, la cause, les actions menées et les recommandations",
           ["Uniquement le nom de l'utilisateur fautif", "Seulement la date de fermeture du ticket", "Le mot de passe de l'administrateur"],
           "Le rapport permet de tirer les leçons (retour d'expérience) et d'éviter que l'incident se reproduise."),
        it(4, 2, "Pourquoi ne pas éteindre brutalement une machine compromise avant son analyse ?",
           "Des traces présentes en mémoire vive (processus, connexions) seraient perdues",
           ["Cela abîme le disque dur", "La loi l'interdit", "L'attaquant serait prévenu par e-mail"],
           "On isole d'abord du réseau ; l'analyse « à chaud » ou une copie de la mémoire peut révéler l'origine de l'attaque."),
        it(4, 2, "Quel outil bloque automatiquement une IP après plusieurs échecs de connexion SSH ?",
           "fail2ban",
           ["ping", "traceroute", "ipconfig"],
           "fail2ban lit les journaux (auth.log) et ajoute une règle de pare-feu temporaire contre l'IP qui accumule les échecs."),
        it(5, 2, "Un SIEM sert à :",
           "Centraliser et corréler les journaux de nombreuses machines pour détecter les incidents",
           ["Sauvegarder les fichiers des utilisateurs", "Remplacer le pare-feu", "Attribuer les adresses IP"],
           "Le SIEM (Security Information and Event Management) est l'outil central d'un SOC, l'équipe qui surveille la sécurité en continu."),
        it(5, 2, "Dans quel ordre traiter un incident ?",
           "Détecter → contenir → éradiquer → restaurer → tirer les leçons",
           ["Restaurer → détecter → contenir → éradiquer → tirer les leçons", "Éradiquer → détecter → restaurer → contenir → tirer les leçons", "Tirer les leçons → détecter → éradiquer → contenir → restaurer"],
           "On confine d'abord pour stopper l'extension, on supprime la cause, on remet en service, puis on fait le retour d'expérience."),
    ],
];

fn depuis_banque(rng: &mut Rng, d: usize, niveau: usize, classe: u8) -> Option<Question> {
    let items: Vec<&Item> = BANQUE[d].iter().filter(|i| i.n as usize == niveau && i.c <= classe).collect();
    if items.is_empty() {
        return None;
    }
    let i = *rng.pick(&items);
    let rep = qcm(rng, i.ok, &s(&i.ko));
    Some(q(d, niveau, i.q.to_string(), Schema::Aucun, rep, i.e.to_string()))
}

// ---------------------------------------------------------------------------
// Générateurs aléatoires
// ---------------------------------------------------------------------------
const PRENOMS: [&str; 12] = ["Lina", "Hugo", "Inès", "Noah", "Jade", "Adam", "Léa", "Yanis", "Chloé", "Sacha", "Emma", "Rayan"];
const MOTS: [&str; 24] = [
    "RESEAU", "ROUTEUR", "SWITCH", "SERVEUR", "CLAVIER", "SECRET", "PIRATE", "BINAIRE", "CABLE", "ECRAN",
    "SOURIS", "LYCEE", "CODE", "VIRUS", "ALERTE", "BADGE", "PORTAIL", "FIBRE", "SIGNAL", "TABLETTE",
    "DONNEES", "ANTENNE", "SONDE", "CAPTEUR",
];

// ---- 0 : mots de passe
fn g_mdp_robuste(rng: &mut Rng, niv: usize) -> Question {
    let p = *rng.pick(&PRENOMS);
    let an = rng.range(2006, 2012);
    let faibles = vec![
        format!("{}{}", p.to_lowercase(), an),
        "azerty123".to_string(),
        "Motdepasse1".to_string(),
        format!("{}!", p),
        "123456789".to_string(),
        "Soleil2025".to_string(),
        format!("P@ss{}", rng.range(10, 99)),
        "qwertyuiop".to_string(),
    ];
    let forts = [
        "Tortue-Velo-Nuage-42-Brique".to_string(),
        "k7#Rq!vZ2m@Lp9x".to_string(),
        "Mon2chatsMangent3sardines!".to_string(),
        "Fleuve.Orange.Clavier.Ruche.81".to_string(),
        "J'aime#le_tennis-de-table2x".to_string(),
    ];
    let bon = rng.pick(&forts).clone();
    q(0, niv, "Quel mot de passe est le plus robuste ?".into(), Schema::Aucun, qcm(rng, &bon, &faibles),
      format!("« {} » est long et mélange plusieurs types de caractères (ou plusieurs mots sans lien). Les autres sont courts, basés sur un prénom, une date ou une suite du clavier : ils figurent dans les dictionnaires d'attaque.", bon))
}

fn g_combinaisons(rng: &mut Rng, niv: usize, classe: u8) -> Question {
    let alph = [(10usize, "chiffres (0 à 9)"), (26, "lettres minuscules"), (52, "lettres minuscules et majuscules"), (62, "lettres et chiffres")];
    let (n, nom) = *rng.pick(&alph);
    let l = rng.range(4, 13);
    let enonce = format!("Un mot de passe de {} caractères est choisi parmi {} {}. Combien de combinaisons possibles ?", l, n, nom);
    let bon = format!("{}^{}", n, l);
    let mut faux = vec![format!("{}^{}", l, n), format!("{} × {}", n, l), format!("{} + {}", n, l), format!("2^{}", l)];
    if classe == 0 {
        faux.truncate(3);
    }
    q(0, niv, enonce, Schema::Aucun, qcm(rng, &bon, &faux),
      format!("Chaque position a {} possibilités, et il y a {} positions : {} × {} × … ({} fois) = {}^{}. Allonger le mot de passe augmente l'exposant : c'est le moyen le plus efficace de le renforcer.", n, l, n, n, l, n, l))
}

fn g_entropie(rng: &mut Rng, niv: usize, qcm_mode: bool) -> Question {
    let alph = [(16usize, 4u32, "16 symboles (hexadécimal)"), (32, 5, "32 symboles"), (64, 6, "64 symboles")];
    let (n, k, nom) = *rng.pick(&alph);
    let l = rng.range(6, 21) as u32;
    let bits = l * k;
    let enonce = format!(
        "Un mot de passe aléatoire de {} caractères est tiré parmi {}. Quelle est sa force en bits ? (bits = longueur × log₂({}) et log₂({}) = {})",
        l, nom, n, n, k
    );
    let expl = format!("Force = {} × {} = {} bits. Chaque bit supplémentaire double le nombre d'essais nécessaires à une attaque par force brute.", l, k, bits);
    let rep = if qcm_mode {
        qcm(rng, &bits.to_string(), &[(l + k).to_string(), (l * n as u32).to_string(), (bits * 2).to_string(), (bits - k).to_string()])
    } else {
        saisie(&[&bits.to_string(), &format!("{} bits", bits)], "un nombre entier")
    };
    q(0, niv, enonce, Schema::Aucun, rep, expl)
}

fn g_comparer_force(rng: &mut Rng, niv: usize) -> Question {
    // Lequel a le plus de combinaisons ?
    let opts = [
        ("8 caractères parmi 26 minuscules", 26f64.powi(8)),
        ("6 caractères parmi 94 symboles", 94f64.powi(6)),
        ("12 chiffres", 10f64.powi(12)),
        ("16 lettres minuscules", 26f64.powi(16)),
        ("4 chiffres (code PIN)", 10f64.powi(4)),
        ("10 caractères parmi 62 lettres et chiffres", 62f64.powi(10)),
    ];
    let mut idx: Vec<usize> = (0..opts.len()).collect();
    rng.shuffle(&mut idx);
    let choisis: Vec<usize> = idx[..4].to_vec();
    let best = *choisis.iter().max_by(|a, b| opts[**a].1.partial_cmp(&opts[**b].1).unwrap()).unwrap();
    let faux: Vec<String> = choisis.iter().filter(|i| **i != best).map(|i| opts[*i].0.to_string()).collect();
    q(0, niv, "Lequel de ces mots de passe aléatoires offre le plus de combinaisons ?".into(), Schema::Aucun,
      qcm(rng, opts[best].0, &faux),
      format!("Nombre de combinaisons = (nombre de symboles)^(longueur). Ici « {} » donne environ 10^{:.0} combinaisons : la longueur pèse plus que la variété des symboles.", opts[best].0, opts[best].1.log10()))
}

// ---- 1 : menaces (scénario → nom de l'attaque)
const ATTAQUES: [(&str, u8, u8, &[&str]); 12] = [
    ("Rançongiciel (ransomware)", 1, 0, &[
        "Tous les fichiers du serveur portent maintenant l'extension .locked et un message réclame 2 bitcoins.",
        "L'écran affiche : « Vos fichiers sont chiffrés. Payez sous 48 h pour obtenir la clé. »"]),
    ("Hameçonnage (phishing)", 1, 0, &[
        "Un e-mail imitant la banque demande de « confirmer vos identifiants » en cliquant sur un lien.",
        "Un message aux couleurs de l'ENT demande de saisir son mot de passe sur une page « de vérification »."]),
    ("Déni de service distribué (DDoS)", 2, 0, &[
        "Le site du lycée est inaccessible : des milliers de machines du monde entier l'inondent de requêtes.",
        "Le serveur de jeux en ligne est saturé par un trafic énorme venant de milliers d'adresses IP différentes."]),
    ("Attaque par force brute", 2, 0, &[
        "Le journal du serveur montre 5 000 tentatives de connexion SSH avec des mots de passe différents en 10 minutes.",
        "Un programme essaie automatiquement tous les codes de 0000 à 9999 sur un cadenas numérique connecté."]),
    ("Cheval de Troie", 2, 0, &[
        "Un « jeu gratuit » téléchargé installe en cachette un programme qui donne le contrôle du PC à un inconnu.",
        "Une fausse mise à jour de lecteur vidéo ouvre discrètement un accès à distance sur l'ordinateur."]),
    ("Ver informatique", 3, 0, &[
        "Un programme se copie tout seul d'ordinateur en ordinateur sur le réseau, sans aucune action des utilisateurs.",
        "En une nuit, tous les PC non mis à jour du réseau sont infectés par un programme qui exploite la même faille réseau."]),
    ("Ingénierie sociale", 1, 0, &[
        "Un faux technicien appelle et demande votre mot de passe « pour une maintenance urgente ».",
        "Une personne en gilet fluo se présente à l'accueil comme « prestataire » et demande l'accès à la salle serveur."]),
    ("Attaque de l'homme du milieu (MITM)", 3, 1, &[
        "Sur un Wi-Fi public, un pirate s'intercale entre les utilisateurs et le routeur pour lire leurs échanges non chiffrés.",
        "Un faux point d'accès « Gare_WiFi_Gratuit » relaie le trafic des voyageurs en l'espionnant."]),
    ("Logiciel espion / enregistreur de frappe (keylogger)", 3, 0, &[
        "Un programme enregistre toutes les touches tapées au clavier et les envoie régulièrement à un inconnu.",
        "Un petit boîtier branché entre le clavier et le PC de l'accueil mémorise tout ce qui est tapé."]),
    ("Injection SQL", 4, 1, &[
        "Dans le champ « identifiant », quelqu'un tape  ' OR '1'='1  et se retrouve connecté sans mot de passe.",
        "Une adresse comme  produit.php?id=5;DROP TABLE clients  fait disparaître une table de la base de données."]),
    ("Défiguration de site web", 3, 0, &[
        "La page d'accueil du site de la mairie a été remplacée par un message revendicatif.",
        "Le site du club de sport affiche soudain un logo de pirates et un texte moqueur à la place du contenu."]),
    ("Fraude au président (faux ordre de virement)", 4, 1, &[
        "Le comptable reçoit un e-mail urgent et « confidentiel » du directeur lui demandant un virement vers un compte étranger.",
        "Un appel d'un faux PDG exige un paiement immédiat et secret pour « une acquisition stratégique »."]),
];

fn g_attaque(rng: &mut Rng, niv: usize, classe: u8) -> Option<Question> {
    let cands: Vec<usize> = (0..ATTAQUES.len())
        .filter(|i| ATTAQUES[*i].2 <= classe && (ATTAQUES[*i].1 as usize) <= niv && (ATTAQUES[*i].1 as usize) + 2 >= niv)
        .collect();
    if cands.is_empty() {
        return None;
    }
    let i = *rng.pick(&cands);
    let (nom, _, _, descr) = ATTAQUES[i];
    let d = *rng.pick(descr);
    let faux: Vec<String> = ATTAQUES.iter().filter(|a| a.0 != nom && a.2 <= classe).map(|a| a.0.to_string()).collect();
    Some(q(1, niv, format!("Situation : {}\n\nDe quel type d'attaque s'agit-il ?", d), Schema::Aucun,
           qcm(rng, nom, &faux), explication_attaque(nom)))
}

fn explication_attaque(nom: &str) -> String {
    let e = match nom {
        n if n.starts_with("Rançon") => "Le rançongiciel chiffre les données et réclame une rançon. Parade : sauvegardes hors ligne, mises à jour, vigilance sur les pièces jointes.",
        n if n.starts_with("Hameçon") => "L'hameçonnage imite un organisme de confiance pour voler identifiants ou coordonnées bancaires. Parade : vérifier l'expéditeur et l'adresse du lien.",
        n if n.starts_with("Déni") => "Le DDoS sature un service depuis de nombreuses machines (souvent un botnet). Il attaque la Disponibilité.",
        n if n.starts_with("Attaque par force") => "La force brute essaie toutes les combinaisons. Parade : mots de passe longs, blocage après plusieurs échecs (fail2ban), MFA.",
        n if n.starts_with("Cheval") => "Le cheval de Troie se cache dans un logiciel d'apparence légitime. Parade : ne télécharger que depuis les sources officielles.",
        n if n.starts_with("Ver") => "Le ver se propage seul via une faille réseau. Parade : mises à jour rapides, segmentation du réseau, pare-feu.",
        n if n.starts_with("Ingénierie") => "L'ingénierie sociale manipule les personnes. Parade : ne jamais donner son mot de passe, vérifier l'identité par un autre canal.",
        n if n.starts_with("Attaque de l'homme") => "L'attaquant intercepte les échanges entre deux parties. Parade : HTTPS, VPN, éviter les Wi-Fi ouverts.",
        n if n.starts_with("Logiciel espion") => "Le keylogger enregistre les frappes. Parade : antivirus à jour, vérification physique des postes, MFA.",
        n if n.starts_with("Injection") => "L'injection SQL glisse du code dans un champ de formulaire. Parade côté développeur : requêtes préparées et contrôle des entrées.",
        n if n.starts_with("Défiguration") => "La défiguration modifie l'apparence d'un site, souvent via une faille du CMS non mis à jour.",
        _ => "La fraude au président utilise l'urgence et l'autorité. Parade : procédure de double validation des virements et contre-appel.",
    };
    format!("Réponse : {}. {}", nom, e)
}

// ---- 2 : hameçonnage
const MARQUES: [(&str, &str); 10] = [
    ("Assurance Maladie (ameli)", "ameli.fr"),
    ("Impôts", "impots.gouv.fr"),
    ("La Poste", "laposte.fr"),
    ("PayPal", "paypal.com"),
    ("CAF", "caf.fr"),
    ("Amazon", "amazon.fr"),
    ("Orange", "orange.fr"),
    ("SNCF Connect", "sncf-connect.com"),
    ("Microsoft", "microsoft.com"),
    ("ANTS (permis, cartes grises)", "ants.gouv.fr"),
];

fn sosie(rng: &mut Rng, dom: &str) -> Vec<String> {
    let (nom, tld) = dom.split_once('.').unwrap();
    let mut v = vec![
        format!("{}.{}.verification-compte.com", nom, tld),
        format!("{}-securite.{}", nom, if tld == "com" { "net" } else { "com" }),
        format!("{}.{}", nom, if tld.ends_with("fr") { "fr-remboursement.info" } else { "co" }),
        format!("secure-{}.net", nom),
        format!("{}-{}.support", nom, tld.replace('.', "-")),
    ];
    // typosquatting : remplacer une lettre par un sosie
    let subs = [('l', "1"), ('o', "0"), ('i', "l"), ('m', "rn"), ('a', "4"), ('e', "3")];
    for (c, r) in subs {
        if let Some(p) = nom.find(c) {
            let mut t = nom.to_string();
            t.replace_range(p..p + 1, r);
            v.push(format!("{}.{}", t, tld));
            break;
        }
    }
    rng.shuffle(&mut v);
    v
}

fn g_url_officielle(rng: &mut Rng, niv: usize) -> Question {
    let (marque, dom) = *rng.pick(&MARQUES);
    let chemins = ["/connexion", "/mon-compte", "/espace-client", "/remboursement", "/login"];
    let ch = *rng.pick(&chemins);
    let bon = format!("https://www.{}{}", dom, ch);
    let faux: Vec<String> = sosie(rng, dom).iter().map(|d| format!("https://{}{}", d, ch)).collect();
    q(2, niv, format!("Laquelle de ces adresses mène réellement au site officiel « {} » ?", marque), Schema::Aucun,
      qcm(rng, &bon, &faux),
      format!("Le vrai domaine est ce qui se trouve juste avant le premier « / » : {}. Les fausses adresses ajoutent un mot, changent l'extension, mettent le vrai nom en sous-domaine ou remplacent une lettre (l→1, o→0, m→rn).", dom))
}

fn g_url_domaine(rng: &mut Rng, niv: usize, qcm_mode: bool) -> Question {
    let (_, dom) = *rng.pick(&MARQUES);
    let (nom, tld) = dom.split_once('.').unwrap();
    let pieges = ["secure-login.net", "verif-client.com", "account-update.info", "service-clients.xyz", "fr-assistance.top"];
    let reel = rng.pick(&pieges).to_string();
    let url = match rng.range(0, 3) {
        0 => format!("https://www.{}.{}.{}/connexion?id=8841", nom, tld, reel),
        1 => format!("https://{}.{}-{}/espace", nom, tld.replace('.', "-"), reel),
        _ => format!("https://{}@{}/{}.{}/login", dom, reel, nom, tld),
    };
    let reel_aff = if url.contains(&format!("-{}", reel)) {
        format!("{}-{}", tld.replace('.', "-"), reel).split_once('.').map(|_| ()).map(|_| reel.clone()).unwrap()
    } else {
        reel.clone()
    };
    // Pour le cas 1, le domaine réel est "nom.tld-reel" -> on calcule proprement
    let domaine_reel = domaine_enregistre(&url);
    let _ = reel_aff;
    let enonce = format!("Voici une adresse reçue par e-mail :\n\n{}\n\nQuel est le domaine réellement visité (nom + extension, ex. exemple.com) ?", url);
    let expl = format!("On lit le nom d'hôte (entre « // » ou « @ » et le premier « / »), puis on garde les deux dernières parties : {}. Tout ce qui est à gauche n'est qu'un sous-domaine choisi par le pirate, et ce qui est avant un « @ » est ignoré par le navigateur.", domaine_reel);
    let rep = if qcm_mode {
        qcm(rng, &domaine_reel, &[dom.to_string(), format!("www.{}", nom), format!("{}.{}", nom, reel), "connexion".into()])
    } else {
        saisie(&[&domaine_reel], "nom de domaine, ex. exemple.com")
    };
    q(2, niv, enonce, Schema::Aucun, rep, expl)
}

/// Domaine enregistré (2 derniers labels, ou 3 pour *.gouv.fr) de l'hôte d'une URL.
pub fn domaine_enregistre(url: &str) -> String {
    let sans = url.split("://").nth(1).unwrap_or(url);
    let hote_brut = sans.split('/').next().unwrap_or(sans);
    let hote = hote_brut.rsplit('@').next().unwrap_or(hote_brut);
    let labels: Vec<&str> = hote.split('.').collect();
    let n = labels.len();
    if n >= 3 && labels[n - 2] == "gouv" {
        labels[n - 3..].join(".")
    } else if n >= 2 {
        labels[n - 2..].join(".")
    } else {
        hote.to_string()
    }
}

fn g_mail(rng: &mut Rng, niv: usize, qcm_mode: bool) -> Question {
    let (marque, dom) = *rng.pick(&MARQUES);
    let faux_dom = sosie(rng, dom).pop().unwrap();
    let lien_faux = format!("https://{}/{}", faux_dom, rng.pick(&["verifier", "valider", "debloquer", "remboursement"]));
    let objets = [
        "URGENT : votre compte sera suspendu sous 24 h",
        "Remboursement en attente : action requise",
        "Dernier avis avant fermeture de votre espace",
        "Activité inhabituelle détectée sur votre compte",
    ];
    let objet = rng.pick(&objets).to_string();
    let corps = vec![
        "Madame, Monsieur,".to_string(),
        "Suite à une anomalie, votre accès a été restreint.".to_string(),
        "Pour éviter la fermeture définitive, confirmez vos informations".to_string(),
        "(identifiant, mot de passe et carte bancaire) avant demain.".to_string(),
        format!("Le service client {}", marque),
    ];
    let lien_aff = format!("https://www.{}/mon-compte", dom);
    let de = format!("Service client {} <noreply@{}>", marque, faux_dom);
    let schema = Schema::Mail { de, objet, corps, lien: lien_aff.clone(), survol: lien_faux.clone() };
    let reel = domaine_enregistre(&lien_faux);
    if niv >= 3 && !qcm_mode {
        return q(2, niv, "Le lien affiche une adresse officielle, mais le survol à la souris révèle sa vraie destination. Vers quel domaine mène réellement ce lien ?".into(),
                 schema, saisie(&[&reel], "nom de domaine, ex. exemple.com"),
                 format!("Le texte du lien ({}) est trompeur : la vraie destination est {}. C'est toujours l'adresse du survol qui compte.", lien_aff, reel));
    }
    let bon = format!("L'adresse de l'expéditeur et la destination du lien ne sont pas sur {}", dom);
    let faux = s(&[
        "Le message contient le logo de l'entreprise",
        "Le message est écrit en français",
        "Le message a été reçu un jour de semaine",
        "Le message contient une formule de politesse",
    ]);
    q(2, niv, "Quel élément prouve que ce message est une tentative d'hameçonnage ?".into(), schema, qcm(rng, &bon, &faux),
      format!("L'expéditeur ({}) et le lien réel ({}) n'appartiennent pas au domaine officiel {}. Autres indices : urgence, menace de fermeture, demande de mot de passe et de carte bancaire. Un organisme sérieux ne demande jamais cela par e-mail.", faux_dom, reel, dom))
}

// ---- 3 : légal
fn g_donnee_perso(rng: &mut Rng, niv: usize) -> Question {
    let perso = [
        "Le nom et le prénom d'un élève", "L'adresse e-mail prenom.nom@exemple.fr", "La photo d'un élève sur le site du lycée",
        "La plaque d'immatriculation d'une voiture", "Le numéro de téléphone portable d'un client", "L'empreinte digitale d'un salarié",
        "L'adresse postale d'une famille", "Le numéro d'élève (INE) d'un lycéen",
    ];
    let non = [
        "La température dans la salle B12", "Le prix d'un câble RJ45", "Le nombre de PC dans le lycée", "La version de Windows d'un serveur",
        "Les horaires du bus de la ligne 4", "La capitale de la France", "Le débit de la fibre du lycée", "Le modèle du switch de la salle réseau",
    ];
    let bon = rng.pick(&perso).to_string();
    q(3, niv, "Laquelle de ces informations est une donnée personnelle au sens du RGPD ?".into(), Schema::Aucun,
      qcm(rng, &bon, &s(&non)),
      format!("Une donnée personnelle est toute information qui permet d'identifier une personne, directement ou indirectement. « {} » identifie une personne ; les autres informations ne concernent aucune personne.", bon))
}

const ACTEURS: [(&str, &str); 6] = [
    ("Votre lycée a subi une fuite des données des élèves et doit la déclarer.", "La CNIL"),
    ("Un particulier victime d'un piratage de compte cherche un diagnostic et un professionnel près de chez lui.", "cybermalveillance.gouv.fr"),
    ("Un hôpital victime d'un rançongiciel a besoin de l'appui de l'agence nationale de cybersécurité.", "L'ANSSI"),
    ("Une famille veut porter plainte après une escroquerie sur un site de vente.", "La police ou la gendarmerie"),
    ("Un SMS frauduleux « colis bloqué » doit être signalé.", "Le 33700"),
    ("Un élève veut savoir quelles données le lycée conserve sur lui.", "Le délégué à la protection des données (DPO) du lycée / de l'académie"),
];

fn g_acteur(rng: &mut Rng, niv: usize) -> Question {
    let (sit, bon) = *rng.pick(&ACTEURS);
    let faux: Vec<String> = ACTEURS.iter().filter(|a| a.1 != bon).map(|a| a.1.to_string()).collect();
    q(3, niv, format!("Situation : {}\n\nQui faut-il contacter ?", sit), Schema::Aucun, qcm(rng, bon, &faux),
      format!("Réponse : {}. CNIL = données personnelles ; ANSSI = sécurité des systèmes (État, opérateurs essentiels) ; cybermalveillance.gouv.fr = assistance aux victimes ; police/gendarmerie = plainte ; 33700 = signalement des SMS frauduleux.", bon))
}

// ---- 4 : données
fn cesar(mot: &str, k: i32) -> String {
    mot.chars()
        .map(|c| {
            if c.is_ascii_uppercase() {
                (((c as u8 - b'A') as i32 + k).rem_euclid(26) as u8 + b'A') as char
            } else {
                c
            }
        })
        .collect()
}

fn g_cesar(rng: &mut Rng, niv: usize, qcm_mode: bool, classe: u8) -> Question {
    let mot = *rng.pick(&MOTS);
    let k = rng.range(1, if classe == 0 { 4 } else { 8 }) as i32;
    let chiffrer = rng.chance(0.5);
    let (enonce, bon, expl);
    if chiffrer {
        bon = cesar(mot, k);
        enonce = format!("Chiffrement de César avec un décalage de {} (A→{}). Chiffrez le mot : {}", k, cesar("A", k), mot);
        expl = format!("Chaque lettre avance de {} rangs dans l'alphabet (après Z on revient à A) : {} → {}.", k, mot, bon);
    } else {
        bon = mot.to_string();
        enonce = format!("Ce message a été chiffré avec César, décalage de {} (A→{}). Déchiffrez : {}", k, cesar("A", k), cesar(mot, k));
        expl = format!("Pour déchiffrer, on recule chaque lettre de {} rangs : {} → {}. César est un chiffrement symétrique très faible : 25 essais suffisent pour le casser.", k, cesar(mot, k), mot);
    }
    let rep = if qcm_mode {
        let base = if chiffrer { mot.to_string() } else { cesar(mot, k) };
        let f = if chiffrer {
            vec![cesar(mot, k + 1), cesar(mot, -k), cesar(mot, k - 1), base.chars().rev().collect()]
        } else {
            vec![cesar(&base, k), cesar(mot, 1), cesar(mot, -1), mot.chars().rev().collect()]
        };
        qcm(rng, &bon, &f)
    } else {
        saisie(&[&bon], "le mot en majuscules")
    };
    q(4, niv, enonce, Schema::Aucun, rep, expl)
}

const DICP: [(&str, &str); 12] = [
    ("Le serveur de l'ENT est en panne toute la journée : personne ne peut se connecter.", "Disponibilité"),
    ("Une attaque DDoS rend le site de vente inaccessible pendant les soldes.", "Disponibilité"),
    ("Un élève modifie ses propres notes dans le logiciel de vie scolaire.", "Intégrité"),
    ("Un virus altère le contenu de fichiers de configuration du routeur.", "Intégrité"),
    ("Le montant d'un virement est changé pendant son transfert.", "Intégrité"),
    ("Les dossiers médicaux des patients sont lus par une personne non autorisée.", "Confidentialité"),
    ("Un portable non chiffré contenant les fiches clients est volé dans un train.", "Confidentialité"),
    ("Des mots de passe circulent en clair sur le réseau et sont interceptés.", "Confidentialité"),
    ("Un fichier important a été supprimé et aucun journal ne permet de savoir qui l'a fait.", "Preuve (traçabilité)"),
    ("Un salarié nie avoir envoyé un message et rien ne permet de prouver le contraire.", "Preuve (traçabilité)"),
    ("La sauvegarde a échoué : après la panne du disque, les données sont introuvables.", "Disponibilité"),
    ("Les journaux de connexion du serveur ont été effacés par l'attaquant.", "Preuve (traçabilité)"),
];

fn g_dicp(rng: &mut Rng, niv: usize) -> Question {
    let (sit, bon) = *rng.pick(&DICP);
    let faux = s(&["Disponibilité", "Intégrité", "Confidentialité", "Preuve (traçabilité)"]);
    q(4, niv, format!("Situation : {}\n\nQuel critère de sécurité (DICP) est principalement atteint ?", sit), Schema::Aucun,
      qcm(rng, bon, &faux),
      format!("Réponse : {}. D = la donnée est accessible quand on en a besoin ; I = elle n'est pas modifiée sans autorisation ; C = seules les personnes autorisées y accèdent ; P = on peut prouver qui a fait quoi (journaux).", bon))
}

fn g_lettre_dicp(rng: &mut Rng, niv: usize) -> Question {
    let l = [("D", "Disponibilité"), ("I", "Intégrité"), ("C", "Confidentialité"), ("P", "Preuve (traçabilité)")];
    let (lettre, bon) = *rng.pick(&l);
    let faux = s(&["Disponibilité", "Intégrité", "Confidentialité", "Preuve (traçabilité)", "Protection", "Chiffrement", "Domaine", "Identification"]);
    q(4, niv, format!("Dans le sigle DICP des besoins de sécurité, que signifie la lettre « {} » ?", lettre), Schema::Aucun,
      qcm(rng, bon, &faux), "DICP = Disponibilité, Intégrité, Confidentialité, Preuve (ou traçabilité). On évalue chaque donnée ou service selon ces quatre critères.".into())
}

fn g_cles(rng: &mut Rng, niv: usize) -> Question {
    let mut p: Vec<&str> = PRENOMS.to_vec();
    rng.shuffle(&mut p);
    let (a, b) = (p[0], p[1]);
    let cas = rng.range(0, 4);
    let (enonce, bon, expl) = match cas {
        0 => (format!("Chiffrement asymétrique : {} veut envoyer un message confidentiel à {}. Avec quelle clé {} chiffre-t-il/elle le message ?", a, b, a),
              format!("La clé publique de {}", b),
              format!("On chiffre avec la clé publique du destinataire ({}) : seul {} possède la clé privée correspondante pour déchiffrer.", b, b)),
        1 => (format!("{} reçoit un message chiffré avec sa clé publique. Avec quelle clé le déchiffre-t-il/elle ?", b),
              format!("La clé privée de {}", b),
              format!("Ce qui est chiffré avec la clé publique de {} ne se déchiffre qu'avec la clé privée de {}, qu'il/elle garde secrète.", b, b)),
        2 => (format!("{} veut signer numériquement un document pour prouver qu'il vient bien de lui/elle. Avec quelle clé signe-t-il/elle ?", a),
              format!("La clé privée de {}", a),
              format!("On signe avec sa propre clé privée (que personne d'autre ne possède). Tout le monde peut vérifier avec la clé publique de {}.", a)),
        _ => (format!("{} veut vérifier la signature d'un document signé par {}. Quelle clé utilise-t-il/elle ?", b, a),
              format!("La clé publique de {}", a),
              format!("La vérification d'une signature se fait avec la clé publique du signataire ({}).", a)),
    };
    let faux = vec![
        format!("La clé publique de {}", a), format!("La clé privée de {}", a),
        format!("La clé publique de {}", b), format!("La clé privée de {}", b),
    ];
    q(4, niv, enonce, Schema::Aucun, qcm(rng, &bon, &faux), expl)
}

// ---- 5 : services réseau
const SERVICES: [(&str, u16, &str, bool, &str); 16] = [
    ("FTP", 21, "TCP", false, "transfert de fichiers"),
    ("SSH", 22, "TCP", true, "administration à distance chiffrée"),
    ("Telnet", 23, "TCP", false, "administration à distance en clair"),
    ("SMTP", 25, "TCP", false, "envoi de courrier"),
    ("DNS", 53, "UDP", false, "résolution de noms"),
    ("DHCP", 67, "UDP", false, "attribution d'adresses IP"),
    ("HTTP", 80, "TCP", false, "web non chiffré"),
    ("POP3", 110, "TCP", false, "réception de courrier"),
    ("NTP", 123, "UDP", false, "synchronisation de l'heure"),
    ("IMAP", 143, "TCP", false, "consultation de courrier"),
    ("SNMP", 161, "UDP", false, "supervision réseau"),
    ("HTTPS", 443, "TCP", true, "web chiffré"),
    ("SMB", 445, "TCP", false, "partage de fichiers Windows"),
    ("IMAPS", 993, "TCP", true, "consultation de courrier chiffrée"),
    ("POP3S", 995, "TCP", true, "réception de courrier chiffrée"),
    ("RDP", 3389, "TCP", false, "bureau à distance Windows"),
];

fn g_port(rng: &mut Rng, niv: usize, qcm_mode: bool, classe: u8) -> Question {
    let pool: Vec<usize> = if classe == 0 || niv <= 2 {
        vec![1, 2, 4, 6, 11, 0, 3, 5]
    } else {
        (0..SERVICES.len()).collect()
    };
    let i = *rng.pick(&pool);
    let (nom, port, proto, _, role) = SERVICES[i];
    let sens = rng.chance(0.5);
    let expl = format!("{} ({}) utilise par défaut le port {}/{}.", nom, role, port, proto);
    if sens {
        let enonce = format!("Quel est le numéro de port par défaut du service {} ({}) ?", nom, role);
        let rep = if qcm_mode {
            let f: Vec<String> = pool.iter().filter(|j| **j != i).map(|j| SERVICES[*j].1.to_string()).collect();
            qcm(rng, &port.to_string(), &f)
        } else {
            saisie(&[&port.to_string()], "un numéro de port")
        };
        q(5, niv, enonce, Schema::Aucun, rep, expl)
    } else {
        let enonce = format!("Un scan révèle le port {}/{} ouvert sur un serveur. Quel service écoute probablement ?", port, proto);
        let rep = if qcm_mode {
            let f: Vec<String> = pool.iter().filter(|j| **j != i).map(|j| SERVICES[*j].0.to_string()).collect();
            qcm(rng, nom, &f)
        } else {
            saisie(&[nom], "le nom du protocole, ex. FTP")
        };
        q(5, niv, enonce, Schema::Aucun, rep, expl)
    }
}

fn g_securise(rng: &mut Rng, niv: usize) -> Question {
    let paires = [
        ("HTTP (80)", "HTTPS (443)", "le web"),
        ("Telnet (23)", "SSH (22)", "l'administration à distance"),
        ("FTP (21)", "SFTP (via SSH, 22)", "le transfert de fichiers"),
        ("POP3 (110)", "POP3S (995)", "la réception du courrier"),
        ("IMAP (143)", "IMAPS (993)", "la consultation du courrier"),
    ];
    let (clair, sur, usage) = *rng.pick(&paires);
    let faux: Vec<String> = ["HTTP (80)", "Telnet (23)", "FTP (21)", "SMB (445)", "SNMP (161)", "DNS (53)", "RDP (3389)"]
        .iter().filter(|x| **x != clair).map(|x| x.to_string()).collect();
    q(5, niv, format!("Pour {}, quel protocole sécurisé (chiffré) doit remplacer {} ?", usage, clair), Schema::Aucun,
      qcm(rng, sur, &faux),
      format!("{} transmet les données en clair (lisibles par une capture réseau, ex. Wireshark). {} chiffre les échanges.", clair, sur))
}

// ---- 6 : pare-feu
#[derive(Clone, Copy, PartialEq, Debug)]
enum Ep { PcEleve, PcAdmin, Web, Mail, Ext }
#[derive(Clone, Copy, PartialEq, Debug)]
enum Sel { Lan, PcAdmin, Dmz, Web, Mail, Internet, Tout }

fn ep_nom(e: Ep) -> &'static str {
    match e {
        Ep::PcEleve => "PC élève (192.168.10.25)",
        Ep::PcAdmin => "PC admin (192.168.10.5)",
        Ep::Web => "Serveur WEB (172.16.0.10)",
        Ep::Mail => "Serveur MAIL (172.16.0.20)",
        Ep::Ext => "un hôte d'Internet (203.0.113.50)",
    }
}
fn sel_nom(s: Sel) -> &'static str {
    match s {
        Sel::Lan => "LAN 192.168.10.0/24",
        Sel::PcAdmin => "PC admin 192.168.10.5",
        Sel::Dmz => "DMZ 172.16.0.0/24",
        Sel::Web => "WEB 172.16.0.10",
        Sel::Mail => "MAIL 172.16.0.20",
        Sel::Internet => "Internet",
        Sel::Tout => "Tout",
    }
}
fn correspond(s: Sel, e: Ep) -> bool {
    match s {
        Sel::Tout => true,
        Sel::Lan => matches!(e, Ep::PcEleve | Ep::PcAdmin),
        Sel::PcAdmin => e == Ep::PcAdmin,
        Sel::Dmz => matches!(e, Ep::Web | Ep::Mail),
        Sel::Web => e == Ep::Web,
        Sel::Mail => e == Ep::Mail,
        Sel::Internet => e == Ep::Ext,
    }
}

#[derive(Clone, Debug)]
struct Regle { src: Sel, dst: Sel, svc: Option<(&'static str, u16)>, ok: bool }

fn svc_nom(svc: Option<(&'static str, u16)>) -> String {
    match svc {
        None => "Tout".into(),
        Some((p, port)) => {
            let nom = SERVICES.iter().find(|s| s.1 == port).map(|s| s.0).unwrap_or("?");
            format!("{} {} ({})", p, port, nom)
        }
    }
}

fn generer_regles(rng: &mut Rng) -> Vec<Regle> {
    let r = |src, dst, svc, ok| Regle { src, dst, svc, ok };
    let mut v = vec![];
    let ssh_admin = r(Sel::PcAdmin, Sel::Dmz, Some(("TCP", 22)), true);
    let ssh_lan = r(Sel::Lan, Sel::Dmz, Some(("TCP", 22)), false);
    let candidats = vec![
        r(Sel::Lan, Sel::Internet, Some(("TCP", 443)), true),
        r(Sel::Lan, Sel::Internet, Some(("TCP", 80)), rng.chance(0.7)),
        r(Sel::Lan, Sel::Internet, Some(("UDP", 53)), true),
        r(Sel::Internet, Sel::Web, Some(("TCP", 443)), true),
        r(Sel::Internet, Sel::Web, Some(("TCP", 80)), rng.chance(0.5)),
        r(Sel::Internet, Sel::Mail, Some(("TCP", 25)), true),
        r(Sel::Lan, Sel::Web, Some(("TCP", 443)), true),
        r(Sel::Internet, Sel::Lan, None, false),
        r(Sel::Dmz, Sel::Lan, None, false),
    ];
    for c in candidats {
        if rng.chance(0.7) {
            v.push(c);
        }
    }
    // règles SSH, ordre parfois inversé (piège de la première correspondance)
    let pos = rng.range(0, v.len() + 1);
    if rng.chance(0.6) {
        v.insert(pos, ssh_admin);
        v.insert(pos + 1, ssh_lan);
    } else {
        v.insert(pos, ssh_lan);
        v.insert(pos + 1, ssh_admin);
    }
    v.push(r(Sel::Tout, Sel::Tout, None, false));
    v
}

fn evaluer(regles: &[Regle], src: Ep, dst: Ep, proto: &str, port: u16) -> usize {
    for (i, r) in regles.iter().enumerate() {
        let svc_ok = match r.svc {
            None => true,
            Some((p, po)) => p == proto && po == port,
        };
        if correspond(r.src, src) && correspond(r.dst, dst) && svc_ok {
            return i;
        }
    }
    regles.len() - 1
}

fn regles_aff(regles: &[Regle]) -> Vec<RegleAff> {
    regles.iter().enumerate().map(|(i, r)| RegleAff {
        num: i + 1,
        src: sel_nom(r.src).into(),
        dst: sel_nom(r.dst).into(),
        service: svc_nom(r.svc),
        autorise: r.ok,
    }).collect()
}

const FLUX: [(Ep, Ep, &str, u16); 14] = [
    (Ep::PcEleve, Ep::Ext, "TCP", 443),
    (Ep::PcEleve, Ep::Ext, "TCP", 80),
    (Ep::PcEleve, Ep::Ext, "TCP", 21),
    (Ep::PcEleve, Ep::Ext, "UDP", 53),
    (Ep::Ext, Ep::Web, "TCP", 443),
    (Ep::Ext, Ep::Web, "TCP", 80),
    (Ep::Ext, Ep::Web, "TCP", 22),
    (Ep::Ext, Ep::Mail, "TCP", 25),
    (Ep::Ext, Ep::PcEleve, "TCP", 3389),
    (Ep::PcAdmin, Ep::Web, "TCP", 22),
    (Ep::PcEleve, Ep::Web, "TCP", 22),
    (Ep::Web, Ep::PcEleve, "TCP", 445),
    (Ep::PcEleve, Ep::Web, "TCP", 443),
    (Ep::PcAdmin, Ep::Mail, "TCP", 22),
];

fn g_parefeu(rng: &mut Rng, niv: usize, qcm_mode: bool) -> Question {
    let regles = generer_regles(rng);
    let (src, dst, proto, port) = *rng.pick(&FLUX);
    let k = evaluer(&regles, src, dst, proto, port);
    let r = &regles[k];
    let svc = SERVICES.iter().find(|s| s.1 == port).map(|s| s.0).unwrap_or("?");
    let flux = format!("{} → {}  :  {} {} ({})", ep_nom(src), ep_nom(dst), proto, port, svc);
    let schema = Schema::PareFeu { regles: regles_aff(&regles), flux: flux.clone() };
    let verdict = if r.ok { "AUTORISÉ" } else { "BLOQUÉ" };
    let expl = format!(
        "Le pare-feu lit les règles de haut en bas et applique la PREMIÈRE qui correspond (source, destination ET service). Ici c'est la règle n°{} : le flux est {}.{}",
        k + 1, verdict,
        if k == regles.len() - 1 { " Aucune règle précise ne correspond : c'est la politique par défaut (tout refuser) qui s'applique." } else { "" }
    );
    let rep = if niv <= 2 || qcm_mode {
        let txt = |i: usize, rr: &Regle| format!("{} — règle n°{}", if rr.ok { "Autorisé" } else { "Bloqué" }, i + 1);
        let bon = txt(k, r);
        let mut faux: Vec<String> = regles.iter().enumerate().filter(|(i, _)| *i != k).map(|(i, rr)| txt(i, rr)).collect();
        faux.push(format!("{} — règle n°{}", if r.ok { "Bloqué" } else { "Autorisé" }, k + 1));
        qcm(rng, &bon, &faux)
    } else {
        saisie(&[&(k + 1).to_string(), &format!("regle {}", k + 1), &format!("n°{}", k + 1)], "le numéro de la règle appliquée")
    };
    let enonce = if niv <= 2 || qcm_mode {
        "Ce flux est-il autorisé ? Quelle règle s'applique ?".to_string()
    } else {
        "Quel est le numéro de la règle appliquée à ce flux ?".to_string()
    };
    q(6, niv, enonce, schema, rep, expl)
}

fn g_regle_manquante(rng: &mut Rng, niv: usize) -> Question {
    let besoins = [
        ("Les visiteurs d'Internet doivent pouvoir consulter le site sécurisé du serveur WEB.", "Internet → WEB 172.16.0.10 : TCP 443 → Autoriser",
         vec!["WEB 172.16.0.10 → Internet : TCP 443 → Autoriser", "Internet → LAN 192.168.10.0/24 : TCP 443 → Autoriser", "Internet → WEB 172.16.0.10 : Tout → Autoriser", "LAN 192.168.10.0/24 → Internet : TCP 443 → Refuser"]),
        ("Le serveur MAIL doit recevoir le courrier venant d'Internet.", "Internet → MAIL 172.16.0.20 : TCP 25 → Autoriser",
         vec!["MAIL 172.16.0.20 → Internet : TCP 25 → Refuser", "Internet → MAIL 172.16.0.20 : TCP 110 → Autoriser", "Internet → LAN 192.168.10.0/24 : TCP 25 → Autoriser", "Internet → MAIL 172.16.0.20 : Tout → Autoriser"]),
        ("Seul le PC admin doit pouvoir administrer les serveurs de la DMZ en SSH.", "PC admin 192.168.10.5 → DMZ 172.16.0.0/24 : TCP 22 → Autoriser",
         vec!["LAN 192.168.10.0/24 → DMZ 172.16.0.0/24 : TCP 22 → Autoriser", "PC admin 192.168.10.5 → DMZ 172.16.0.0/24 : TCP 23 → Autoriser", "Internet → DMZ 172.16.0.0/24 : TCP 22 → Autoriser", "DMZ 172.16.0.0/24 → PC admin 192.168.10.5 : Tout → Autoriser"]),
        ("Les PC du LAN doivent pouvoir résoudre les noms de domaine sur Internet.", "LAN 192.168.10.0/24 → Internet : UDP 53 → Autoriser",
         vec!["LAN 192.168.10.0/24 → Internet : TCP 80 → Autoriser", "Internet → LAN 192.168.10.0/24 : UDP 53 → Autoriser", "LAN 192.168.10.0/24 → Internet : UDP 67 → Autoriser", "LAN 192.168.10.0/24 → Internet : Tout → Autoriser"]),
    ];
    let (besoin, bon, faux) = rng.pick(&besoins).clone();
    let faux: Vec<String> = faux.iter().map(|x| x.to_string()).collect();
    q(6, niv, format!("Besoin : {}\n\nLa politique par défaut est « tout refuser ». Quelle règle faut-il ajouter (au plus juste) ?", besoin),
      Schema::Aucun, qcm(rng, bon, &faux),
      format!("Réponse : {}. On ouvre uniquement le service nécessaire (bon port, bon protocole), depuis la bonne source vers la bonne destination. « Tout autoriser » ou une source trop large ouvrirait plus que nécessaire.", bon))
}

fn g_acl(rng: &mut Rng, niv: usize) -> Question {
    let cas = [
        ("autoriser le web sécurisé (HTTPS) depuis n'importe où vers le serveur WEB 172.16.0.10",
         "R1(config)# access-list 110 permit tcp any host 172.16.0.10 eq 443",
         vec!["R1(config)# access-list 110 permit tcp host 172.16.0.10 any eq 443",
              "R1(config)# access-list 110 permit udp any host 172.16.0.10 eq 443",
              "R1(config)# access-list 110 deny tcp any host 172.16.0.10 eq 443",
              "R1(config)# access-list 110 permit tcp any host 172.16.0.10 eq 80"]),
        ("autoriser le réseau 192.168.10.0/24 à naviguer en HTTP vers n'importe quelle destination",
         "R1(config)# access-list 120 permit tcp 192.168.10.0 0.0.0.255 any eq 80",
         vec!["R1(config)# access-list 120 permit tcp 192.168.10.0 255.255.255.0 any eq 80",
              "R1(config)# access-list 120 permit tcp any 192.168.10.0 0.0.0.255 eq 80",
              "R1(config)# access-list 120 permit tcp 192.168.10.0 0.0.0.255 any eq 443",
              "R1(config)# access-list 12 permit tcp 192.168.10.0 0.0.0.255 any eq 80"]),
        ("interdire Telnet du réseau 192.168.10.0/24 vers le serveur 172.16.0.10",
         "R1(config)# access-list 130 deny tcp 192.168.10.0 0.0.0.255 host 172.16.0.10 eq 23",
         vec!["R1(config)# access-list 130 deny tcp 192.168.10.0 0.0.0.255 host 172.16.0.10 eq 22",
              "R1(config)# access-list 130 permit tcp 192.168.10.0 0.0.0.255 host 172.16.0.10 eq 23",
              "R1(config)# access-list 130 deny tcp host 172.16.0.10 192.168.10.0 0.0.0.255 eq 23",
              "R1(config)# access-list 130 deny udp 192.168.10.0 0.0.0.255 host 172.16.0.10 eq 23"]),
        ("autoriser l'envoi de courrier (SMTP) depuis Internet vers le serveur MAIL 172.16.0.20",
         "R1(config)# access-list 140 permit tcp any host 172.16.0.20 eq 25",
         vec!["R1(config)# access-list 140 permit tcp any host 172.16.0.20 eq 110",
              "R1(config)# access-list 140 permit tcp host 172.16.0.20 any eq 25",
              "R1(config)# access-list 140 permit tcp any 172.16.0.20 255.255.255.255 eq 25",
              "R1(config)# access-list 140 deny tcp any host 172.16.0.20 eq 25"]),
    ];
    let (besoin, bon, faux) = rng.pick(&cas).clone();
    let faux: Vec<String> = faux.iter().map(|x| x.to_string()).collect();
    q(6, niv, format!("ACL étendue Cisco : quelle commande permet de {} ?", besoin), Schema::Aucun, qcm(rng, bon, &faux),
      "Syntaxe : access-list n°(100-199) permit|deny protocole SOURCE DESTINATION eq port. Une adresse seule s'écrit « host a.b.c.d », un réseau « adresse masque-générique » (/24 → 0.0.0.255), n'importe qui « any ». La source vient toujours avant la destination.".into())
}

fn g_wildcard(rng: &mut Rng, niv: usize, qcm_mode: bool) -> Question {
    let cidr = rng.range(24, 31) as u32;
    let wc = (1u32 << (32 - cidr)) - 1;
    let bloc = wc + 1;
    let net = format!("192.168.{}.{}", rng.range(1, 60), bloc * rng.range(0, (256 / bloc) as usize) as u32);
    let bon = format!("0.0.0.{}", wc);
    let enonce = format!("Quel masque générique (wildcard) faut-il écrire dans une ACL pour le réseau {}/{} ?", net, cidr);
    let masque = 256 - bloc;
    let rep = if qcm_mode {
        qcm(rng, &bon, &[format!("255.255.255.{}", masque), format!("0.0.0.{}", bloc), format!("0.0.0.{}", masque), format!("0.0.0.{}", wc / 2)])
    } else {
        saisie(&[&bon], "masque générique, ex. 0.0.0.255")
    };
    q(6, niv, enonce, Schema::Aucun, rep,
      format!("Masque générique = 255.255.255.255 − masque. /{} → masque 255.255.255.{} → générique 0.0.0.{} (255 − {} = {}).", cidr, masque, wc, masque, wc))
}

// ---- 7 : incidents
fn ip_attaquant(rng: &mut Rng) -> String {
    let p = ["203.0.113", "198.51.100", "185.220.101", "45.133.1", "91.240.118"];
    format!("{}.{}", rng.pick(&p), rng.range(2, 254))
}

fn g_log_ssh(rng: &mut Rng, niv: usize, qcm_mode: bool) -> Question {
    let ip = ip_attaquant(rng);
    let n = rng.range(6, 12);
    let users = ["root", "admin", "test", "oracle", "pi", "user", "ubuntu"];
    let mut lignes = vec![];
    let h = rng.range(1, 5);
    let mut sec = rng.range(0, 20);
    let legit_pos = rng.range(0, n);
    let mut echecs = 0;
    for i in 0..n {
        if i == legit_pos {
            lignes.push(format!("Dec 12 0{}:1{}:{:02} srv-web sshd[2210]: Accepted publickey for technicien from 192.168.10.5 port 51022 ssh2", h, rng.range(0, 9), sec % 60));
        }
        sec += rng.range(1, 4);
        let u = rng.pick(&users);
        lignes.push(format!("Dec 12 0{}:2{}:{:02} srv-web sshd[{}]: Failed password for {} from {} port {} ssh2", h, sec / 60 % 10, sec % 60, 3000 + i, u, ip, rng.range(40000, 60000)));
        echecs += 1;
    }
    let schema = Schema::Texte { titre: "/var/log/auth.log (extrait)".into(), lignes };
    let choix = rng.range(0, if niv <= 2 { 2 } else { 4 });
    match choix {
        0 => q(7, niv, "Quel type d'attaque ce journal révèle-t-il ?".into(), schema,
               qcm(rng, "Une attaque par force brute sur SSH", &s(&["Un déni de service (DDoS)", "Une injection SQL", "Un rançongiciel", "Un scan de ports"])),
               format!("De nombreux « Failed password » en quelques secondes, depuis la même IP ({}), avec des noms d'utilisateur courants (root, admin…) : c'est une attaque par force brute / dictionnaire.", ip)),
        1 => {
            let rep = if qcm_mode {
                {
                    let f = vec![ip_attaquant(rng), "192.168.10.5".into(), ip_attaquant(rng), "127.0.0.1".into()];
                    qcm(rng, &ip, &f)
                }
            } else {
                saisie(&[&ip], "une adresse IPv4")
            };
            q(7, niv, "Quelle adresse IP mène l'attaque ?".into(), schema, rep,
              format!("Les échecs viennent tous de {}. La connexion réussie depuis 192.168.10.5 (clé publique, réseau interne) est celle du technicien : elle est légitime.", ip))
        }
        2 => {
            let rep = if qcm_mode {
                qcm(rng, &echecs.to_string(), &[(echecs + 1).to_string(), (echecs - 1).to_string(), (echecs + 2).to_string()])
            } else {
                saisie(&[&echecs.to_string()], "un nombre")
            };
            q(7, niv, "Combien de tentatives de connexion ont échoué dans cet extrait ?".into(), schema, rep,
              format!("On compte les lignes « Failed password » : {}. La ligne « Accepted » n'est pas un échec.", echecs))
        }
        _ => q(7, niv, "Quelle mesure de remédiation est la plus adaptée ?".into(), schema,
               qcm(rng, "Bloquer l'IP (pare-feu / fail2ban), interdire root en SSH et n'utiliser que des clés",
                   &s(&["Débrancher définitivement le serveur", "Supprimer le fichier auth.log", "Changer l'adresse IP du PC du technicien", "Désactiver le pare-feu pour voir d'où vient l'attaque"])),
               "On bloque l'attaquant et on réduit la surface d'attaque : PermitRootLogin no, PasswordAuthentication no (clés uniquement), fail2ban. Les journaux sont des preuves : on ne les supprime jamais.".into()),
    }
}

fn g_log_web(rng: &mut Rng, niv: usize) -> Question {
    let ip = ip_attaquant(rng);
    let types = rng.range(0, 3);
    let (lignes, bon, expl): (Vec<String>, &str, &str) = match types {
        0 => (vec![
            format!("{} - - [12/Dec/2026:10:02:11] \"GET /index.php HTTP/1.1\" 200", ip),
            format!("{} - - [12/Dec/2026:10:02:15] \"GET /login.php?user=admin'%20OR%20'1'='1&pass=x HTTP/1.1\" 200", ip),
            format!("{} - - [12/Dec/2026:10:02:19] \"GET /produits.php?id=4%20UNION%20SELECT%20login,password%20FROM%20users HTTP/1.1\" 200", ip),
        ], "Injection SQL", "Les paramètres contiennent du code SQL (' OR '1'='1, UNION SELECT) : l'attaquant tente de manipuler la base de données. Parade : requêtes préparées, filtrage des entrées, pare-feu applicatif (WAF)."),
        1 => (vec![
            format!("{} - - [12/Dec/2026:10:05:01] \"GET /docs/view.php?file=rapport.pdf HTTP/1.1\" 200", ip),
            format!("{} - - [12/Dec/2026:10:05:07] \"GET /docs/view.php?file=../../../../etc/passwd HTTP/1.1\" 200", ip),
            format!("{} - - [12/Dec/2026:10:05:12] \"GET /docs/view.php?file=../../../../etc/shadow HTTP/1.1\" 403", ip),
        ], "Traversée de répertoires (path traversal)", "Les « ../ » répétés servent à remonter dans l'arborescence pour lire des fichiers système (/etc/passwd). Parade : n'accepter que des noms de fichiers autorisés."),
        _ => (vec![
            format!("FW DENY TCP {}:51200 -> 192.168.10.1:21", ip),
            format!("FW DENY TCP {}:51201 -> 192.168.10.1:22", ip),
            format!("FW DENY TCP {}:51202 -> 192.168.10.1:23", ip),
            format!("FW DENY TCP {}:51203 -> 192.168.10.1:25", ip),
            format!("FW DENY TCP {}:51204 -> 192.168.10.1:80", ip),
            format!("FW DENY TCP {}:51205 -> 192.168.10.1:443", ip),
            format!("FW DENY TCP {}:51206 -> 192.168.10.1:3389", ip),
        ], "Scan de ports (reconnaissance)", "Une même source essaie à la suite de nombreux ports d'une même cible : c'est une phase de reconnaissance (type nmap) pour trouver des services ouverts."),
    };
    let faux = s(&["Injection SQL", "Traversée de répertoires (path traversal)", "Scan de ports (reconnaissance)", "Attaque par force brute", "Déni de service (DDoS)"]);
    q(7, niv, "Quelle activité malveillante ce journal montre-t-il ?".into(),
      Schema::Texte { titre: if types == 2 { "Journal du pare-feu".into() } else { "Journal du serveur web (access.log)".into() }, lignes },
      qcm(rng, bon, &faux), expl.into())
}

const TICKETS: [(&str, &str); 10] = [
    ("Le serveur de fichiers est chiffré par un rançongiciel : toute l'entreprise est à l'arrêt.", "P1 — Critique"),
    ("Le site de vente en ligne est inaccessible un jour de soldes.", "P1 — Critique"),
    ("Des comptes administrateurs inconnus apparaissent sur le contrôleur de domaine.", "P1 — Critique"),
    ("La messagerie ne fonctionne plus pour tout le service comptabilité.", "P2 — Haute"),
    ("Un antivirus signale un logiciel malveillant mis en quarantaine sur un poste.", "P2 — Haute"),
    ("Le Wi-Fi invités est coupé dans le hall d'accueil.", "P3 — Moyenne"),
    ("Un utilisateur signale un e-mail suspect, sans avoir cliqué sur le lien.", "P3 — Moyenne"),
    ("Une imprimante d'étage demande une mise à jour de son micrologiciel.", "P4 — Basse"),
    ("Un utilisateur demande l'installation d'un nouveau fond d'écran.", "P4 — Basse"),
    ("Un salarié demande un deuxième écran pour son poste.", "P4 — Basse"),
];

fn g_ticket(rng: &mut Rng, niv: usize) -> Question {
    let (t, bon) = *rng.pick(&TICKETS);
    q(7, niv, format!("Ticket reçu : « {} »\n\nQuelle criticité lui attribuer ?", t), Schema::Aucun,
      qcm(rng, bon, &s(&["P1 — Critique", "P2 — Haute", "P3 — Moyenne", "P4 — Basse"])),
      format!("Réponse : {}. La criticité dépend de l'impact (nombre de personnes, activité bloquée, données menacées) et de l'urgence. Un incident de sécurité actif ou un arrêt général est P1 ; une gêne individuelle sans risque est P4.", bon))
}

// ---------------------------------------------------------------------------
// Choix d'une question
// ---------------------------------------------------------------------------
type Gen = Box<dyn Fn(&mut Rng) -> Option<Question>>;

fn generateurs(d: usize, niv: usize, classe: u8, qm: bool) -> Vec<Gen> {
    let mut g: Vec<Gen> = vec![];
    macro_rules! add {
        ($e:expr) => {
            g.push(Box::new($e))
        };
    }
    match d {
        0 => {
            if niv <= 2 { add!(move |r: &mut Rng| Some(g_mdp_robuste(r, niv))); }
            if (2..=4).contains(&niv) { add!(move |r: &mut Rng| Some(g_comparer_force(r, niv))); }
            if niv >= 3 && classe >= 1 { add!(move |r: &mut Rng| Some(g_combinaisons(r, niv, classe))); }
            if niv == 3 && classe == 0 { add!(move |r: &mut Rng| Some(g_combinaisons(r, niv, classe))); }
            if niv >= 5 && classe >= 1 { add!(move |r: &mut Rng| Some(g_entropie(r, niv, qm || classe == 1))); }
        }
        1 => {
            add!(move |r: &mut Rng| g_attaque(r, niv, classe));
        }
        2 => {
            if niv <= 3 { add!(move |r: &mut Rng| Some(g_url_officielle(r, niv))); }
            if niv >= 2 { add!(move |r: &mut Rng| Some(g_mail(r, niv, qm))); }
            if niv >= 3 { add!(move |r: &mut Rng| Some(g_url_domaine(r, niv, qm))); }
        }
        3 => {
            if niv <= 3 { add!(move |r: &mut Rng| Some(g_donnee_perso(r, niv))); }
            if niv >= 2 { add!(move |r: &mut Rng| Some(g_acteur(r, niv))); }
        }
        4 => {
            if niv <= 3 { add!(move |r: &mut Rng| Some(g_cesar(r, niv, qm, classe))); }
            if niv <= 2 { add!(move |r: &mut Rng| Some(g_lettre_dicp(r, niv))); }
            if (2..=4).contains(&niv) { add!(move |r: &mut Rng| Some(g_dicp(r, niv))); }
            if niv >= 4 && classe >= 1 { add!(move |r: &mut Rng| Some(g_cles(r, niv))); }
        }
        5 => {
            add!(move |r: &mut Rng| Some(g_port(r, niv, qm, classe)));
            if niv >= 2 { add!(move |r: &mut Rng| Some(g_securise(r, niv))); }
        }
        6 => {
            add!(move |r: &mut Rng| Some(g_parefeu(r, niv, qm)));
            if niv >= 3 { add!(move |r: &mut Rng| Some(g_regle_manquante(r, niv))); }
            if niv >= 4 && classe >= 2 { add!(move |r: &mut Rng| Some(g_acl(r, niv))); }
            if niv >= 5 && classe >= 2 { add!(move |r: &mut Rng| Some(g_wildcard(r, niv, qm))); }
        }
        _ => {
            add!(move |r: &mut Rng| Some(g_log_ssh(r, niv, qm)));
            if niv >= 2 { add!(move |r: &mut Rng| Some(g_ticket(r, niv))); }
            if niv >= 3 { add!(move |r: &mut Rng| Some(g_log_web(r, niv))); }
        }
    }
    g
}

/// Tire une question de la compétence `d`, au niveau `niv` (1..=5), pour la classe donnée.
/// `deja` : énoncés déjà posés dans la session (pour éviter les répétitions).
pub fn generer(rng: &mut Rng, d: usize, niv: usize, classe: u8, deja: &[String]) -> Question {
    let mut derniere = None;
    for _ in 0..15 {
        // En Seconde, la plupart des questions sont des QCM ; ensuite de plus en plus de saisies.
        let p_qcm = match classe { 0 => 0.8, 1 => 0.45, _ => 0.3 };
        let qm = rng.chance(p_qcm) || niv <= 1;
        let gens = generateurs(d, niv, classe, qm);
        let nb_banque = BANQUE[d].iter().filter(|i| i.n as usize == niv && i.c <= classe).count();
        let total = gens.len() + if nb_banque > 0 { 1 + nb_banque / 3 } else { 0 };
        let k = rng.range(0, total.max(1));
        let cand = if k < gens.len() { gens[k](rng) } else { depuis_banque(rng, d, niv, classe) };
        let cand = cand.or_else(|| depuis_banque(rng, d, niv, classe)).or_else(|| {
            // repli : niveau voisin
            (1..=NB_NIVEAUX).rev().filter(|n| *n <= niv).find_map(|n| depuis_banque(rng, d, n, classe))
        });
        if let Some(mut c) = cand {
            c.niveau = niv;
            if !deja.contains(&c.enonce) {
                return c;
            }
            derniere = Some(c);
        }
    }
    derniere.unwrap_or_else(|| {
        let mut c = g_mdp_robuste(rng, niv);
        c.domaine = d;
        c
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toutes_les_combinaisons_produisent_une_question() {
        let mut rng = Rng::graine(42);
        for classe in 0..3u8 {
            for d in domaines_de(classe) {
                for niv in 1..=NB_NIVEAUX {
                    for _ in 0..60 {
                        let q = generer(&mut rng, d, niv, classe, &[]);
                        assert_eq!(q.domaine, d, "domaine {} niv {} classe {}", d, niv, classe);
                        match &q.rep {
                            Rep::Qcm { choix, bonne } => {
                                assert!(choix.len() >= 2, "{:?}", q.enonce);
                                assert!(*bonne < choix.len());
                                let mut c = choix.clone();
                                c.sort();
                                c.dedup();
                                assert_eq!(c.len(), choix.len(), "doublon dans {:?}", choix);
                            }
                            Rep::Saisie { attendues, .. } => {
                                assert!(!attendues.is_empty());
                                let qq = q.clone();
                                assert!(verifier_saisie(&qq, &attendues[0]));
                            }
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn seconde_surtout_qcm() {
        let mut rng = Rng::graine(7);
        let mut n = 0;
        let mut qcm = 0;
        for d in domaines_de(0) {
            for niv in 1..=5 {
                for _ in 0..20 {
                    n += 1;
                    if generer(&mut rng, d, niv, 0, &[]).est_qcm() {
                        qcm += 1;
                    }
                }
            }
        }
        assert!(qcm as f64 / n as f64 > 0.75, "{}/{}", qcm, n);
    }

    #[test]
    fn domaine_reel() {
        assert_eq!(domaine_enregistre("https://www.ameli.fr.secure-login.net/x"), "secure-login.net");
        assert_eq!(domaine_enregistre("https://impots.gouv.fr@verif-client.com/impots.gouv.fr/login"), "verif-client.com");
        assert_eq!(domaine_enregistre("https://www.impots.gouv.fr/connexion"), "impots.gouv.fr");
        assert_eq!(domaine_enregistre("https://ameli.fr-account-update.info/espace"), "fr-account-update.info");
    }

    #[test]
    fn cesar_ok() {
        assert_eq!(cesar("ZEBRE", 3), "CHEUH");
        assert_eq!(cesar(&cesar("RESEAU", 5), -5), "RESEAU");
    }

    #[test]
    fn premiere_regle() {
        let regles = vec![
            Regle { src: Sel::Lan, dst: Sel::Dmz, svc: Some(("TCP", 22)), ok: false },
            Regle { src: Sel::PcAdmin, dst: Sel::Dmz, svc: Some(("TCP", 22)), ok: true },
            Regle { src: Sel::Tout, dst: Sel::Tout, svc: None, ok: false },
        ];
        assert_eq!(evaluer(&regles, Ep::PcAdmin, Ep::Web, "TCP", 22), 0);
        assert_eq!(evaluer(&regles, Ep::Ext, Ep::Web, "TCP", 443), 2);
    }
}
