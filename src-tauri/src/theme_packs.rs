// 主题包（Theme Pack）目录管理
// 固定目录：<appData>/theme-packs，避免用户每次手动选目录
// 内置主题包在首次运行时落盘；导入时只复制 *.nbtheme.json，覆盖同名文件

use std::path::{Path, PathBuf};

use crate::app_dirs::app_data_dir;

/// 随客户端分发内置主题包（编译期嵌入，不额外占资源目录）
const BUNDLED_PACKS: &[(&str, &str)] = &[
    ("zhu-qing.nbtheme.json", include_str!("../../examples/theme-packs/zhu-qing.nbtheme.json")),
    ("xuan.nbtheme.json", include_str!("../../examples/theme-packs/xuan.nbtheme.json")),
    ("mo-yu.nbtheme.json", include_str!("../../examples/theme-packs/mo-yu.nbtheme.json")),
    ("celadon.nbtheme.json", include_str!("../../examples/theme-packs/celadon.nbtheme.json")),
    ("graphite.nbtheme.json", include_str!("../../examples/theme-packs/graphite.nbtheme.json")),
    ("terra.nbtheme.json", include_str!("../../examples/theme-packs/terra.nbtheme.json")),
    ("indigo.nbtheme.json", include_str!("../../examples/theme-packs/indigo.nbtheme.json")),
];

/// 首次落盘标记：存在则不再写入，避免用户删掉内置包后被重新塞回
const SEED_MARKER: &str = ".bundled-seeded";

/// 主题包根目录（不保证存在）
fn theme_pack_root() -> PathBuf {
    app_data_dir().join("theme-packs")
}

/// 首次运行时把内置主题包写入目录（仅一次）
fn seed_bundled_packs(dir: &Path) {
    let marker = dir.join(SEED_MARKER);
    if marker.exists() {
        return;
    }
    for (name, content) in BUNDLED_PACKS {
        let target = dir.join(name);
        if target.exists() {
            continue;
        }
        let _ = std::fs::write(target, content);
    }
    let _ = std::fs::write(marker, "1");
}

/// 返回（并确保存在）主题包目录的绝对路径；首次调用会落盘内置主题包
#[tauri::command]
pub fn theme_pack_dir() -> Result<String, String> {
    let dir = theme_pack_root();
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建主题包目录失败: {}", error))?;
    seed_bundled_packs(&dir);
    Ok(dir.to_string_lossy().to_string())
}

/// 把用户选中的主题包文件复制到主题包目录，返回复制后的路径
#[tauri::command]
pub fn theme_pack_import(paths: Vec<String>) -> Result<Vec<String>, String> {
    let dir = theme_pack_root();
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建主题包目录失败: {}", error))?;

    let mut copied: Vec<String> = Vec::new();
    for raw in paths {
        let source = Path::new(&raw);
        if !source.is_file() {
            continue;
        }
        let Some(name) = source.file_name() else {
            continue;
        };
        let name_text = name.to_string_lossy().to_string();
        if !name_text.to_ascii_lowercase().ends_with(".nbtheme.json") {
            return Err(format!("只支持 .nbtheme.json 文件：{}", name_text));
        }
        let target = dir.join(name);
        std::fs::copy(source, &target)
            .map_err(|error| format!("复制 {} 失败: {}", name_text, error))?;
        copied.push(target.to_string_lossy().to_string());
    }

    if copied.is_empty() {
        return Err("没有可导入的主题包文件".to_string());
    }
    Ok(copied)
}
