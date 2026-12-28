#[cfg(target_os = "macos")]
use std::env;
#[cfg(target_os = "macos")]
use std::fs;
#[cfg(target_os = "macos")]
use std::path::PathBuf;
#[cfg(target_os = "macos")]
use std::process::Command;

fn main() {
    println!("cargo:rustc-check-cfg=cfg(cohere_metal_enabled)");

    // Inject build date as environment variable
    let build_date = chrono::Local::now().format("%Y-%m-%d").to_string();
    println!("cargo:rustc-env=BUILD_DATE={}", build_date);

    tauri_build::build();

    // Compile native status overlay for Windows
    #[cfg(target_os = "windows")]
    {
        let mut build = cc::Build::new();
        build
            .cpp(true)
            // Keep the overlay CRT aligned with Sherpa static prebuilt libs on Windows.
            .static_crt(true)
            .include("native")
            .file("native/status_overlay_win.cpp");
        build.compile("status_overlay");

        println!("cargo:rustc-link-lib=user32");
        println!("cargo:rustc-link-lib=gdi32");
        println!("cargo:rustc-link-lib=gdiplus");
    }

    // Compile native status overlay for macOS
    #[cfg(target_os = "macos")]
    {
        compile_macos_swift_overlay();
        compile_macos_cohere_metal();

        println!("cargo:rustc-link-lib=framework=ApplicationServices");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=Foundation");
    }

    // Compile native status overlay for Linux
    #[cfg(target_os = "linux")]
    {
        // Use pkg-config to find GTK3
        let gtk = pkg_config::Config::new()
            .atleast_version("3.0")
            .probe("gtk+-3.0")
            .expect("GTK3 is required. Please install libgtk-3-dev");

        let mut build = cc::Build::new();
        build
            .file("native/status_overlay_linux.c")
            .include("native");

        for path in &gtk.include_paths {
            build.include(path);
        }

        build.compile("status_overlay");

        // Link GTK libraries
        for lib in &gtk.libs {
            println!("cargo:rustc-link-lib={}", lib);
        }
        // gtk-layer-shell is loaded at runtime via dlopen (optional dependency).
        println!("cargo:rustc-link-lib=dl");
    }
}

#[cfg(target_os = "macos")]
fn compile_macos_swift_overlay() {
    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR is not set"));
    let sdk_path = command_output(
        Command::new("xcrun").args(["--sdk", "macosx", "--show-sdk-path"]),
        "failed to locate the macOS SDK with xcrun",
    );
    let swiftc_path = command_output(
        Command::new("xcrun").args(["--find", "swiftc"]),
        "failed to locate swiftc with xcrun",
    );
    let target = env::var("TARGET").expect("TARGET is not set");
    let env_deployment_target = env::var("MACOSX_DEPLOYMENT_TARGET").ok();
    let deployment_target =
        resolve_macos_deployment_target(&target, env_deployment_target.as_deref());
    let swift_target = swift_macos_target(&target, &deployment_target);
    let library_path = out_dir.join("libstatus_overlay.a");
    let module_cache_path = out_dir.join("swift-module-cache");

    println!("cargo:rerun-if-env-changed=MACOSX_DEPLOYMENT_TARGET");
    println!("cargo:rerun-if-changed=native/status_overlay_macos.swift");
    println!("cargo:rerun-if-changed=native/ax_context_macos.swift");
    println!("cargo:rerun-if-changed=native/permission_guide_macos.swift");
    println!("cargo:rustc-link-search=native={}", out_dir.display());
    println!(
        "cargo:rustc-link-search=native={}",
        swift_runtime_library_dir(swiftc_path.trim()).display()
    );
    println!("cargo:rustc-link-lib=static=status_overlay");

    let status = Command::new("xcrun")
        .arg("swiftc")
        .args([
            "-parse-as-library",
            "-emit-library",
            "-static",
            "-O",
            "-module-name",
            "StatusOverlayMacOS",
            "-target",
            &swift_target,
            "-sdk",
            sdk_path.trim(),
            "-module-cache-path",
            module_cache_path
                .to_str()
                .expect("module cache path was not valid UTF-8"),
            "-Xcc",
            &format!(
                "-fmodules-cache-path={}",
                module_cache_path
                    .to_str()
                    .expect("module cache path was not valid UTF-8")
            ),
            "-o",
        ])
        .arg(&library_path)
        .arg("native/status_overlay_macos.swift")
        .arg("native/ax_context_macos.swift")
        .arg("native/permission_guide_macos.swift")
        .status()
        .expect("failed to invoke swiftc for native macOS status overlay");

    if !status.success() {
        panic!("swiftc failed while compiling native macOS status overlay");
    }
}

