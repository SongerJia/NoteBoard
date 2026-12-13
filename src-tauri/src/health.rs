// 工作区健康检查：断链引用、重复附件、空文件、损坏 JSON、超长路径、超大文件
//
// 只读扫描，不修改任何文件；结果用于「工作区健康检查」面板，逐项定位。
// 限制：为控制耗时，重复文件按同大小分组后再算 SHA-256；单项列表均有上限。

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use crate::attachments::{AttachmentScanResult, MissingReference};

const SKIP_DIRS: &[&str] = &["node_modules", "target", ".git", ".obsidian", ".trash", ".staging"];
const MAX_DEPTH: usize = 16;
const MAX_FILES: usize = 20000;
const MAX_DUPLICATE_GROUPS: usize = 100;
const MAX_EMPTY: usize = 200;
const MAX_BROKEN: usize = 100;
const MAX_LONG_PATHS: usize = 200;
const MAX_LARGE_FILES: usize = 200;
const MAX_JSON_BYTES: u64 = 8 * 1024 * 1024;
const LARGE_FILE_BYTES: u64 = 100 * 1024 * 1024;
// Windows 传统 MAX_PATH 为 260，预留余量
const LONG_PATH_CHARS: usize = 240;

#[derive(Serialize)]
pub struct DuplicateGroup {
    pub size: u64,
    pub hash: String,
    pub files: Vec<String>,
}

#[derive(Serialize)]
pub struct BrokenJson {
    pub path: String,
    pub error: String,
}

#[derive(Serialize)]
pub struct LongPath {
    pub path: String,
    pub chars: usize,
}

#[derive(Serialize)]
pub struct LargeFile {
    pub path: String,
    pub size: u64,
}

#[derive(Serialize)]
pub struct WorkspaceHealthResult {
    pub total_files: usize,
    pub duplicate_groups: Vec<DuplicateGroup>,
    pub duplicate_group_count: usize,
    /// 重复文件可释放的字节数（每组保留一份）
    pub duplicate_wasted: u64,
    pub empty_files: Vec<String>,
    pub empty_count: usize,
    pub broken_json: Vec<BrokenJson>,
    pub broken_json_count: usize,
    pub long_paths: Vec<LongPath>,
    pub long_path_count: usize,
    pub large_files: Vec<LargeFile>,
    pub large_count: usize,
    pub missing_count: usize,
    pub missing: Vec<MissingReference>,
}

fn ext_lower(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
}

fn should_skip_dir(name: &str) -> bool {
    name.starts_with('.') || SKIP_DIRS.contains(&name)
}

fn walk_files(dir: &Path, depth: usize, files: &mut Vec<PathBuf>) {
    if depth > MAX_DEPTH || files.len() >= MAX_FILES {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if files.len() >= MAX_FILES {
            return;
        }
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            if !should_skip_dir(&name) {
                walk_files(&path, depth + 1, files);
            }
        } else if meta.is_file() {
            files.push(path);
        }
    }
}

fn hash_file(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).ok()?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Some(format!("{:x}", hasher.finalize()))
}

fn is_json_like(path: &Path) -> bool {
    matches!(ext_lower(path).as_deref(), Some("json") | Some("bitable"))
}

