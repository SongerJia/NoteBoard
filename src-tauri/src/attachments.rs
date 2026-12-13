// 附件占用扫描：统计图片文件大小，并找出「未被 Markdown 引用」的孤儿附件
//
// 口径：
// - 图片扩展名：png/jpg/jpeg/gif/webp/svg/avif/bmp/ico/tif/tiff
// - 引用来源：工作区内 .md/.markdown/.mdx 文本中的链接目标（`![](...)`）、HTML `<img src>`、
//   wiki 嵌入 `![[name]]`，以及文本中出现的「xxx.png」这类文件名（保守判定，避免误删）
// - 只做只读扫描；删除由前端走回收站并二次确认

use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

const IMAGE_EXTS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "ico", "tif", "tiff",
];
// 可能引用图片的文本类文件（Markdown 之外还有表格长文本、HTML 预览、Drawio/信息图等）
const REFERENCE_EXTS: &[&str] = &[
    "md", "markdown", "mdx", "bitable", "html", "htm", "drawio", "infographic", "mindmap", "json",
    "yaml", "yml", "xml",
];
const SKIP_DIRS: &[&str] = &["node_modules", "target", ".git", ".obsidian", ".trash", ".staging"];
const MAX_MD_BYTES: u64 = 2 * 1024 * 1024;
const MAX_MD_FILES: usize = 8000;
const MAX_DEPTH: usize = 16;
const TOP_LIMIT: usize = 50;
const ORPHAN_LIMIT: usize = 500;

#[derive(Serialize, Clone)]
pub struct AttachmentItem {
    pub path: String,
    pub name: String,
    pub size: u64,
}

#[derive(Serialize)]
pub struct AttachmentScanResult {
    pub total_count: usize,
    pub total_size: u64,
    pub orphan_count: usize,
    pub orphan_size: u64,
    pub top: Vec<AttachmentItem>,
    pub orphans: Vec<AttachmentItem>,
    pub scanned_markdown: usize,
}

fn ext_lower(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
}

fn is_image(path: &Path) -> bool {
    ext_lower(path)
        .map(|ext| IMAGE_EXTS.contains(&ext.as_str()))
        .unwrap_or(false)
}

fn is_reference_source(path: &Path) -> bool {
    ext_lower(path)
        .map(|ext| REFERENCE_EXTS.contains(&ext.as_str()))
        .unwrap_or(false)
}

fn should_skip_dir(name: &str) -> bool {
    name.starts_with('.') || SKIP_DIRS.contains(&name)
}

fn walk(
    dir: &Path,
    depth: usize,
    images: &mut Vec<AttachmentItem>,
    markdowns: &mut Vec<PathBuf>,
) {
    if depth > MAX_DEPTH {
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let meta = match entry.metadata() {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        if meta.is_dir() {
            if should_skip_dir(&name) {
                continue;
            }
            walk(&path, depth + 1, images, markdowns);
        } else if meta.is_file() {
            if is_image(&path) {
                images.push(AttachmentItem {
                    path: path.to_string_lossy().to_string(),
                    name: name.to_string(),
                    size: meta.len(),
                });
            } else if is_reference_source(&path) && markdowns.len() < MAX_MD_FILES {
                markdowns.push(path);
            }
        }
    }
}

fn basename_of(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches(|c| c == '<' || c == '>' || c == '"' || c == '\'');
    if trimmed.is_empty() {
        return None;
    }
    let name = trimmed
        .rsplit(|c| c == '/' || c == '\\')
        .next()
        .unwrap_or(trimmed)
        .split('?')
        .next()
        .unwrap_or(trimmed);
    if name.is_empty() {
        None
    } else {
        Some(name.to_lowercase())
    }
}

fn collect_tokens(text: &str, refs: &mut HashSet<String>) {
    // 1) markdown 图片与链接目标：](target)
    let bytes = text.as_bytes();
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        // 按字节扫描时必须停在 UTF-8 字符边界，避免中文字符切片 panic
        if !text.is_char_boundary(i) {
            i += 1;
            continue;
        }
        if bytes[i] == b']' && bytes[i + 1] == b'(' {
            let mut j = i + 2;
            while j < bytes.len() && bytes[j] != b')' {
                j += 1;
            }
            if j < bytes.len() {
                let target = &text[i + 2..j];
                if let Some(name) = basename_of(target) {
                    refs.insert(name);
                }
            }
            i = j;
            continue;
        }
        // 2) <img src="...">
        if i + 4 < bytes.len() && text[i..].starts_with("<img") {
            let rest = &text[i..];
            if let Some(src_at) = rest.find("src=") {
                let after = &rest[src_at + 4..];
                let quote = after.chars().next();
                if matches!(quote, Some('"') | Some('\'')) {
                    let q = quote.unwrap();
                    let body = &after[1..];
                    if let Some(end) = body.find(q) {
                        if let Some(name) = basename_of(&body[..end]) {
                            refs.insert(name);
                        }
                    }
                }
            }
        }
        // 3) wiki 嵌入 ![[name|width]]
        if i + 3 < bytes.len() && text[i..].starts_with("![[") {
            let rest = &text[i + 3..];
            if let Some(end) = rest.find("]]") {
                let inner = rest[..end].split('|').next().unwrap_or("");
                if let Some(name) = basename_of(inner) {
                    refs.insert(name);
                }
            }
        }
        i += 1;
    }

    // 4) 文本中直接出现的图片文件名（保守判定，避免把被引用的文件当成孤儿）
    for token in text.split(|c: char| {
        c.is_whitespace()
            || matches!(
                c,
                '"' | '\'' | '(' | ')' | '[' | ']' | '<' | '>' | '`' | ',' | ';' | '|'
            )
    }) {
        if token.len() < 5 || token.len() > 260 {
            continue;
        }
        let lower = token.to_lowercase();
        if IMAGE_EXTS.iter().any(|ext| lower.ends_with(&format!(".{ext}"))) {
            if let Some(name) = basename_of(token) {
                refs.insert(name);
            }
        }
    }
}

