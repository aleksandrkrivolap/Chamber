use std::{env, fs, path::Path};
fn main() {
    let dist = Path::new("../client/dist-live");
    println!("cargo:rerun-if-changed={}", dist.display());
    let mut code =
        String::from("fn asset(path:&str)->Option<(&'static str,&'static [u8])>{match path{\n");
    if dist.join("index.html").exists() {
        let mut files = vec![
            ("/index.html".to_owned(), dist.join("index.html")),
            (
                "/environment-three.js".into(),
                Path::new("../client/node_modules/three/build/three.module.min.js").to_owned(),
            ),
            (
                "/models/AgentPrefab01.glb".into(),
                Path::new("../client/public/models/AgentPrefab01.glb").to_owned(),
            ),
        ];
        for entry in fs::read_dir(dist.join("assets")).unwrap() {
            let path = entry.unwrap().path();
            if !path.is_file() || path.is_symlink() {
                continue;
            }
            let Some((name, ext)) = path
                .file_name()
                .and_then(|n| n.to_str())
                .and_then(|n| n.rsplit_once('.'))
            else {
                continue;
            };
            let names: &[&str] = match ext {
                "js" => &[
                    "BufferGeometryUtils",
                    "client",
                    "index",
                    "main",
                    "three.module",
                ],
                "css" => &["client", "index"],
                "svg" => &["favicon"],
                "woff" | "woff2" => &[
                    "barlow-condensed-latin-700-normal",
                    "barlow-latin-700-normal",
                    "yellowtail-latin-400-normal",
                ],
                _ => continue,
            };
            if names.iter().any(|prefix| {
                name.strip_prefix(prefix)
                    .and_then(|n| n.strip_prefix('-'))
                    .is_some_and(|hash| {
                        hash.len() == 8
                            && hash
                                .bytes()
                                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
                    })
            }) {
                files.push((format!("/assets/{name}.{ext}"), path));
            }
        }
        files.sort();
        for (url, path) in files {
            assert!(!path.is_symlink());
            if path.starts_with(dist) {
                assert!(path
                    .canonicalize()
                    .unwrap()
                    .starts_with(dist.canonicalize().unwrap()));
            }
            let mime = match path.extension().unwrap().to_str().unwrap() {
                "html" => "text/html; charset=utf-8",
                "js" => "text/javascript",
                "css" => "text/css",
                "svg" => "image/svg+xml",
                "woff2" => "font/woff2",
                "glb" => "model/gltf-binary",
                _ => "application/octet-stream",
            };
            println!("cargo:rerun-if-changed={}", path.display());
            code += &format!(
                "{url:?}=>Some(({mime:?},include_bytes!({:?}))),\n",
                path.canonicalize().unwrap()
            );
        }
    }
    code += "_=>None}}";
    fs::write(
        Path::new(&env::var_os("OUT_DIR").unwrap()).join("assets.rs"),
        code,
    )
    .unwrap();
}
