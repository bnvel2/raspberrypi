//! Test de présence par ping.
//!
//! On appelle la commande `ping` du système : elle fonctionne sans droits
//! administrateur, contrairement à l'ouverture d'un socket ICMP brut.
//! La réponse est reconnue par la présence de « ttl= » (insensible à la casse
//! et identique quelle que soit la langue du système).

use std::net::Ipv4Addr;
use std::process::{Command, Stdio};

/// Temps de réponse en millisecondes, ou `None` si la machine ne répond pas.
pub fn mesurer(ip: Ipv4Addr, delai_ms: u64) -> Option<f32> {
    let ip_texte = ip.to_string();
    let mut cmd = Command::new("ping");

    #[cfg(windows)]
    cmd.args(["-n", "1", "-w", &delai_ms.to_string(), &ip_texte]);

    #[cfg(not(windows))]
    {
        // Sous Linux/macOS le délai de `-W` est en secondes (arrondi au supérieur).
        let secondes = delai_ms.div_ceil(1000).max(1);
        cmd.args(["-c", "1", "-W", &secondes.to_string(), &ip_texte]);
    }

    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    // LC_ALL=C : la sortie reste lisible par le programme quelle que soit la langue.
    cmd.env("LC_ALL", "C");
    let sortie = cmd.output().ok()?;
    let texte = String::from_utf8_lossy(&sortie.stdout);
    contient_reponse(&texte).then(|| temps_ms(&texte).unwrap_or(0.0))
}

/// Lit « time=0.35 ms », « temps=12 ms » ou « temps<1ms ».
fn temps_ms(texte: &str) -> Option<f32> {
    let ligne = texte.lines().find(|l| contient_reponse(l))?;
    let bas = ligne.to_ascii_lowercase();
    let debut = ["time=", "time<", "temps=", "temps<"]
        .iter()
        .find_map(|m| bas.find(m).map(|i| i + m.len()))?;
    let nombre: String = bas[debut..]
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    nombre.parse().ok()
}

fn contient_reponse(texte: &str) -> bool {
    texte.to_ascii_lowercase().contains("ttl=")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconnait_une_reponse_windows_francais() {
        assert!(contient_reponse(
            "Réponse de 192.168.1.1 : octets=32 temps<1ms TTL=64"
        ));
    }

    #[test]
    fn reconnait_une_reponse_linux() {
        assert!(contient_reponse(
            "64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=0.3 ms"
        ));
    }

    #[test]
    fn lit_le_temps_de_reponse() {
        assert_eq!(
            temps_ms("64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=0.35 ms"),
            Some(0.35)
        );
        assert_eq!(
            temps_ms("Réponse de 192.168.1.1 : octets=32 temps<1ms TTL=64"),
            Some(1.0)
        );
        assert_eq!(temps_ms("Request timed out."), None);
    }

    #[test]
    fn rejette_hote_inaccessible() {
        // Windows renvoie code 0 même pour cette ligne : seul « TTL= » fait foi.
        assert!(!contient_reponse(
            "Réponse de 192.168.1.5 : Impossible de joindre l'hôte de destination."
        ));
        assert!(!contient_reponse("Request timed out."));
    }
}