/// 扫描工作区（可附加统一图片目录）中的图片，返回占用统计与孤儿列表
#[tauri::command]
pub fn scan_attachments(root: String, extra_dirs: Vec<String>) -> Result<AttachmentScanResult, String> {
    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err("工作区目录不存在或不可访问".to_string());
    }

    let mut images: Vec<AttachmentItem> = Vec::new();
    let mut markdowns: Vec<PathBuf> = Vec::new();
    walk(&root_path, 0, &mut images, &mut markdowns);

    for extra in extra_dirs {
        let path = PathBuf::from(&extra);
        if path.is_dir() && !path.starts_with(&root_path) {
            walk(&path, 0, &mut images, &mut markdowns);
        }
    }

    let mut refs: HashSet<String> = HashSet::new();
    let mut scanned_markdown = 0usize;
    for md in markdowns.iter().take(MAX_MD_FILES) {
        let too_large = fs::metadata(md).map(|m| m.len() > MAX_MD_BYTES).unwrap_or(true);
        if too_large {
            continue;
        }
        if let Ok(text) = fs::read_to_string(md) {
            collect_tokens(&text, &mut refs);
            scanned_markdown += 1;
        }
    }

    let total_count = images.len();
    let total_size: u64 = images.iter().map(|item| item.size).sum();

    let mut orphans: Vec<AttachmentItem> = images
        .iter()
        .filter(|item| !refs.contains(&item.name.to_lowercase()))
        .cloned()
        .collect();
    let orphan_count = orphans.len();
    let orphan_size: u64 = orphans.iter().map(|item| item.size).sum();

    let mut top = images;
    top.sort_by(|a, b| b.size.cmp(&a.size));
    top.truncate(TOP_LIMIT);

    orphans.sort_by(|a, b| b.size.cmp(&a.size));
    orphans.truncate(ORPHAN_LIMIT);

    Ok(AttachmentScanResult {
        total_count,
        total_size,
        orphan_count,
        orphan_size,
        top,
        orphans,
        scanned_markdown,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_references_from_links_html_wiki_and_plain_names() {
        let mut refs = HashSet::new();
        collect_tokens(
            "![a](assets/one.png)\n<img src=\"assets/two.jpg\">\n![[three.webp|300]]\nplain four.gif",
            &mut refs,
        );
        assert!(refs.contains("one.png"));
        assert!(refs.contains("two.jpg"));
        assert!(refs.contains("three.webp"));
        assert!(refs.contains("four.gif"));
    }

    #[test]
    fn scan_finds_orphans_in_temp_workspace() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("nb-attach-{stamp}"));
        fs::create_dir_all(root.join("assets")).unwrap();
        fs::write(root.join("assets/used.png"), b"12345").unwrap();
        fs::write(root.join("assets/orphan.png"), b"1234567890").unwrap();
        fs::write(root.join("note.md"), "![图](assets/used.png)").unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        assert_eq!(result.total_count, 2);
        assert_eq!(result.orphan_count, 1);
        assert_eq!(result.orphans[0].name, "orphan.png");
        assert_eq!(result.total_size, 15);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_counts_references_from_bitable_and_html() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("nb-attach-ref-{stamp}"));
        fs::create_dir_all(root.join("assets")).unwrap();
        fs::write(root.join("assets/a.png"), b"111").unwrap();
        fs::write(root.join("assets/b.png"), b"222").unwrap();
        // 多维表格长文本与 HTML 里的引用都应算作“被引用”
        fs::write(root.join("table.bitable"), "{\"notes\":\"![x](assets/a.png)\"}").unwrap();
        fs::write(root.join("page.html"), "<img src=\"assets/b.png\">").unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        assert_eq!(result.total_count, 2);
        assert_eq!(result.orphan_count, 0);
        assert!(result.scanned_markdown >= 2);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn basename_handles_paths_queries_and_angle_brackets() {
        assert_eq!(basename_of("<assets/图 1.png>").as_deref(), Some("图 1.png"));
        assert_eq!(basename_of("assets/a/b/c.png?v=2").as_deref(), Some("c.png"));
        assert_eq!(basename_of("   "), None);
    }
}
