# CyberNAS – découverte de la cybersécurité (bac pro CIEL)

Jeu pédagogique en Rust (eframe/egui) avec une progression façon PIX : 8 compétences × 5 niveaux, des questions adaptées à la Seconde, à la Première et à la Terminale, et un cours intégré. Chaque question a un bouton « Aide x.y » qui ouvre la bonne section du cours.

## Compilation
- Linux : `cargo build --release`
- Windows (depuis Linux, avec MinGW) : `cargo build --release --target x86_64-pc-windows-gnu`

## Fichiers
- `src/quiz.rs` : banque de QCM et générateurs aléatoires
- `src/cours.rs` : cours et mots-clés qui relient chaque question à sa section
- `src/main.rs` : interface, profils, espace professeur (code CIEL), export CSV

## Comptes
Un fichier par élève dans `comptes/` (pseudo + empreinte SHA-256 du mot de passe), avec un code de contrôle qui détecte une modification faite à la main. À installer de préférence sur un partage réseau (NAS) d'où les élèves lancent `CyberNAS.exe`.
