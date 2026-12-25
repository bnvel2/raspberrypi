//! Sortie « en direct » au format JSON Lines : une ligne par événement.
//!
//! L'interface graphique lance le moteur avec `--flux` et lit ces lignes au fur et à
//! mesure. Le JSON est écrit à la main : le format est simple et sans dépendance.

use crate::{arp, ports, vulns, Hote};

/// Chaîne JSON entre guillemets, avec échappement des caractères spéciaux.
fn chaine(s: &str) -> String {
    let mut r = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => r.push_str("\\\""),
            '\\' => r.push_str("\\\\"),
            c if c.is_control() => r.push_str(&format!("\\u{:04x}", c as u32)),
            c => r.push(c),
        }
    }
    r.push('"');
    r
}

fn option(s: Option<&str>) -> String {
    s.map(chaine).unwrap_or_else(|| "null".into())
}

fn liste(l: &[&str]) -> String {
    format!(
        "[{}]",
        l.iter().map(|s| chaine(s)).collect::<Vec<_>>().join(",")
    )
}

fn port(p: u16) -> String {
    let f = vulns::fiche(p);
    format!(
        "{{\"port\":{p},\"service\":{},\"risque\":{},\"vulnerabilites\":{},\"solutions\":{}}}",
        chaine(ports::nom_service(p)),
        option(f.map(|f| f.risque.libelle())),
        liste(f.map(|f| f.vulnerabilites).unwrap_or(&[])),
        liste(f.map(|f| f.solutions).unwrap_or(&[])),
    )
}

pub fn debut(total: usize, ports: &[u16]) {
    println!(
        "{{\"type\":\"debut\",\"total\":{total},\"nb_ports\":{}}}",
        ports.len()
    );
}

pub fn hote(h: &Hote) {
    println!("{}", ligne(h));
}

fn ligne(h: &Hote) -> String {
    let (snmp_nom, snmp_desc) = match &h.snmp {
        Some(i) => (i.nom.as_deref(), i.description.as_deref()),
        None => (None, None),
    };
    format!(
        "{{\"type\":\"hote\",\"ip\":\"{}\",\"en_ligne\":{},\"ping_ms\":{},\"nom\":{},\"mac\":{},\"fabricant\":{},\"snmp_nom\":{},\"snmp_description\":{},\"ports\":[{}]}}",
        h.ip,
        h.en_ligne(),
        h.ping.map(|t| t.to_string()).unwrap_or_else(|| "null".into()),
        option(h.nom.as_deref()),
        option(h.mac.as_ref().map(arp::formater).as_deref()),
        option(h.fabricant.as_deref()),
        option(snmp_nom),
        option(snmp_desc),
        h.ports.iter().map(|p| port(*p)).collect::<Vec<_>>().join(","),
    )
}

pub fn fin(en_ligne: usize) {
    println!("{{\"type\":\"fin\",\"en_ligne\":{en_ligne}}}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn echappe_les_textes_venus_du_reseau() {
        assert_eq!(chaine("a\"b\\c\n"), "\"a\\\"b\\\\c\\u000a\"");
        assert_eq!(option(None), "null");
    }

    #[test]
    fn port_connu_et_inconnu() {
        assert!(port(445).contains("\"risque\":\"critique\""));
        assert!(port(12345).contains("\"risque\":null,\"vulnerabilites\":[]"));
    }
}
