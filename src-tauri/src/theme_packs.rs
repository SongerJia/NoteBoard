// 声明式扩展包（Declarative Pack）目录管理
// 固定目录：<appData>/packs/<category>/，避免用户每次手动选目录
// 内置包首次运行落盘，内容带哈希、可随版本更新；导入支持“先报冲突、再确认覆盖”
//
// 当前类别：
//   theme       主题包（颜色 + 版式 token）
//   typography  排版预设包（字体/字号/行高/行宽）
//   highlight   代码高亮方案包
//   canvas      画布风格包（白板/Drawio/脑图）
//   template    文档模板包

use std::collections::hash_map::DefaultHasher;
use std::collections::BTreeMap;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

use crate::app_dirs::app_data_dir;

/// 随客户端分发内置扩展包（编译期嵌入，不额外占资源目录）
const BUNDLED_PACK_DIRECTORIES: &[(&str, &[(&str, &str)])] = &[
    (
        "theme",
        &[
            ("zhu-qing.nbtheme.json", include_str!("../../examples/theme-packs/zhu-qing.nbtheme.json")),
            ("xuan.nbtheme.json", include_str!("../../examples/theme-packs/xuan.nbtheme.json")),
            ("mo-yu.nbtheme.json", include_str!("../../examples/theme-packs/mo-yu.nbtheme.json")),
            ("celadon.nbtheme.json", include_str!("../../examples/theme-packs/celadon.nbtheme.json")),
            ("graphite.nbtheme.json", include_str!("../../examples/theme-packs/graphite.nbtheme.json")),
            ("terra.nbtheme.json", include_str!("../../examples/theme-packs/terra.nbtheme.json")),
            ("indigo.nbtheme.json", include_str!("../../examples/theme-packs/indigo.nbtheme.json")),
            ("morandi.nbtheme.json", include_str!("../../examples/theme-packs/morandi.nbtheme.json")),
            ("editorial.nbtheme.json", include_str!("../../examples/theme-packs/editorial.nbtheme.json")),
            ("bamboo-shadow.nbtheme.json", include_str!("../../examples/theme-packs/bamboo-shadow.nbtheme.json")),
            ("dai-blue.nbtheme.json", include_str!("../../examples/theme-packs/dai-blue.nbtheme.json")),
            ("ink-wash.nbtheme.json", include_str!("../../examples/theme-packs/ink-wash.nbtheme.json")),
            ("moon-white.nbtheme.json", include_str!("../../examples/theme-packs/moon-white.nbtheme.json")),
            ("pine-smoke.nbtheme.json", include_str!("../../examples/theme-packs/pine-smoke.nbtheme.json")),
            ("warm-night.nbtheme.json", include_str!("../../examples/theme-packs/warm-night.nbtheme.json")),
            ("high-contrast.nbtheme.json", include_str!("../../examples/theme-packs/high-contrast.nbtheme.json")),
            ("terminal.nbtheme.json", include_str!("../../examples/theme-packs/terminal.nbtheme.json")),
            ("azure.nbtheme.json", include_str!("../../examples/theme-packs/azure.nbtheme.json")),
        ],
    ),
    (
        "typography",
        &[
            ("handwriting.nbpack.json", include_str!("../../examples/typography-packs/handwriting.nbpack.json")),
            ("tight-code.nbpack.json", include_str!("../../examples/typography-packs/tight-code.nbpack.json")),
        ],
    ),
    (
        "highlight",
        &[
            ("ink.nbpack.json", include_str!("../../examples/highlight-packs/ink.nbpack.json")),
        ],
    ),
    (
        "canvas",
        &[
            ("ink-board.nbpack.json", include_str!("../../examples/canvas-packs/ink-board.nbpack.json")),
        ],
    ),
    (
        "template",
        &[
            ("blank.nbpack.json", include_str!("../../examples/template-packs/blank.nbpack.json")),
            ("daily.nbpack.json", include_str!("../../examples/template-packs/daily.nbpack.json")),
        ],
    ),
];

/// 类别白名单：只接受这里列出的目录
fn is_known_category(category: &str) -> bool {
    BUNDLED_PACK_DIRECTORIES.iter().any(|(name, _)| *name == category)
}

/// 播种标记：每行「文件名\t内容哈希」，只覆盖内容变化过的包
const SEED_MARKER: &str = ".bundled-seeded";

#[derive(serde::Serialize)]
pub struct PackImportResult {
    pub copied: Vec<String>,
    pub conflicts: Vec<String>,
}

/// 某类别的包目录（<appData>/packs/<category>）
fn pack_root(category: &str) -> PathBuf {
    app_data_dir().join("packs").join(category)
}

fn marker_path(dir: &Path) -> PathBuf {
    dir.join(SEED_MARKER)
}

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

/// 增量播种：内置包内容变化即覆盖，用户删掉的不复活
fn seed_bundled_packs(category: &str, dir: &Path) {
    let Some((_, packs)) = BUNDLED_PACK_DIRECTORIES.iter().find(|(name, _)| *name == category) else {
        return;
    };

    let mut marker = read_marker(dir);
    let mut changed = false;

    for (name, content) in packs.iter() {
        let hash = content_hash(content);
        let previous = marker.get(*name).copied();
        if previous == Some(hash) {
            continue;
        }
        // 曾播种过但已被用户删除：不复活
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

/// 返回（并确保存在）某类别包目录的绝对路径；首次调用会落盘内置包
#[tauri::command]
pub fn pack_dir(category: String) -> Result<String, String> {
    if !is_known_category(&category) {
        return Err(format!("未知包类别：{}", category));
    }
    let dir = pack_root(&category);
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建包目录失败: {}", error))?;
    seed_bundled_packs(&category, &dir);
    Ok(dir.to_string_lossy().to_string())
}

/// 把用户选中的包文件复制进某类别目录。
/// overwrite=false 且存在同名文件时只返回冲突清单，不写入。
#[tauri::command]
pub fn pack_import(
    category: String,
    paths: Vec<String>,
    overwrite: Option<bool>,
) -> Result<PackImportResult, String> {
    if !is_known_category(&category) {
        return Err(format!("未知包类别：{}", category));
    }
    let overwrite = overwrite.unwrap_or(false);
    let dir = pack_root(&category);
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建包目录失败: {}", error))?;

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
        if !name_text.to_ascii_lowercase().ends_with(".nbpack.json") && !name_text.to_ascii_lowercase().ends_with(".nbtheme.json") {
            return Err(format!("只支持 .nbpack.json / .nbtheme.json 文件：{}", name_text));
        }
        let target = dir.join(&name);
        if target.exists() {
            conflicts.push(name_text.clone());
        }
        plan.push((source, target, name_text));
    }

    if !conflicts.is_empty() && !overwrite {
        return Ok(PackImportResult {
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
        return Err("没有可导入的包文件".to_string());
    }

    Ok(PackImportResult {
        copied,
        conflicts: Vec::new(),
    })
}
