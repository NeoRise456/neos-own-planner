//! Finds the ordinary installer to carry, and copies the app's own fonts next to the page.
use std::{env, fs, path::Path};

const FONTS: [(&str, &str); 2] = [
    ("DepartureMono-Regular.woff2", "../desktop/src/assets/fonts/DepartureMono-Regular.woff2"),
    ("Figtree.woff2", "../desktop/node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2"),
];

fn main() {
    let conf = fs::read_to_string("../desktop/src-tauri/tauri.conf.json").expect("the desktop app's settings");
    let conf: serde_json::Value = serde_json::from_str(&conf).expect("valid JSON");
    let text = |key: &str| conf[key].as_str().unwrap_or_else(|| panic!("{key} in tauri.conf.json")).to_owned();

    // SETUP_PRODUCT and SETUP_PAYLOAD are for trying it without touching the installed app.
    let product = env::var("SETUP_PRODUCT").unwrap_or_else(|_| text("productName"));
    let version = text("version");
    let payload = env::var("SETUP_PAYLOAD").unwrap_or_else(|_| {
        format!("../desktop/src-tauri/target/release/bundle/nsis/{product}_{version}_x64-setup.exe")
    });
    let payload = fs::canonicalize(&payload)
        .unwrap_or_else(|_| panic!("{payload} doesn't exist: build the desktop app first (pnpm build:setup does both)"));

    println!("cargo:rustc-env=SETUP_PRODUCT={product}");
    println!("cargo:rustc-env=SETUP_VERSION={version}");
    println!("cargo:rustc-env=SETUP_PAYLOAD={}", payload.display());
    for name in ["SETUP_PRODUCT", "SETUP_PAYLOAD"] {
        println!("cargo:rerun-if-env-changed={name}");
    }
    println!("cargo:rerun-if-changed={}", payload.display());
    println!("cargo:rerun-if-changed=../desktop/src-tauri/tauri.conf.json");
    println!("cargo:rerun-if-changed=ui");

    fs::create_dir_all("ui/fonts").expect("ui/fonts");
    for (name, from) in FONTS {
        let to = Path::new("ui/fonts").join(name);
        if !to.exists() {
            fs::copy(from, &to).unwrap_or_else(|e| panic!("{from}: {e} (run pnpm install)"));
        }
    }
    tauri_build::build()
}
