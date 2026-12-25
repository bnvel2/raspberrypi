//! Essai sans fenêtre : lit une demande JSON, affiche les commandes et, avec "lancer", les exécute.
use coche::{catalogue::*, moteur::*, outils::*};
use serde_json::{json, Value};
use std::path::Path;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let o = installer(|_| {}).expect("installation");
    let mut caps = capacites(&o);
    let demandes: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(&a[1]).unwrap()).unwrap();
    let mut res = vec![];
    for d in demandes {
        caps.hw = d["hw"].as_str().map(String::from);
        caps.hw_hevc = caps.hw.is_some();
        res.push(match traiter(&o, &caps, &d) {
            Ok(v) => v,
            Err(e) => json!({ "nom": d["nom"], "erreur": e }),
        });
        eprintln!("{} {}", d["nom"], res.last().unwrap()["erreur"]);
    }
    std::fs::write(&a[2], serde_json::to_string_pretty(&res).unwrap()).unwrap();
}

fn traiter(o: &Outils, caps: &Caps, d: &Value) -> Result<Value, String> {
    let mut ss = vec![];
    for s in d["sources"].as_array().unwrap() {
        ss.push(sonder(o, s.as_str().unwrap())?);
    }
    let etat: Etat = d["etat"].as_object().unwrap().clone();
    let bandes = if etat.contains_key("bandes_auto") { detecter_bandes(o, &ss[0]) } else { None };
    let ex = Expert {
        filtres: d["filtres"].as_object().map(|m| m.iter().map(|(k, v)| (k.clone(), v.as_str().unwrap().into())).collect()).unwrap_or_default(),
        venc: d["venc"].as_str().map(String::from),
        aenc: d["aenc"].as_str().map(String::from),
        libre: d["libre"].as_str().map(|x| decouper_ligne(x)).transpose()?.unwrap_or_default(),
    };
    let tmp = Path::new(d["tmp"].as_str().unwrap());
    std::fs::create_dir_all(tmp).map_err(|e| e.to_string())?;
    let apercu = match d["apercu"].as_str() {
        Some("image") => Apercu::Image,
        Some("extrait") => Apercu::Extrait,
        _ => Apercu::Non,
    };
    let t = construire(&Demande { sources: &ss, etat: &etat, caps, tmp, dossier: d["dossier"].as_str(), apercu, bandes, expert: &ex, instant: d["instant"].as_f64() })?;
    let mut r = json!({ "nom": d["nom"], "sortie": t.sortie, "notes": t.notes, "commande": commande(&t, &o.ffmpeg.to_string_lossy()),
        "etapes": t.etapes.iter().map(|e| json!([e.titre, e.args, e.duree])).collect::<Vec<_>>() });
    if d["lancer"] == true {
        if apercu == Apercu::Image {
            let i = image_apercu(o, &t, &|| false).ok_or("aperçu impossible")?;
            r["image"] = json!([i.width(), i.height()]);
            return Ok(r);
        }
        preparer(o, &t, true)?;
        for e in &t.etapes {
            let fait = executer(o, e, tmp, &e.titre, etat.contains_key("doux"), &Controle::default(), &|_, _| {});
            if let Err(x) = fait {
                nettoyer(&t);
                return Err(x);
            }
        }
    }
    Ok(r)
}
