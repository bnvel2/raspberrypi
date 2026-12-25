// Ajoute l'icône, le manifeste et les informations de version au .exe.
use std::{env, path::Path, process::Command};
fn main() {
    println!("cargo:rerun-if-changed=ressources");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let sortie = Path::new(&env::var("OUT_DIR").unwrap()).join("coche.o");
    let r = Command::new("x86_64-w64-mingw32-windres").args(["-I", "ressources", "ressources/coche.rc", "-O", "coff", "-o"]).arg(&sortie).status();
    assert!(r.is_ok_and(|s| s.success()), "windres a échoué");
    println!("cargo:rustc-link-arg-bin=coche-ffmpeg={}", sortie.display());
}