#[cfg(target_os = "macos")]
fn compile_macos_cohere_metal() {
    let target = env::var("TARGET").expect("TARGET is not set");
    if !target.starts_with("aarch64-") {
        return;
    }

    let sdk_version = command_output(
        Command::new("xcrun").args(["--sdk", "macosx", "--show-sdk-version"]),
        "failed to query macOS SDK version with xcrun",
    );
    let major_version = sdk_version
        .trim()
        .split('.')
        .next()
        .and_then(|part| part.parse::<u32>().ok())
        .unwrap_or(0);
    if major_version < 26 {
        // Metal 4 tensor ops require macOS 26 SDK (Xcode 26+); skip on older CI SDKs.
        return;
    }

    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR is not set"));
    let sdk_path = command_output(
        Command::new("xcrun").args(["--sdk", "macosx", "--show-sdk-path"]),
        "failed to locate the macOS SDK with xcrun",
    );
    let module_cache_path = out_dir.join("swift-module-cache");
    let cohere_dir = PathBuf::from("native/cohere_metal");

    // Embed .metal kernel sources into a tiny C archive so Metal shaders work identically
    // across `cargo test`, `tauri dev`, and packaged `.app` bundles without Bundle.module lookup.
    let shaders_c_path = out_dir.join("cohere_metal_shaders.c");
    generate_embedded_metal_shaders_c(&cohere_dir, &shaders_c_path);
    cc::Build::new()
        .file(&shaders_c_path)
        .compile("cohere_metal_shaders");

    let mut swift_files: Vec<PathBuf> = fs::read_dir(&cohere_dir)
        .expect("failed to read native/cohere_metal directory")
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.extension().and_then(|e| e.to_str()) == Some("swift"))
        .collect();
    swift_files.sort();
    swift_files.push(PathBuf::from("native/cohere_metal_bridge_macos.swift"));

    for path in &swift_files {
        println!("cargo:rerun-if-changed={}", path.display());
    }

    let library_path = out_dir.join("libcohere_metal.a");
    let mut cmd = Command::new("xcrun");
    cmd.arg("swiftc").args([
        "-parse-as-library",
        "-emit-library",
        "-static",
        "-O",
        "-swift-version",
        "5",
        "-module-name",
        "CohereMetalBridge",
        "-target",
        "arm64-apple-macosx15.0",
        "-sdk",
        sdk_path.trim(),
        "-module-cache-path",
        module_cache_path
            .to_str()
            .expect("module cache path was not valid UTF-8"),
        "-Xcc",
        &format!(
            "-fmodules-cache-path={}",
            module_cache_path
                .to_str()
                .expect("module cache path was not valid UTF-8")
        ),
        "-o",
    ]);
    cmd.arg(&library_path);
    for path in &swift_files {
        cmd.arg(path);
    }

    let status = cmd
        .status()
        .expect("failed to invoke swiftc for CohereMetal bridge");
    if !status.success() {
        panic!("swiftc failed while compiling CohereMetal bridge");
    }

    println!("cargo:rustc-cfg=cohere_metal_enabled");
    println!("cargo:rustc-link-lib=static=cohere_metal");
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
    println!("cargo:rustc-link-lib=framework=Metal");
    println!("cargo:rustc-link-lib=framework=Accelerate");
    println!("cargo:rustc-link-lib=framework=IOKit");
    println!("cargo:rustc-link-lib=framework=CoreML");
    println!("cargo:rustc-link-lib=framework=AVFoundation");
}