/// 扫描工作区健康状态；断链引用复用附件扫描结果
#[tauri::command]
pub fn scan_workspace_health(
    root: String,
    extra_dirs: Vec<String>,
) -> Result<WorkspaceHealthResult, String> {
    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err("工作区目录不存在或不可访问".to_string());
    }

    let mut files: Vec<PathBuf> = Vec::new();
    walk_files(&root_path, 0, &mut files);
    let total_files = files.len();

    let mut empty_files: Vec<String> = Vec::new();
    let mut broken_json: Vec<BrokenJson> = Vec::new();
    let mut long_paths: Vec<LongPath> = Vec::new();
    let mut large_files: Vec<LargeFile> = Vec::new();
    let mut size_groups: HashMap<u64, Vec<PathBuf>> = HashMap::new();

    let mut empty_count = 0usize;
    let mut broken_count = 0usize;
    let mut long_count = 0usize;
    let mut large_count = 0usize;

    for path in &files {
        let Ok(meta) = fs::metadata(path) else { continue };
        let size = meta.len();
        let display = path.to_string_lossy().to_string();
        let chars = display.chars().count();

        if size == 0 {
            empty_count += 1;
            if empty_files.len() < MAX_EMPTY {
                empty_files.push(display.clone());
            }
        } else {
            size_groups.entry(size).or_default().push(path.clone());
        }

        if chars > LONG_PATH_CHARS {
            long_count += 1;
            if long_paths.len() < MAX_LONG_PATHS {
                long_paths.push(LongPath {
                    path: display.clone(),
                    chars,
                });
            }
        }

        if size > LARGE_FILE_BYTES {
            large_count += 1;
            if large_files.len() < MAX_LARGE_FILES {
                large_files.push(LargeFile {
                    path: display.clone(),
                    size,
                });
            }
        }

        if is_json_like(path) && size > 0 && size <= MAX_JSON_BYTES {
            let invalid = fs::read_to_string(path)
                .map_err(|error| error.to_string())
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).map(|_| ()).map_err(|error| error.to_string()));
            if let Err(error) = invalid {
                broken_count += 1;
                if broken_json.len() < MAX_BROKEN {
                    broken_json.push(BrokenJson {
                        path: display.clone(),
                        error: error.lines().next().unwrap_or("解析失败").to_string(),
                    });
                }
            }
        }
    }

    // 重复附件：同大小再比内容哈希
    let mut duplicate_groups: Vec<DuplicateGroup> = Vec::new();
    let mut duplicate_group_count = 0usize;
    let mut duplicate_wasted = 0u64;
    for (size, candidates) in size_groups.iter().filter(|(_, list)| list.len() >= 2) {
        let mut by_hash: HashMap<String, Vec<String>> = HashMap::new();
        for path in candidates {
            if let Some(hash) = hash_file(path) {
                by_hash
                    .entry(hash)
                    .or_default()
                    .push(path.to_string_lossy().to_string());
            }
        }
        for (hash, grouped) in by_hash.into_iter().filter(|(_, list)| list.len() >= 2) {
            duplicate_group_count += 1;
            duplicate_wasted += (*size) * (grouped.len() as u64 - 1);
            if duplicate_groups.len() < MAX_DUPLICATE_GROUPS {
                let mut grouped = grouped;
                grouped.sort();
                duplicate_groups.push(DuplicateGroup {
                    size: *size,
                    hash,
                    files: grouped,
                });
            }
        }
    }
    duplicate_groups.sort_by(|a, b| (b.size * (b.files.len() as u64 - 1)).cmp(&(a.size * (a.files.len() as u64 - 1))));

    empty_files.sort();
    broken_json.sort_by(|a, b| a.path.cmp(&b.path));
    long_paths.sort_by(|a, b| b.chars.cmp(&a.chars));
    large_files.sort_by(|a, b| b.size.cmp(&a.size));

    let AttachmentScanResult {
        missing_count,
        missing,
        ..
    } = crate::attachments::scan_attachments(root, extra_dirs)?;

    Ok(WorkspaceHealthResult {
        total_files,
        duplicate_groups,
        duplicate_group_count,
        duplicate_wasted,
        empty_files,
        empty_count,
        broken_json,
        broken_json_count: broken_count,
        long_paths,
        long_path_count: long_count,
        large_files,
        large_count,
        missing_count,
        missing,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_workspace(tag: &str) -> PathBuf {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("{tag}-{stamp}"));
        fs::create_dir_all(root.join("assets")).unwrap();
        root
    }

    #[test]
    fn health_reports_duplicates_empty_and_broken_json() {
        let root = temp_workspace("nb-health");
        fs::write(root.join("assets/a.png"), b"same-bytes").unwrap();
        fs::write(root.join("assets/b.png"), b"same-bytes").unwrap();
        fs::write(root.join("empty.txt"), b"").unwrap();
        fs::write(root.join("broken.json"), "{oops").unwrap();
        fs::write(root.join("ok.json"), "{\"a\":1}").unwrap();
        fs::write(root.join("note.md"), "![x](assets/missing.png)").unwrap();

        let result = scan_workspace_health(root.to_string_lossy().to_string(), vec![]).unwrap();
        assert_eq!(result.duplicate_group_count, 1);
        assert_eq!(result.duplicate_groups[0].files.len(), 2);
        assert_eq!(result.duplicate_wasted, 10);
        assert_eq!(result.empty_count, 1);
        assert_eq!(result.broken_json_count, 1);
        assert_eq!(result.missing_count, 1);
        assert_eq!(result.missing[0].name, "missing.png");
        assert_eq!(result.missing[0].line, 1);

        let _ = fs::remove_dir_all(&root);
    }
}