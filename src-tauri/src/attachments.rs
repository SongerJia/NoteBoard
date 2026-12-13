// 附件占用扫描：统计图片文件大小，区分「已引用」与「孤儿」，并记录引用位置
//
// 口径：
// - 图片扩展名：png/jpg/jpeg/gif/webp/svg/avif/bmp/ico/tif/tiff
// - 引用来源：工作区内 .md/.markdown/.mdx 等文本中的链接目标（`![](...)`）、HTML `<img src>`、
//   wiki 嵌入 `![[name]]`，以及文本中出现的「xxx.png」这类文件名（保守判定，避免误删）
// - 引用位置：按行扫描，记录文件绝对路径 / 行号（1 起）/ 引用方式，供界面溯源
// - 只做只读扫描；删除由前端走回收站并二次确认

use serde::Serialize;
use std::collections::{HashMap, HashSet};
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
const ITEM_LIMIT: usize = 500;
const ORPHAN_LIMIT: usize = 500;
// 缺失引用（引用了但文件不存在）最多返回多少条
const MISSING_LIMIT: usize = 200;
// 单个附件最多返回多少条引用位置，避免大库 JSON 膨胀
const MAX_REFS_PER_IMAGE: usize = 10;

#[derive(Serialize, Clone)]
pub struct AttachmentReference {
    /// 引用所在文件的绝对路径
    pub file: String,
    /// 行号（1 起）
    pub line: usize,
    /// 引用方式：link / html / wiki / text
    pub kind: String,
}

#[derive(Serialize, Clone)]
pub struct AttachmentItem {
    pub path: String,
    pub name: String,
    pub size: u64,
    /// 是否至少被引用一次
    pub referenced: bool,
    /// 引用次数（可能大于 references 列表长度）
    pub reference_count: usize,
    /// 结构化引用次数（链接 / HTML / wiki，不含正文里的文本提及）
    pub link_reference_count: usize,
    /// 引用位置（最多 MAX_REFS_PER_IMAGE 条）
    pub references: Vec<AttachmentReference>,
}

/// 引用了但工作区里找不到对应文件（只统计结构化引用，文本提及不计）
#[derive(Serialize, Clone)]
pub struct MissingReference {
    pub name: String,
    pub file: String,
    pub line: usize,
    pub kind: String,
}

#[derive(Serialize)]
pub struct AttachmentScanResult {
    pub total_count: usize,
    pub total_size: u64,
    pub referenced_count: usize,
    pub referenced_size: u64,
    pub orphan_count: usize,
    pub orphan_size: u64,
    pub top: Vec<AttachmentItem>,
    pub orphans: Vec<AttachmentItem>,
    /// 全部附件（按大小降序，最多 ITEM_LIMIT 条）
    pub items: Vec<AttachmentItem>,
    pub scanned_markdown: usize,
    /// 缺失引用总数（可能大于 missing 列表长度）
    pub missing_count: usize,
    /// 缺失引用明细（最多 MISSING_LIMIT 条）
    pub missing: Vec<MissingReference>,
}

