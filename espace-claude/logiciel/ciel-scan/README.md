# ciel-scan : scanner réseau pédagogique en Rust

## Version 3 pour Linux : interface graphique

La version 3 ajoute une interface graphique (`interface/interface.py`, Python 3 et GTK 3) au moteur
en Rust. Installation avec icône sur le bureau et dans le menu :

```bash
bash installer-ciel-scan.sh                 # sans sudo
bash installer-ciel-scan.sh --desinstaller
```

- réseau de ce PC détecté automatiquement, plage ou adresse libre ;
- machines affichées en direct : nom, fabricant, MAC, temps de réponse, ports, niveau de risque ;
- fiche de chaque machine : vulnérabilités possibles et solutions, port par port ;
- actions : page web, SSH, dossiers partagés, réveil Wake-on-LAN, copie IP ou MAC ;
- tri, filtre, adresses sans réponse, export CSV ;
- mode clair, sombre ou automatique (thème du système), mémorisé.

L'interface lance le moteur avec `--flux`, qui écrit une ligne JSON par machine (`src/flux.rs`).
La base des fabricants vient de l'IEEE, via le paquet npm `oui-data` (licence BSD-2-Clause).

Pour reconstruire l'installateur : compiler le moteur (`cargo build --release`), puis lancer
`interface/construire-installateur.sh`.

## Version 2 pour Windows : ligne de commande

La version 2 (`ciel-scanv2.exe`) ajoute le tableau des vulnérabilités et des solutions
pour chaque port ouvert. L'ancienne version reste disponible sous le nom `ciel-scan.exe`.

Petit scanner réseau écrit **de zéro** pour le bac pro CIEL, à partir des protocoles publics
(ICMP, ARP, TCP, DNS, SNMP, SMB, Wake-on-LAN). Il ne reprend aucun code ni aucun fichier
de données d'Advanced IP Scanner ou d'un autre logiciel : il reproduit seulement le
*principe* de fonctionnement étudié en cours.

> **À n'utiliser que sur un réseau dont vous avez l'autorisation.** Par défaut, le programme
> refuse les adresses publiques (voir « Garde-fous »).

## Ce que fait le programme

| Fonction | Commande / option | Technique |
| --- | --- | --- |
| Détecter les machines | `scan <cible>` | `ping` du système + tentative de connexion TCP |
| Ports ouverts | `--ports` | connexion TCP complète, port par port |
| Vulnérabilités et solutions | automatique (`--sans-vulns` pour masquer) | tableau par port ouvert : risque, failles connues (CVE), solutions |
| Nom de la machine | automatique | DNS inverse |
| Adresse MAC | automatique | ARP (Windows : `SendARP` ; Linux : cache ARP du noyau) |
| Fabricant | `--oui` | 3 premiers octets de la MAC (OUI) |
| Équipements SNMP | `--snmp [communauté]` | SNMP v2c GET de `sysName` et `sysDescr` |
| Dossiers partagés | `--partages` | `NetShareEnum` (Windows uniquement) |
| Réveil à distance | `wol <mac>` | paquet magique en diffusion UDP (port 9) |
| Export | `--csv fichier.csv` | CSV séparé par « ; », lisible par Excel |

**Volontairement absent :** l'extinction à distance de machines, le pilotage Radmin et toute
tentative de deviner des mots de passe SNMP (la communauté est celle que vous indiquez).

## Compiler

### Sous Windows (recommandé)

1. Installer Rust depuis <https://rustup.rs> (il demande aussi les « Build Tools » de Visual Studio).
2. Dans le dossier du projet :

```powershell
cargo build --release
```

Le programme est produit dans `target\release\ciel-scan.exe`. Un seul fichier, sans installation.

### Avec GitHub (sans installer Rust)

Le fichier `.github/workflows/windows.yml` fait compiler et tester le programme sur une machine
Windows de GitHub. Placez le projet dans un dépôt GitHub, ouvrez l'onglet **Actions**, lancez
« Construire ciel-scanv2.exe (Windows) », puis téléchargez l'artefact `ciel-scanv2-windows`
(il contient `ciel-scan.exe`). Les 33 tests sont exécutés sous Windows au passage.

### Depuis Linux vers Windows (non testé ici)

```bash
rustup target add x86_64-pc-windows-gnu
sudo apt install gcc-mingw-w64-x86-64
cargo build --release --target x86_64-pc-windows-gnu
```

## Utiliser

**Par double-clic :** le programme pose trois questions (réseau à analyser, ports, export CSV),
lance l'analyse, puis attend Entrée avant de fermer la fenêtre.

**En ligne de commande** (PowerShell ouvert dans le dossier du programme) :

```powershell
# Tout un réseau /24 avec les ports par défaut
.\ciel-scanv2.exe scan 192.168.1.0/24

# Une plage, des ports choisis, SNMP, partages, export, base complète des fabricants
.\ciel-scanv2.exe scan 192.168.1.1-50 --ports 22,80,443,3389 --snmp --partages --csv resultat.csv --oui oui.csv

# Tous les ports de la base des vulnérabilités (bases de données, MQTT, RTSP, Modbus, VNC…)
.\ciel-scanv2.exe scan 192.168.1.0/24 --ports etendu

# Réveiller une machine (adresse de diffusion du réseau en option)
.\ciel-scanv2.exe wol AA:BB:CC:DD:EE:FF --diffusion 192.168.1.255
```

