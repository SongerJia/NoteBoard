fn main() {
    // 发布流水线会注入构建版本与桌面更新公钥；变化时需要重新编译以生效
    println!("cargo:rerun-if-env-changed=NOTEBOARD_BUILD_VERSION");
    println!("cargo:rerun-if-env-changed=NOTEBOARD_UPDATE_PUBLIC_KEY");
    tauri_build::build()
}