struct RefEntry {
    total: usize,
    link_total: usize,
    items: Vec<AttachmentReference>,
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

fn is_image_name(name: &str) -> bool {
    IMAGE_EXTS.iter().any(|ext| name.ends_with(&format!(".{ext}")))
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
    images: &mut Vec<(String, String, u64)>,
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
                images.push((path.to_string_lossy().to_string(), name.to_string(), meta.len()));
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

/// 解析单行中的引用：链接目标、HTML img、wiki 嵌入、纯文本里的图片文件名
fn collect_line_tokens(line: &str, out: &mut Vec<(String, &'static str)>) {
    let mut seen: HashSet<(String, &'static str)> = HashSet::new();
    let mut push = |raw: &str, kind: &'static str| {
        let Some(name) = basename_of(raw) else { return };
        if !is_image_name(&name) {
            return;
        }
        let key = (name, kind);
        if seen.insert(key.clone()) {
            out.push(key);
        }
    };

    // 1) markdown 图片与链接目标：](target)
    let bytes = line.as_bytes();
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        // 按字节扫描时必须停在 UTF-8 字符边界，避免中文字符切片 panic
        if !line.is_char_boundary(i) {
            i += 1;
            continue;
        }
        if bytes[i] == b']' && bytes[i + 1] == b'(' {
            let mut j = i + 2;
            while j < bytes.len() && bytes[j] != b')' {
                j += 1;
            }
            if j < bytes.len() {
                push(&line[i + 2..j], "link");
            }
            i = j;
            continue;
        }
        // 2) <img src="...">
        if i + 4 < bytes.len() && line[i..].starts_with("<img") {
            let rest = &line[i..];
            if let Some(src_at) = rest.find("src=") {
                let after = &rest[src_at + 4..];
                let quote = after.chars().next();
                if matches!(quote, Some('"') | Some('\'')) {
                    let q = quote.unwrap();
                    let body = &after[1..];
                    if let Some(end) = body.find(q) {
                        push(&body[..end], "html");
                    }
                }
            }
        }
        // 3) wiki 嵌入 ![[name|width]]
        if i + 3 < bytes.len() && line[i..].starts_with("![[") {
            let rest = &line[i + 3..];
            if let Some(end) = rest.find("]]") {
                let inner = rest[..end].split('|').next().unwrap_or("");
                push(inner, "wiki");
            }
        }
        i += 1;
    }

    // 4) 文本中直接出现的图片文件名（保守判定，避免把被引用的文件当成孤儿）
    for token in line.split(|c: char| {
        c.is_whitespace()
            || matches!(
                c,
                '"' | '\'' | '(' | ')' | '[' | ']' | '<' | '>' | '`' | ',' | ';' | '|'
            )
    }) {
        if token.len() < 5 || token.len() > 260 {
            continue;
        }
        push(token, "text");
    }
}

fn record_reference(
    refs: &mut HashMap<String, RefEntry>,
    name: String,
    file: &str,
    line: usize,
    kind: &'static str,
) {
    let entry = refs.entry(name).or_insert_with(|| RefEntry {
        total: 0,
        link_total: 0,
        items: Vec::new(),
    });
    // 同一行里链接解析与纯文本兜底会命中同一个文件名，按「文件 + 行」去重，只记一次
    if entry
        .items
        .iter()
        .any(|item| item.file == file && item.line == line)
    {
        return;
    }
    entry.total += 1;
    if kind != "text" {
        entry.link_total += 1;
    }
    if entry.items.len() < MAX_REFS_PER_IMAGE {
        entry.items.push(AttachmentReference {
            file: file.to_string(),
            line,
            kind: kind.to_string(),
        });
    }
}

/// 扫描工作区（可附加统一图片目录）中的图片，返回占用统计、引用位置与孤儿列表
#[tauri::command]
pub fn scan_attachments(root: String, extra_dirs: Vec<String>) -> Result<AttachmentScanResult, String> {
    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err("工作区目录不存在或不可访问".to_string());
    }

    let mut images: Vec<(String, String, u64)> = Vec::new();
    let mut markdowns: Vec<PathBuf> = Vec::new();
    walk(&root_path, 0, &mut images, &mut markdowns);

    for extra in extra_dirs {
        let path = PathBuf::from(&extra);
        if path.is_dir() && !path.starts_with(&root_path) {
            walk(&path, 0, &mut images, &mut markdowns);
        }
    }

    let mut refs: HashMap<String, RefEntry> = HashMap::new();
    let mut scanned_markdown = 0usize;
    for md in markdowns.iter().take(MAX_MD_FILES) {
        let too_large = fs::metadata(md).map(|m| m.len() > MAX_MD_BYTES).unwrap_or(true);
        if too_large {
            continue;
        }
        if let Ok(text) = fs::read_to_string(md) {
            let file = md.to_string_lossy().to_string();
            let mut tokens: Vec<(String, &'static str)> = Vec::new();
            for (index, line) in text.lines().enumerate() {
                tokens.clear();
                collect_line_tokens(line, &mut tokens);
                for (name, kind) in &tokens {
                    record_reference(&mut refs, name.clone(), &file, index + 1, kind);
                }
            }
            scanned_markdown += 1;
        }
    }
    for entry in refs.values_mut() {
        entry.items.sort_by(|a, b| a.file.cmp(&b.file).then(a.line.cmp(&b.line)));
    }

    let image_names: HashSet<String> = images.iter().map(|(_, name, _)| name.to_lowercase()).collect();

    let mut items: Vec<AttachmentItem> = images
        .into_iter()
        .map(|(path, name, size)| {
            let entry = refs.get(&name.to_lowercase());
            let reference_count = entry.map(|item| item.total).unwrap_or(0);
            let link_reference_count = entry.map(|item| item.link_total).unwrap_or(0);
            let references = entry.map(|item| item.items.clone()).unwrap_or_default();
            AttachmentItem {
                path,
                name,
                size,
                referenced: reference_count > 0,
                reference_count,
                link_reference_count,
                references,
            }
        })
        .collect();

    // 缺失引用：结构化引用指向的文件不在工作区（文本提及不算，避免误报）
    let mut missing_count = 0usize;
    let mut missing: Vec<MissingReference> = Vec::new();
    for (name, entry) in refs.iter() {
        if image_names.contains(name) || entry.link_total == 0 {
            continue;
        }
        missing_count += entry.link_total;
        for reference in entry.items.iter().filter(|item| item.kind != "text") {
            if missing.len() >= MISSING_LIMIT {
                break;
            }
            missing.push(MissingReference {
                name: name.clone(),
                file: reference.file.clone(),
                line: reference.line,
                kind: reference.kind.clone(),
            });
        }
    }
    missing.sort_by(|a, b| a.file.cmp(&b.file).then(a.line.cmp(&b.line)));

    let total_count = items.len();
    let total_size: u64 = items.iter().map(|item| item.size).sum();

    let referenced_count = items.iter().filter(|item| item.referenced).count();
    let referenced_size: u64 = items
        .iter()
        .filter(|item| item.referenced)
        .map(|item| item.size)
        .sum();

    let mut orphans: Vec<AttachmentItem> = items
        .iter()
        .filter(|item| !item.referenced)
        .cloned()
        .collect();
    let orphan_count = orphans.len();
    let orphan_size: u64 = orphans.iter().map(|item| item.size).sum();

    items.sort_by(|a, b| b.size.cmp(&a.size));
    let top = items.iter().take(TOP_LIMIT).cloned().collect();
    items.truncate(ITEM_LIMIT);

    orphans.sort_by(|a, b| b.size.cmp(&a.size));
    orphans.truncate(ORPHAN_LIMIT);

    Ok(AttachmentScanResult {
        total_count,
        total_size,
        referenced_count,
        referenced_size,
        orphan_count,
        orphan_size,
        top,
        orphans,
items,
        scanned_markdown,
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
    fn detects_references_from_links_html_wiki_and_plain_names() {
        let mut tokens = Vec::new();
        collect_line_tokens(
            "![a](assets/one.png) <img src=\"assets/two.jpg\"> ![[three.webp|300]] plain four.gif",
            &mut tokens,
        );
        let names: Vec<&str> = tokens.iter().map(|(name, _)| name.as_str()).collect();
        assert!(names.contains(&"one.png"));
        assert!(names.contains(&"two.jpg"));
        assert!(names.contains(&"three.webp"));
        assert!(names.contains(&"four.gif"));
    }

    #[test]
    fn scan_finds_orphans_in_temp_workspace() {
        let root = temp_workspace("nb-attach");
        fs::write(root.join("assets/used.png"), b"12345").unwrap();
        fs::write(root.join("assets/orphan.png"), b"1234567890").unwrap();
        fs::write(root.join("note.md"), "![图](assets/used.png)").unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        assert_eq!(result.total_count, 2);
        assert_eq!(result.referenced_count, 1);
        assert_eq!(result.orphan_count, 1);
        assert_eq!(result.orphans[0].name, "orphan.png");
        assert_eq!(result.total_size, 15);

        let used = result.items.iter().find(|item| item.name == "used.png").unwrap();
        assert!(used.referenced);
        assert_eq!(used.reference_count, 1);
        assert_eq!(used.references[0].line, 1);
        assert_eq!(used.references[0].kind, "link");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_records_reference_line_and_kind() {
        let root = temp_workspace("nb-attach-line");
        fs::write(root.join("assets/a.png"), b"111").unwrap();
        fs::write(
            root.join("note.md"),
            "# 标题\n\n第二行\n![图](assets/a.png)\n\n![再引用](assets/a.png)",
        )
        .unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        let item = result.items.iter().find(|item| item.name == "a.png").unwrap();
        assert_eq!(item.reference_count, 2);
        assert_eq!(item.references.len(), 2);
        assert_eq!(item.references[0].line, 4);
        assert_eq!(item.references[1].line, 6);
        assert_eq!(item.references[0].kind, "link");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_counts_references_from_bitable_and_html() {
        let root = temp_workspace("nb-attach-ref");
        fs::write(root.join("assets/a.png"), b"111").unwrap();
        fs::write(root.join("assets/b.png"), b"222").unwrap();
        // 多维表格长文本与 HTML 里的引用都应算作“被引用”
        fs::write(root.join("table.bitable"), "{\"notes\":\"![x](assets/a.png)\"}").unwrap();
        fs::write(root.join("page.html"), "<img src=\"assets/b.png\">").unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        assert_eq!(result.total_count, 2);
        assert_eq!(result.orphan_count, 0);
        assert_eq!(result.referenced_count, 2);
        assert!(result.scanned_markdown >= 2);
        let html_ref = result
            .items
            .iter()
            .find(|item| item.name == "b.png")
            .and_then(|item| item.references.first())
            .expect("HTML 引用应记录位置");
        assert_eq!(html_ref.kind, "html");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
fn basename_handles_paths_queries_and_angle_brackets() {
        assert_eq!(basename_of("<assets/图 1.png>").as_deref(), Some("图 1.png"));
        assert_eq!(basename_of("assets/a/b/c.png?v=2").as_deref(), Some("c.png"));
        assert_eq!(basename_of("   "), None);
    }

    #[test]
    fn missing_reference_ignores_plain_text_mentions() {
        let root = temp_workspace("nb-attach-missing");
        fs::write(
            root.join("note.md"),
            "# 标题\n![图](assets/lost.png)\n正文提到 ghost.png 但只是文本",
        )
        .unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        assert_eq!(result.missing_count, 1);
        assert_eq!(result.missing[0].name, "lost.png");
        assert_eq!(result.missing[0].line, 2);
        assert_eq!(result.missing[0].kind, "link");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn uppercase_attachment_name_matches_reference() {
        let root = temp_workspace("nb-attach-case");
        fs::write(root.join("assets/Photo.PNG"), b"111").unwrap();
        fs::write(root.join("note.md"), "![x](assets/photo.png)").unwrap();

        let result = scan_attachments(root.to_string_lossy().to_string(), vec![]).unwrap();
        let item = result.items.iter().find(|item| item.name == "Photo.PNG").unwrap();
        assert!(item.referenced);
        assert_eq!(item.reference_count, 1);
        assert_eq!(result.orphan_count, 0);

        let _ = fs::remove_dir_all(&root);
    }
}
