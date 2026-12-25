#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
mod fenetre;

fn main() {
    #[cfg(windows)]
    fenetre::lancer();
    #[cfg(not(windows))]
    println!("Ce logiciel est la version Windows. Pour Linux, utilise coche-ffmpeg.py.");
}
