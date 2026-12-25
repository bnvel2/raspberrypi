//! Catalogue des cases à cocher, repris tel quel de la version Linux (ressources/options.json).
use serde_json::{Map, Value};
use std::sync::OnceLock;

pub type Reglages = Map<String, Value>;
/// Cases cochées : identifiant -> valeurs des champs.
pub type Etat = Map<String, Value>;

pub struct Champ {
    pub cle: String,
    pub genre: String,
    pub choix: Vec<(Value, String)>,
    pub defaut: Value,
    pub min: f64,
    pub max: f64,
    pub pas: f64,
    pub unite: String,
    pub indice: String,
    pub filtre: String,
}

pub struct Opt {
    pub id: String,
    pub titre: String,
    pub aide: String,
    pub champs: Vec<Champ>,
    pub groupe: Option<String>,
    pub filtres: Vec<String>,
    pub cat: usize,
}

pub struct Recette {
    pub nom: String,
    pub aide: String,
    pub etat: Etat,
}

pub struct Catalogue {
    pub categories: Vec<String>,
    pub options: Vec<Opt>,
    pub recettes: Vec<Recette>,
    pub conversions: Vec<(String, Vec<[String; 3]>)>,
}

fn t(v: &Value) -> String {
    v.as_str().unwrap_or("").to_string()
}

pub fn catalogue() -> &'static Catalogue {
    static C: OnceLock<Catalogue> = OnceLock::new();
    C.get_or_init(|| {
        let d: Value = serde_json::from_str(include_str!("../ressources/options.json")).expect("options.json");
        let liste = |v: &Value| v.as_array().cloned().unwrap_or_default();
        let mut categories = vec![];
        let mut options = vec![];
        for (cat, c) in liste(&d["categories"]).iter().enumerate() {
            categories.push(t(&c["nom"]));
            for o in liste(&c["options"]) {
                options.push(Opt {
                    id: t(&o["id"]),
                    titre: t(&o["titre"]),
                    aide: t(&o["aide"]).replace("Les flèches ▲ ▼ changent", "Les flèches de la liste changent"),
                    groupe: o["groupe"].as_str().map(String::from),
                    filtres: liste(&o["filtres"]).iter().map(t).collect(),
                    cat,
                    champs: liste(&o["champs"])
                        .iter()
                        .map(|c| Champ {
                            cle: t(&c["cle"]),
                            genre: t(&c["type"]),
                            choix: liste(&c["choix"]).iter().map(|x| (x[0].clone(), t(&x[1]))).collect(),
                            defaut: c["defaut"].clone(),
                            min: c["min"].as_f64().unwrap_or(0.0),
                            max: c["max"].as_f64().unwrap_or(0.0),
                            pas: c["pas"].as_f64().unwrap_or(1.0),
                            unite: t(&c["unite"]),
                            indice: t(&c["indice"]),
                            filtre: t(&c["filtre"]),
                        })
                        .collect(),
                });
            }
        }
        Catalogue {
            categories,
            options,
            recettes: liste(&d["recettes"])
                .iter()
                .map(|r| Recette { nom: t(&r[0]), aide: t(&r[1]), etat: r[2].as_object().cloned().unwrap_or_default() })
                .collect(),
            conversions: liste(&d["conversions"])
                .iter()
                .map(|c| (t(&c[0]), liste(&c[1]).iter().map(|x| [t(&x[0]), t(&x[1]), t(&x[2])]).collect()))
                .collect(),
        }
    })
}

pub fn option(id: &str) -> Option<&'static Opt> {
    catalogue().options.iter().find(|o| o.id == id)
}

pub fn defauts(id: &str) -> Reglages {
    option(id).map(|o| o.champs.iter().map(|c| (c.cle.clone(), c.defaut.clone())).collect()).unwrap_or_default()
}

/// Valeurs par défaut complétées par celles données.
pub fn completer(id: &str, v: &Value) -> Reglages {
    let mut r = defauts(id);
    if let Some(m) = v.as_object() {
        for (k, x) in m {
            if r.contains_key(k) {
                r.insert(k.clone(), x.clone());
            }
        }
    }
    r
}

/// Bouton de l'onglet « Convertir » -> case à cocher et réglages.
pub fn etat_conversion(cle: &str) -> (String, Value) {
    if ["gif", "images", "planche"].contains(&cle) {
        (cle.into(), serde_json::json!({}))
    } else if cle.contains('_') {
        ("format".into(), serde_json::json!({ "v": cle }))
    } else {
        ("audio_seul".into(), serde_json::json!({ "v": cle }))
    }
}