#[cfg(target_os = "macos")]
fn generate_embedded_metal_shaders_c(cohere_dir: &PathBuf, out_path: &PathBuf) {
    use std::fmt::Write as _;

    let shaders = [
        ("Kernels", "Kernels.metal", "COHERE_METAL_SHADER_KERNELS"),
        ("Compact", "Compact.metal", "COHERE_METAL_SHADER_COMPACT"),
        (
            "Alignment",
            "Alignment.metal",
            "COHERE_METAL_SHADER_ALIGNMENT",
        ),
    ];

    let mut code = String::from("#include <string.h>\n\n");
    for (_, file_name, symbol) in &shaders {
        let path = cohere_dir.join(file_name);
        println!("cargo:rerun-if-changed={}", path.display());
        let bytes = fs::read(&path)
            .unwrap_or_else(|err| panic!("failed to read {}: {err}", path.display()));
        let _ = writeln!(code, "static const unsigned char {symbol}[] = {{");
        for chunk in bytes.chunks(24) {
            code.push_str("  ");
            for byte in chunk {
                let _ = write!(code, "{byte},");
            }
            code.push('\n');
        }
        code.push_str("  0\n};\n\n");
    }

    code.push_str("const char *cohere_metal_embedded_shader(const char *name) {\n");
    code.push_str("  if (!name) return NULL;\n");
    for (name, _, symbol) in &shaders {
        let _ = writeln!(
            code,
            "  if (strcmp(name, \"{name}\") == 0) return (const char *){symbol};"
        );
    }
    code.push_str("  return NULL;\n}\n");

    let needs_write = fs::read_to_string(out_path)
        .map(|existing| existing != code)
        .unwrap_or(true);
    if needs_write {
        fs::write(out_path, code).expect("failed to write cohere_metal_shaders.c");
    }
}

#[cfg(target_os = "macos")]
fn default_macos_deployment_target(target: &str) -> &'static str {
    if target.starts_with("aarch64-") {
        "11.0"
    } else {
        "10.15"
    }
}

#[cfg(target_os = "macos")]
fn resolve_macos_deployment_target(rust_target: &str, env_target: Option<&str>) -> String {
    let floor = default_macos_deployment_target(rust_target);
    let Some(candidate) = env_target.map(str::trim).filter(|value| !value.is_empty()) else {
        return floor.to_string();
    };
    match (parse_macos_version(candidate), parse_macos_version(floor)) {
        (Some(candidate_ver), Some(floor_ver)) if candidate_ver >= floor_ver => {
            candidate.to_string()
        }
        _ => floor.to_string(),
    }
}

#[cfg(target_os = "macos")]
fn parse_macos_version(version: &str) -> Option<(u32, u32, u32)> {
    let mut parts = version.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = match parts.next() {
        Some(part) => part.parse::<u32>().ok()?,
        None => 0,
    };
    let patch = match parts.next() {
        Some(part) => part.parse::<u32>().ok()?,
        None => 0,
    };
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

#[cfg(target_os = "macos")]
fn swift_macos_target(rust_target: &str, deployment_target: &str) -> String {
    let arch = if rust_target.starts_with("aarch64-") {
        "arm64"
    } else if rust_target.starts_with("x86_64-") {
        "x86_64"
    } else {
        panic!("unsupported macOS target for Swift overlay: {rust_target}");
    };

    format!("{arch}-apple-macosx{deployment_target}")
}

#[cfg(target_os = "macos")]
fn swift_runtime_library_dir(swiftc_path: &str) -> PathBuf {
    PathBuf::from(swiftc_path)
        .parent()
        .and_then(|path| path.parent())
        .expect("swiftc path did not contain a toolchain usr directory")
        .join("lib")
        .join("swift")
        .join("macosx")
}

#[cfg(target_os = "macos")]
fn command_output(command: &mut Command, error_message: &str) -> String {
    let output = command.output().expect(error_message);
    if !output.status.success() {
        panic!("{error_message}");
    }
    String::from_utf8(output.stdout).expect("command output was not valid UTF-8")
}