Formes de cible acceptées : `192.168.1.10`, `192.168.1.0/24`, `192.168.1.10-50`,
`192.168.1.10-192.168.1.20`, ou une liste séparée par des virgules. Maximum : 65 536 adresses.

### Tableau des vulnérabilités des ports ouverts

Sous chaque machine, un tableau reprend chaque port ouvert avec quatre colonnes :
**port/service**, **risque** (faible, moyen, élevé, critique), **vulnérabilités connues**
(avec leurs références CVE quand elles existent) et **solutions** pour sécuriser ou fermer
le port. Dans le CSV, les colonnes « Risque max », « Vulnérabilités connues (ports ouverts) »
et « Solutions » sont ajoutées.

La base (`src/vulns.rs`) couvre 29 services : FTP, SSH, Telnet, SMTP, DNS, HTTP/HTTPS, POP3,
IMAP, RPC, NetBIOS, SMB, LDAP, RDP, MySQL, PostgreSQL, SQL Server, Redis, MongoDB,
Elasticsearch, VNC, MQTT, RTSP (caméras), Modbus (automates), impression 9100, Home Assistant…

**Important :** le scanner ne connaît que le numéro du port, pas la version du logiciel.
Une vulnérabilité affichée est donc *possible*, pas *confirmée* : il faut vérifier la version
installée et ses mises à jour sur <https://www.cve.org>.

### Base des fabricants

Le programme n'embarque que 7 exemples. Pour une couverture complète, téléchargez la base
publique de l'IEEE (`oui.csv` ou `oui.txt`, page « Registration Authority » de l'IEEE) ou le
fichier `manuf` de Wireshark, puis passez-le avec `--oui`.

## Garde-fous

- Seules les adresses privées (10/8, 172.16/12, 192.168/16), la boucle locale et le lien local
  sont analysées. Pour une autre adresse, il faut ajouter `--autoriser-public`, ce qui engage
  la responsabilité de l'utilisateur : scanner un réseau sans autorisation peut être un délit
  (articles 323-1 et suivants du Code pénal).
- Les textes reçus du réseau (nom SNMP, etc.) sont protégés dans le CSV contre l'injection de
  formules Excel.

## Limites connues

- L'ARP ne traverse pas les routeurs : la MAC n'est connue que pour les machines du même
  réseau local.
- Un pare-feu qui bloque ping et ports rend une machine invisible.
- Les services sont déduits du **numéro de port** seulement (pas d'analyse des réponses
  comme le fait Nmap).
- Le temps d'un scan dépend du nombre de ports et du délai (`--delai-ms`, 400 par défaut).

## Organisation du code (pour le TP)

| Fichier | Rôle | Notion du programme |
| --- | --- | --- |
| `src/cible.rs` | lecture des cibles, garde-fou | adressage IPv4, CIDR, adresses privées |
| `src/ping.rs` | test de présence | ICMP, réponse reconnue par `TTL=` |
| `src/ports.rs` | scan de ports | connexion TCP, ports bien connus |
| `src/vulns.rs` | vulnérabilités et solutions | risque, CVE, durcissement des services |
| `src/arp.rs` | adresse MAC | ARP, couche 2 |
| `src/oui.rs` | fabricant | OUI, adresse administrée localement |
| `src/snmp.rs` | SNMP v2c | codage BER, OID, MIB-II |
| `src/shares.rs` | partages Windows | SMB, API NetShareEnum |
| `src/wol.rs` | réveil réseau | diffusion UDP, paquet magique de 102 octets |
| `src/main.rs` | ligne de commande, parallélisme | threads, export CSV |

Exercices possibles : ajouter une fiche (port, vulnérabilités, solutions) dans `src/vulns.rs`,
ajouter un port au tableau des noms de services, ajouter l'OID `sysUpTime`
au SNMP, écrire un test pour une nouvelle forme de cible.

## Tests

```bash
cargo test
```

36 tests unitaires couvrent l'analyse des cibles et des ports, le codage SNMP (une requête
construite à la main octet par octet sert de référence), la lecture des bases de fabricants,
le paquet Wake-on-LAN et le cache ARP.

Le dossier `outils/` contient `faux_equipement_snmp.py`, un faux équipement SNMP écrit
indépendamment du code Rust : il vérifie que la requête est bien formée puis répond, ce qui
permet de tester `--snmp` sans matériel.

```bash
sudo python3 -I outils/faux_equipement_snmp.py &     # écoute sur 127.0.0.1:161
./target/release/ciel-scan scan 127.0.0.1 --snmp
```

## État de la validation

- Testé sous Linux : compilation, 36 tests, scan de la boucle locale (port TCP, SNMP, CSV),
  refus des adresses publiques, envoi Wake-on-LAN vérifié par un récepteur.
- Code spécifique à Windows (`SendARP`, `NetShareEnum`, affichage UTF-8 de la console) :
  la vérification de types par le compilateur passe, mais il n'a **pas été exécuté** sur Windows.
  Signalez toute erreur au premier essai.
