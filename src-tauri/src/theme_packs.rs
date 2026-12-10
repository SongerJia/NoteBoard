// 主题包（Theme Pack）目录管理
// 固定目录：<appData>/theme-packs，避免用户每次手动选目录
// 导入时只复制 *.nbtheme.json，覆盖同名文件；格式校验由前端负责

use std::path::{Path, PathBuf};

use crate::app_dirs::app_data_dir;

/// 主题包根目录（不保证存在）
fn theme_pack_root() -> PathBuf {
    app_data_dir().join("theme-packs")
}

/// 返回（并确保存在）主题包目录的绝对路径
#[tauri::command]
pub fn theme_pack_dir() -> Result<String, String> {
    let dir = theme_pack_root();
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建主题包目录失败: {}", error))?;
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
