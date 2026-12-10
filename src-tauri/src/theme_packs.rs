// 主题包（Theme Pack）目录管理
// 固定目录：<appData>/theme-packs，避免用户每次手动选目录
// 内置主题包首次运行落盘；导入支持“先报冲突、再确认覆盖”

use std::collections::hash_map::DefaultHasher;
use std::collections::BTreeMap;
use std::hash::{Hash, Hasher};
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
    ("morandi.nbtheme.json", include_str!("../../examples/theme-packs/morandi.nbtheme.json")),
    ("editorial.nbtheme.json", include_str!("../../examples/theme-packs/editorial.nbtheme.json")),
];

/// 播种标记：逐行记录“已经播种过的文件名”，只补从未播种过的
const SEED_MARKER: &str = ".bundled-seeded";

#[derive(serde::Serialize)]
pub struct ThemePackImportResult {
    pub copied: Vec<String>,
    pub conflicts: Vec<String>,
}

/// 主题包根目录（不保证存在）
fn theme_pack_root() -> PathBuf {
    app_data_dir().join("theme-packs")
}

fn marker_path(dir: &Path) -> PathBuf {
    dir.join(SEED_MARKER)
}

/// 读取标记：每行「文件名\t内容哈希」；旧格式（纯文件名或 "1"）视为未知哈希
fn read_marker(dir: &Path) -> BTreeMap<String, u64> {
    let raw = std::fs::read_to_string(marker_path(dir)).unwrap_or_default();
    let mut out = BTreeMap::new();
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() || line == "1" {
            continue;
        }
        match line.split_once('\t') {
            Some((name, hash)) => {
                if let Ok(value) = hash.trim().parse::<u64>() {
                    out.insert(name.trim().to_string(), value);
                }
            }
            None => {
                out.insert(line.to_string(), 0);
            }
        }
    }
    out
}

fn content_hash(content: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    content.hash(&mut hasher);
    hasher.finish()
}

/// 增量播种：内置包内容随版本更新（哈希变化即覆盖），但用户删掉的不复活
fn seed_bundled_packs(dir: &Path) {
    let mut marker = read_marker(dir);
    let mut changed = false;

    for (name, content) in BUNDLED_PACKS {
        let hash = content_hash(content);
        let previous = marker.get(*name).copied();
        if previous == Some(hash) {
            continue;
        }
        // 曾播种过但文件已被用户删除：不复活
        if previous.is_some() && !dir.join(name).exists() {
            continue;
        }
        let _ = std::fs::write(dir.join(name), content);
        marker.insert((*name).to_string(), hash);
        changed = true;
    }

    if changed || !marker_path(dir).exists() {
        let body = marker
            .iter()
            .map(|(name, hash)| format!("{}\t{}", name, hash))
            .collect::<Vec<_>>()
            .join("\n");
        let _ = std::fs::write(marker_path(dir), body);
    }
}

/// 返回（并确保存在）主题包目录的绝对路径；首次调用会落盘内置主题包
#[tauri::command]
pub fn theme_pack_dir() -> Result<String, String> {
    let dir = theme_pack_root();
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建主题包目录失败: {}", error))?;
    seed_bundled_packs(&dir);
    Ok(dir.to_string_lossy().to_string())
}

/// 把用户选中的主题包复制到主题包目录。
/// overwrite=false 且存在同名文件时只返回冲突清单，不写入。
#[tauri::command]
pub fn theme_pack_import(
    paths: Vec<String>,
    overwrite: Option<bool>,
) -> Result<ThemePackImportResult, String> {
    let overwrite = overwrite.unwrap_or(false);
    let dir = theme_pack_root();
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建主题包目录失败: {}", error))?;

    let mut plan: Vec<(PathBuf, PathBuf, String)> = Vec::new();
    let mut conflicts: Vec<String> = Vec::new();

    for raw in paths {
        let source = PathBuf::from(&raw);
        if !source.is_file() {
            continue;
        }
        let Some(name) = source.file_name().map(|value| value.to_owned()) else {
            continue;
        };
        let name_text = name.to_string_lossy().to_string();
        if !name_text.to_ascii_lowercase().ends_with(".nbtheme.json") {
            return Err(format!("只支持 .nbtheme.json 文件：{}", name_text));
        }
        let target = dir.join(&name);
        if target.exists() {
            conflicts.push(name_text.clone());
        }
        plan.push((source, target, name_text));
    }

    if !conflicts.is_empty() && !overwrite {
        return Ok(ThemePackImportResult {
            copied: Vec::new(),
            conflicts,
        });
    }

    let mut copied: Vec<String> = Vec::new();
    for (source, target, name_text) in plan {
        std::fs::copy(&source, &target)
            .map_err(|error| format!("复制 {} 失败: {}", name_text, error))?;
        copied.push(target.to_string_lossy().to_string());
    }

    if copied.is_empty() {
        return Err("没有可导入的主题包文件".to_string());
    }

    Ok(ThemePackImportResult {
        copied,
        conflicts: Vec::new(),
    })
}
