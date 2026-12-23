//! NoteBoard 自动更新与系统外链模块

pub mod commands;
#[cfg(desktop)]
pub mod desktop;

/// 只允许规范的正式版本号进入路径，排除预发布、目录片段和前导零。
pub(crate) fn stable_version(version: &str) -> Option<[u64; 3]> {
    let mut parts = version.split('.');
    let mut next = || {
        let value = parts.next()?;
        let number = value.parse::<u64>().ok()?;
        (number.to_string() == value).then_some(number)
    };
    let version = [next()?, next()?, next()?];
    parts.next().is_none().then_some(version)
}

/// 应用版本号：允许上游的 3 段（0.9.13）与 fork 的 4 段修订号（0.9.13.1）。
/// 只接受纯数字段、禁止前导零/预发布后缀，避免路径或比较注入。
pub(crate) fn app_version_parts(version: &str) -> Option<Vec<u64>> {
    let raw = version.trim();
    if raw.is_empty() || raw.contains(['-', '+']) {
        return None;
    }
    let mut parts = Vec::new();
    for segment in raw.split('.') {
        if segment.is_empty() || (segment.len() > 1 && segment.starts_with('0')) {
            return None;
        }
        parts.push(segment.parse::<u64>().ok()?);
    }
    (3..=4).contains(&parts.len()).then_some(parts)
}

/// 把 Release tag 归一成版本号：兼容 fork 的 `nb-v0.9.13.1` 与上游的 `v0.9.13`。
pub(crate) fn release_tag_version(tag: &str) -> Option<&str> {
    let trimmed = tag.trim();
    let rest = trimmed
        .strip_prefix("nb-v")
        .or_else(|| trimmed.strip_prefix('v'))
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed)
        .trim();
    app_version_parts(rest).is_some().then_some(rest)
}

/// 当前构建对应的实际发布版本：fork 发布流水线通过 NOTEBOARD_BUILD_VERSION 注入
/// （如标签 nb-v0.9.13.1 → 0.9.13.1）；未注入时退回 Cargo 包版本。
pub(crate) fn app_version() -> &'static str {
    match option_env!("NOTEBOARD_BUILD_VERSION") {
        Some(value) if !value.trim().is_empty() => value.trim(),
        _ => env!("CARGO_PKG_VERSION"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_version_accepts_three_and_four_parts() {
        assert_eq!(app_version_parts("0.9.13"), Some(vec![0, 9, 13]));
        assert_eq!(app_version_parts("0.9.13.1"), Some(vec![0, 9, 13, 1]));
        assert_eq!(app_version_parts("1.2"), None);
        assert_eq!(app_version_parts("0.09.13"), None);
        assert_eq!(app_version_parts("0.9.13-rc"), None);
        assert_eq!(app_version_parts("../1.2.3"), None);
    }

    #[test]
    fn release_tag_version_strips_fork_and_upstream_prefixes() {
        assert_eq!(release_tag_version("nb-v0.9.13.1"), Some("0.9.13.1"));
        assert_eq!(release_tag_version("v0.9.13"), Some("0.9.13"));
        assert_eq!(release_tag_version("V1.2.3"), Some("1.2.3"));
        assert_eq!(release_tag_version("fonts-v1.0.0"), None);
        assert_eq!(release_tag_version("nb-v0.9.13.1-rc"), None);
    }

    #[test]
    fn four_part_release_is_newer_than_three_part_current() {
        assert!(app_version_parts("0.9.13.1") > app_version_parts("0.9.13"));
        assert!(app_version_parts("0.9.13.2") > app_version_parts("0.9.13.1"));
        assert!(app_version_parts("0.9.13") == app_version_parts("0.9.13"));
    }
}