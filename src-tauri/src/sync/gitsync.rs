// NoteBoard Git 同步：把笔记文件夹当作一个普通 Git 仓库，
// 用本机 git 完成「提交本地改动 → 拉取并合并远端 → 推送到远端」的项目式同步，
// 远端一般是 GitHub 仓库（HTTPS + 访问令牌）。
//
// 与 sync 模块里基于清单的双向文件同步不同：这里完全交给 git，
// 提交历史、分支、合并都由 git 管理；自动/手动都走同一套 run() 流程。

use super::config::GitSyncSettings;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 最近一次提交（用于界面展示）
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitInfo {
    pub sha: String,
    pub message: String,
    pub author: String,
    /// unix 秒
    pub time: i64,
}

/// 笔记文件夹的 Git 状态
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitSyncStatus {
    pub git_available: bool,
    pub git_version: String,
    pub is_repo: bool,
    pub branch: String,
    pub remote_url: String,
    /// 未提交的本地更改数（含未跟踪文件）
    pub changes: u32,
    /// 相对 origin/<branch> 领先/落后的提交数
    pub ahead: u32,
    pub behind: u32,
    /// 已存在本地跟踪分支 origin/<branch>
    pub has_upstream: bool,
    pub last_commit: Option<GitCommitInfo>,
}

/// 一次 Git 同步的结果（ok=false 用于冲突等需要用户处理的情况）
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitSyncReport {
    pub ok: bool,
    pub at: u64,
    pub message: String,
    pub committed: bool,
    pub commit_sha: String,
    pub changed_files: u32,
    pub merged: bool,
    pub pulled_commits: u32,
    pub pushed: bool,
    pub conflicts: Vec<String>,
}

/// 单条本地改动（git status --porcelain 解析结果）
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitChangeEntry {
    pub path: String,
    /// added / modified / deleted / renamed / copied / untracked / conflict
    pub status: String,
    /// 该改动是否已进入暂存区
    pub staged: bool,
}

/// Git 状态详情：整体状态 + 未提交改动列表 + 未推送的本地提交（标题栏 Git 弹窗用）
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitSyncDetail {
    pub status: GitSyncStatus,
    pub changes: Vec<GitChangeEntry>,
    pub unpushed: Vec<GitCommitInfo>,
}

struct CmdOut {
    ok: bool,
    stdout: String,
    stderr: String,
}

impl CmdOut {
    /// 给界面看的错误摘要（英文原始报错转成可读提示）
    fn brief(&self) -> String {
        let raw = if self.stderr.trim().is_empty() { self.stdout.trim() } else { self.stderr.trim() };
        friendly_error(raw)
    }
}

fn friendly_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("could not read username")
        || lower.contains("terminal prompts disabled")
        || lower.contains("authentication failed")
        || lower.contains("invalid username or password")
        || lower.contains("support for password authentication was removed")
    {
        return "认证失败：请检查访问令牌（Personal Access Token）是否正确，并确认令牌对该仓库有读写权限".to_string();
    }
    if lower.contains("repository not found") || lower.contains("remote: not found") || lower.contains("repository not found.") {
        return "仓库不存在或无权访问：请检查仓库地址，以及访问令牌是否已授权该仓库".to_string();
    }
    if lower.contains("couldn't find remote ref") {
        return "远端没有该分支".to_string();
    }
    if lower.contains("could not resolve host")
        || lower.contains("failed to connect")
        || lower.contains("connection timed out")
        || lower.contains("network is unreachable")
        || lower.contains("could not read from remote repository")
    {
        return format!("网络连接失败：{}", shrink(raw));
    }
    shrink(raw)
}

fn shrink(raw: &str) -> String {
    let text = raw
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("；");
    let text = text.strip_prefix("fatal: ").unwrap_or(&text).to_string();
    if text.chars().count() > 260 {
        format!("{}…", text.chars().take(260).collect::<String>())
    } else {
        text
    }
}

/// git 可执行文件：优先 PATH 里的 git，其次 Windows 常见安装位置
fn git_program() -> String {
    static PROGRAM: OnceLock<String> = OnceLock::new();
    PROGRAM
        .get_or_init(|| {
            if probe_git("git") {
                return "git".to_string();
            }
            let mut candidates: Vec<String> = vec![
                r"C:\Program Files\Git\cmd\git.exe".to_string(),
                r"C:\Program Files (x86)\Git\cmd\git.exe".to_string(),
            ];
            if let Ok(local) = std::env::var("LOCALAPPDATA") {
                candidates.push(format!(r"{}\Programs\Git\cmd\git.exe", local));
            }
            for c in candidates {
                if probe_git(&c) {
                    return c;
                }
            }
            "git".to_string()
        })
        .clone()
}

fn probe_git(program: &str) -> bool {
    Command::new(program)
        .arg("--version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// 读取 git 版本（未安装 / 不可用时为 None）
pub fn git_version() -> Option<String> {
    let out = run_git(None, &["--version".to_string()]).ok()?;
    if !out.ok {
        return None;
    }
    let text = out.stdout.trim().to_string();
    if text.is_empty() { None } else { Some(text) }
}

fn run_git(dir: Option<&Path>, args: &[String]) -> Result<CmdOut, String> {
    let out = run_git_raw(dir, args)?;
    Ok(CmdOut {
        ok: out.ok,
        stdout: out.stdout.trim().to_string(),
        stderr: out.stderr.trim().to_string(),
    })
}

/// 与 run_git 相同，但保留原始 stdout（git status --porcelain 的每行前导空格有意义）
fn run_git_raw(dir: Option<&Path>, args: &[String]) -> Result<CmdOut, String> {
    let mut cmd = Command::new(git_program());
    if let Some(d) = dir {
        cmd.current_dir(d);
    }
    cmd.args(args);
    // 非交互：不弹凭据输入框，不走系统凭据助手；英文输出便于识别错误
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd.env("GIT_PAGER", "cat");
    cmd.env("LC_ALL", "C");
    cmd.env("LANG", "C");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    match cmd.output() {
        Ok(out) => Ok(CmdOut {
            ok: out.status.success(),
            stdout: String::from_utf8_lossy(&out.stdout).to_string(),
            stderr: String::from_utf8_lossy(&out.stderr).to_string(),
        }),
        Err(e) => Err(format!("无法运行 git：{}（请确认已安装 Git 并已加入 PATH）", e)),
    }
}

/// 取 URL 的 scheme+host 部分（用于拼 http.<url>.extraheader 配置键）
fn url_origin(url: &str) -> Option<String> {
    let u = url.trim();
    let (scheme, rest) = if let Some(r) = u.strip_prefix("https://") {
        ("https", r)
    } else if let Some(r) = u.strip_prefix("http://") {
        ("http", r)
    } else {
        return None;
    };
    let host_end = rest.find('/').unwrap_or(rest.len());
    if host_end == 0 {
        return None;
    }
    Some(format!("{}://{}/", scheme, &rest[..host_end]))
}

/// 给 git 参数前加上认证配置：HTTP extraheader 带访问令牌（不写入 git config，也不出现在 URL 里）。
fn with_auth(mut args: Vec<String>, url: &str, token: &str) -> Vec<String> {
    let token = token.trim();
    if token.is_empty() {
        return args;
    }
    let Some(origin) = url_origin(url) else {
        return args;
    };
    // GitHub 接受 x-access-token:<PAT> 的 Basic 认证
    let encoded = STANDARD.encode(format!("x-access-token:{}", token));
    let mut head = vec![
        "-c".to_string(),
        "credential.helper=".to_string(),
        "-c".to_string(),
        format!("http.{}.extraheader=AUTHORIZATION: basic {}", origin, encoded),
    ];
    head.append(&mut args);
    head
}

/// 规范化仓库地址：owner/repo → https://github.com/owner/repo.git；也接受完整 URL
fn normalize_remote(raw: &str) -> Result<String, String> {
    let s = raw.trim();
    if s.is_empty() {
        return Err("请填写 GitHub 仓库（owner/repo 或 https://github.com/owner/repo）".to_string());
    }
    if s.contains("://") || s.starts_with("git@") {
        let trimmed = s.trim_end_matches('/');
        if trimmed.starts_with("https://github.com/") && !trimmed.ends_with(".git") {
            return Ok(format!("{}.git", trimmed));
        }
        return Ok(trimmed.to_string());
    }
    let parts: Vec<&str> = s.split('/').collect();
    let looks_like = parts.len() == 2
        && parts.iter().all(|p| !p.is_empty() && !p.chars().any(|c| c.is_whitespace()));
    if looks_like {
        Ok(format!("https://github.com/{}.git", s))
    } else {
        Err("仓库格式不正确：请填写 owner/repo，或完整的 Git 仓库地址".to_string())
    }
}

fn effective_branch(branch: &str) -> String {
    let b = branch.trim();
    if b.is_empty() { "main".to_string() } else { b.to_string() }
}

fn head_exists(dir: &Path) -> Result<bool, String> {
    let out = run_git(Some(dir), &["rev-parse".into(), "--verify".into(), "--quiet".into(), "HEAD".into()])?;
    Ok(out.ok)
}

fn short_head(dir: &Path) -> Result<String, String> {
    let out = run_git(Some(dir), &["rev-parse".into(), "--short".into(), "HEAD".into()])?;
    Ok(if out.ok { out.stdout.trim().to_string() } else { String::new() })
}

/// `git rev-list --count <range>`，失败（例如还没有 HEAD）返回 None
fn rev_count(dir: &Path, range: &str) -> Option<u32> {
    let out = run_git(Some(dir), &["rev-list".into(), "--count".into(), range.to_string()]).ok()?;
    if !out.ok {
        return None;
    }
    out.stdout.trim().parse::<u32>().ok()
}

fn count_changes(dir: &Path) -> Result<u32, String> {
    let out = run_git_raw(Some(dir), &["status".into(), "--porcelain=v1".into(), "-uall".into()])?;
    if !out.ok {
        return Err(format!("读取 Git 状态失败：{}", out.brief()));
    }
    Ok(out.stdout.lines().filter(|l| !l.trim().is_empty()).count() as u32)
}

/// 冲突文件列表（git diff --name-only --diff-filter=U 的输出）
fn conflict_files(dir: &Path) -> Vec<String> {
    match run_git(Some(dir), &["diff".into(), "--name-only".into(), "--diff-filter=U".into()]) {
        Ok(out) if out.ok => out
            .stdout
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect(),
        _ => Vec::new(),
    }
}

fn parse_commit_line(line: &str) -> Option<GitCommitInfo> {
    let parts: Vec<&str> = line.split('\u{1f}').collect();
    if parts.len() < 4 {
        return None;
    }
    Some(GitCommitInfo {
        sha: parts[0].trim().to_string(),
        message: parts[1].trim().to_string(),
        author: parts[2].trim().to_string(),
        time: parts[3].trim().parse().unwrap_or(0),
    })
}

fn last_commit(dir: &Path) -> Option<GitCommitInfo> {
    let out = run_git(
        Some(dir),
        &["log".into(), "-1".into(), "--format=%h%x1f%s%x1f%an%x1f%at".into()],
    )
    .ok()?;
    if !out.ok {
        return None;
    }
    let line = out.stdout.lines().next()?;
    parse_commit_line(line)
}

/// git status --porcelain 的 XY 两列 → 供界面显示的状态名
fn porcelain_status(x: char, y: char) -> &'static str {
    if x == '?' && y == '?' {
        return "untracked";
    }
    if x == 'U' || y == 'U' || (x == 'A' && y == 'A') || (x == 'D' && y == 'D') {
        return "conflict";
    }
    match (x, y) {
        ('R', _) | (_, 'R') => "renamed",
        ('C', _) => "copied",
        ('A', _) => "added",
        ('D', _) | (_, 'D') => "deleted",
        _ => "modified",
    }
}

/// 未提交的本地改动明细（含未跟踪文件；中文路径不转义）
fn change_entries(dir: &Path) -> Vec<GitChangeEntry> {
    let Ok(out) = run_git_raw(
        Some(dir),
        &[
            "-c".into(),
            "core.quotepath=false".into(),
            "status".into(),
            "--porcelain=v1".into(),
            "-uall".into(),
        ],
    ) else {
        return Vec::new();
    };
    if !out.ok {
        return Vec::new();
    }
    let mut entries = Vec::new();
    for line in out.stdout.lines() {
        if line.trim().is_empty() || line.len() < 4 {
            continue;
        }
        let x = line.as_bytes()[0] as char;
        let y = line.as_bytes()[1] as char;
        let mut path = line[3..].to_string();
        // 重命名/复制： "old -> new"，取新路径
        if let Some(pos) = path.find(" -> ") {
            path = path[pos + 4..].to_string();
        }
        let path = path.trim().trim_matches('"').to_string();
        entries.push(GitChangeEntry {
            path,
            status: porcelain_status(x, y).to_string(),
            staged: x != ' ' && x != '?',
        });
    }
    entries
}

/// 尚未推送到 origin/<branch> 的本地提交；还没有上游跟踪分支时列出本地最近的提交
fn unpushed_commits(dir: &Path, status: &GitSyncStatus) -> Vec<GitCommitInfo> {
    let branch = effective_branch(&status.branch);
    let range = if status.has_upstream {
        format!("refs/remotes/origin/{}..HEAD", branch)
    } else {
        "HEAD".to_string()
    };
    let Ok(out) = run_git(
        Some(dir),
        &[
            "log".into(),
            "--format=%h%x1f%s%x1f%an%x1f%at".into(),
            "-n".into(),
            "50".into(),
            range,
        ],
    ) else {
        return Vec::new();
    };
    if !out.ok {
        return Vec::new();
    }
    out.stdout.lines().filter_map(parse_commit_line).collect()
}

/// 详情：整体状态 + 未提交的改动 + 未推送的提交（只读，不修改仓库）
pub fn detail(dir_raw: &str) -> GitSyncDetail {
    let status = status(dir_raw);
    let mut detail = GitSyncDetail { status: status.clone(), ..Default::default() };
    if !status.is_repo {
        return detail;
    }
    let dir = Path::new(dir_raw.trim());
    detail.changes = change_entries(dir);
    detail.unpushed = unpushed_commits(dir, &status);
    detail
}

/// 把文件夹准备好：初始化仓库、配置提交身份、设置 origin 远端
fn ensure_repo(dir: &Path, url: &str, branch: &str, settings: &GitSyncSettings) -> Result<(), String> {
    if !dir.join(".git").exists() {
        let init = run_git(Some(dir), &["init".into(), "-b".into(), branch.to_string()])?;
        if !init.ok {
            // 旧版本 git 不支持 init -b：退回 init，分支交给 ensure_branch 处理
            let fallback = run_git(Some(dir), &["init".into()])?;
            if !fallback.ok {
                return Err(format!("初始化 Git 仓库失败：{}", fallback.brief()));
            }
        }
    }
    let name = {
        let n = settings.author_name.trim();
        if n.is_empty() { "NoteBoard" } else { n }
    };
    let email = {
        let e = settings.author_email.trim();
        if e.is_empty() { "noteboard@localhost" } else { e }
    };
    // 仅写入本仓库的局部配置，不改用户全局 git 配置
    let _ = run_git(Some(dir), &["config".into(), "user.name".into(), name.to_string()]);
    let _ = run_git(Some(dir), &["config".into(), "user.email".into(), email.to_string()]);
    // 笔记文件按字节保真，避免 Windows 下换行被改写
    let _ = run_git(Some(dir), &["config".into(), "core.autocrlf".into(), "false".to_string()]);

    let current = run_git(Some(dir), &["remote".into(), "get-url".into(), "origin".into()])?;
    if current.ok {
        if current.stdout.trim() != url {
            let set = run_git(Some(dir), &["remote".into(), "set-url".into(), "origin".into(), url.to_string()])?;
            if !set.ok {
                return Err(format!("设置远端 origin 失败：{}", set.brief()));
            }
        }
    } else {
        let add = run_git(Some(dir), &["remote".into(), "add".into(), "origin".into(), url.to_string()])?;
        if !add.ok {
            return Err(format!("添加远端 origin 失败：{}", add.brief()));
        }
    }

    // 同步回收站目录只属于本机，不应提交进仓库（写 .git/info/exclude，不改 .gitignore）
    let exclude = dir.join(".git").join("info").join("exclude");
    let existing = std::fs::read_to_string(&exclude).unwrap_or_default();
    if !existing.contains(".nb-trash") {
        let mut next = existing;
        if !next.is_empty() && !next.ends_with('\n') {
            next.push('\n');
        }
        next.push_str(".nb-trash/\n");
        let _ = std::fs::write(&exclude, next);
    }
    Ok(())
}

/// 让当前分支与配置的分支一致（不存在则创建，已存在则切换）
fn ensure_branch(dir: &Path, branch: &str) -> Result<(), String> {
    let cur = run_git(Some(dir), &["symbolic-ref".into(), "--short".into(), "HEAD".into()])?;
    let current = if cur.ok { cur.stdout.trim().to_string() } else { String::new() };
    if current == branch {
        return Ok(());
    }
    let co = run_git(Some(dir), &["checkout".into(), branch.to_string()])?;
    if co.ok {
        return Ok(());
    }
    let fresh = run_git(Some(dir), &["checkout".into(), "-b".into(), branch.to_string()])?;
    if fresh.ok {
        return Ok(());
    }
    Err(format!("无法切换到分支 {}：{}", branch, fresh.brief()))
}

fn remote_branch_exists(dir: &Path, url: &str, branch: &str, token: &str) -> Result<bool, String> {
    let args = with_auth(
        vec!["ls-remote".into(), "--heads".into(), "origin".into(), format!("refs/heads/{}", branch)],
        url,
        token,
    );
    let out = run_git(Some(dir), &args)?;
    if !out.ok {
        return Err(format!("无法访问远端仓库：{}", out.brief()));
    }
    Ok(!out.stdout.trim().is_empty())
}

/// 读取笔记文件夹的 Git 状态（无副作用）
pub fn status(dir_raw: &str) -> GitSyncStatus {
    let mut st = GitSyncStatus::default();
    match git_version() {
        Some(v) => {
            st.git_available = true;
            st.git_version = v;
        }
        None => return st,
    }
    let dir_raw = dir_raw.trim();
    if dir_raw.is_empty() {
        return st;
    }
    let dir = Path::new(dir_raw);
    if !dir.join(".git").exists() {
        return st;
    }
    st.is_repo = true;

    if let Ok(out) = run_git(Some(dir), &["symbolic-ref".into(), "--short".into(), "HEAD".into()]) {
        if out.ok {
            st.branch = out.stdout.trim().to_string();
        }
    }
    if let Ok(out) = run_git(Some(dir), &["remote".into(), "get-url".into(), "origin".into()]) {
        if out.ok {
            st.remote_url = out.stdout.trim().to_string();
        }
    }
    st.changes = count_changes(dir).unwrap_or(0);

    let branch = effective_branch(&st.branch);
    let rref = format!("refs/remotes/origin/{}", branch);
    if let Ok(check) = run_git(Some(dir), &["rev-parse".into(), "--verify".into(), "--quiet".into(), rref.clone()]) {
        if check.ok {
            st.has_upstream = true;
            if head_exists(dir).unwrap_or(false) {
                if let Ok(out) = run_git(Some(dir), &["rev-list".into(), "--left-right".into(), "--count".into(), format!("HEAD...{}", rref)]) {
                    if out.ok {
                        let mut it = out.stdout.split_whitespace();
                        st.ahead = it.next().and_then(|s| s.parse().ok()).unwrap_or(0);
                        st.behind = it.next().and_then(|s| s.parse().ok()).unwrap_or(0);
                    }
                }
            } else if let Some(count) = rev_count(dir, &rref) {
                st.behind = count;
            }
        }
    }
    st.last_commit = last_commit(dir);
    st
}

/// 测试远端仓库是否可访问（不要求文件夹已存在，也不需要先初始化）
pub fn test(settings: &GitSyncSettings) -> Result<String, String> {
    if git_version().is_none() {
        return Err("未检测到 Git：请先安装 Git（Windows 可安装 Git for Windows）后重新打开应用".to_string());
    }
    let url = normalize_remote(&settings.remote_url)?;
    let branch = effective_branch(&settings.branch);
    let token = settings.token.trim();
    let dir_raw = settings.dir.trim();
    let dir = if !dir_raw.is_empty() && Path::new(dir_raw).is_dir() {
        Some(Path::new(dir_raw))
    } else {
        None
    };
    let args = with_auth(
        vec!["ls-remote".into(), "--heads".into(), url.clone(), format!("refs/heads/{}", branch)],
        &url,
        token,
    );
    let out = run_git(dir, &args)?;
    if !out.ok {
        return Err(format!("连接失败：{}", out.brief()));
    }
    if out.stdout.trim().is_empty() {
        Ok(format!("仓库可访问，但分支「{}」尚不存在（首次同步时会自动创建）", branch))
    } else {
        Ok(format!("连接成功：{}（分支「{}」已存在）", url, branch))
    }
}

/// 执行一次 Git 同步：提交本地改动 → 拉取并合并远端 → 推送。
/// 返回 Ok(report) 时 report.ok=false 表示需要用户处理（例如合并冲突已中止）。
pub fn run(settings: &GitSyncSettings, message: Option<&str>) -> Result<GitSyncReport, String> {
    let at = now_ms();
    if git_version().is_none() {
        return Err("未检测到 Git：请先安装 Git（Windows 可安装 Git for Windows）后重新打开应用".to_string());
    }
    let dir_raw = settings.dir.trim();
    if dir_raw.is_empty() {
        return Err("请先选择要同步的笔记文件夹".to_string());
    }
    let dir = PathBuf::from(dir_raw);
    if !dir.is_dir() {
        return Err(format!("文件夹不存在：{}", dir_raw));
    }
    let url = normalize_remote(&settings.remote_url)?;
    let branch = effective_branch(&settings.branch);
    let token = settings.token.trim().to_string();

    let mut report = GitSyncReport { ok: true, at, ..Default::default() };

    ensure_repo(&dir, &url, &branch, settings)?;
    ensure_branch(&dir, &branch)?;

    // 1. 本地改动 → 暂存并提交
    let changes = count_changes(&dir)?;
    if changes > 0 {
        let add = run_git(Some(&dir), &["add".into(), "--all".into()])?;
        if !add.ok {
            return Err(format!("暂存本地改动失败：{}", add.brief()));
        }
        let staged = run_git(Some(&dir), &["diff".into(), "--cached".into(), "--quiet".into()])?;
        if !staged.ok {
            let msg = message
                .map(|m| m.trim())
                .filter(|m| !m.is_empty())
                .unwrap_or("NoteBoard 同步")
                .to_string();
            let commit = run_git(Some(&dir), &["commit".into(), "-m".into(), msg])?;
            if !commit.ok {
                return Err(format!("提交失败：{}", commit.brief()));
            }
            report.committed = true;
            report.changed_files = changes;
        }
    }
    report.commit_sha = short_head(&dir).unwrap_or_default();

    // 2. 远端分支 → fetch + merge；3. push（被拒时重新拉取后再试一次）
    let mut remote_has_branch = remote_branch_exists(&dir, &url, &branch, &token)?;
    let mut retried = false;
    loop {
        if remote_has_branch {
            let fetch_args = with_auth(
                vec![
                    "fetch".into(),
                    "origin".into(),
                    format!("refs/heads/{}:refs/remotes/origin/{}", branch, branch),
                ],
                &url,
                &token,
            );
            let fetch = run_git(Some(&dir), &fetch_args)?;
            if !fetch.ok {
                return Err(format!("拉取远端失败：{}", fetch.brief()));
            }
            if !head_exists(&dir)? {
                // 本地还没有任何提交（空文件夹）：直接对齐远端分支
                let count = rev_count(&dir, &format!("refs/remotes/origin/{}", branch)).unwrap_or(0);
                let reset = run_git(
                    Some(&dir),
                    &["reset".into(), "--hard".into(), format!("refs/remotes/origin/{}", branch)],
                )?;
                if !reset.ok {
                    return Err(format!("对齐远端分支失败：{}", reset.brief()));
                }
                if count > 0 {
                    report.merged = true;
                    report.pulled_commits = count;
                }
            } else {
                let behind = rev_count(&dir, &format!("HEAD..refs/remotes/origin/{}", branch)).unwrap_or(0);
                if behind > 0 {
                    let merge = run_git(
                        Some(&dir),
                        &[
                            "merge".into(),
                            "--no-edit".into(),
                            "--allow-unrelated-histories".into(),
                            format!("refs/remotes/origin/{}", branch),
                        ],
                    )?;
                    if !merge.ok {
                        let conflicts = conflict_files(&dir);
                        if !conflicts.is_empty() {
                            let _ = run_git(Some(&dir), &["merge".into(), "--abort".into()]);
                            report.ok = false;
                            report.conflicts = conflicts.clone();
                            report.message = format!(
                                "合并冲突（已中止本次合并）：{}。请先手动解决冲突，再重新同步。",
                                conflicts.join("、")
                            );
                            return Ok(report);
                        }
                        return Err(format!("合并远端修改失败：{}", merge.brief()));
                    }
                    report.merged = true;
                    report.pulled_commits = behind;
                }
            }
        }

        let push_args = with_auth(
            vec![
                "push".into(),
                "-u".into(),
                "origin".into(),
                format!("HEAD:refs/heads/{}", branch),
            ],
            &url,
            &token,
        );
        let push = run_git(Some(&dir), &push_args)?;
        if push.ok {
            let up_to_date = push.stdout.contains("Everything up-to-date") || push.stderr.contains("Everything up-to-date");
            report.pushed = !up_to_date;
            break;
        }
        let brief = push.brief();
        let non_fast_forward = brief.contains("rejected")
            || brief.contains("non-fast-forward")
            || brief.contains("fetch first")
            || brief.contains("stale info");
        if !retried && non_fast_forward {
            // 远端在本次同步期间又有了新提交：重新拉取合并后再推一次
            retried = true;
            remote_has_branch = true;
            continue;
        }
        return Err(format!("推送失败：{}", brief));
    }

    report.commit_sha = short_head(&dir).unwrap_or_default();
    let mut parts: Vec<String> = Vec::new();
    if report.committed {
        parts.push(format!("提交 {} 个文件（{}）", report.changed_files, report.commit_sha));
    }
    if report.pulled_commits > 0 {
        parts.push(format!("拉取 {} 个提交", report.pulled_commits));
    }
    if report.pushed {
        parts.push(format!("已推送到 origin/{}", branch));
    }
    report.message = if parts.is_empty() {
        "没有需要同步的改动".to_string()
    } else {
        parts.join("，")
    };
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nb-gitsync-test-{}-{}", name, now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn settings_for(dir: &Path, url: &str) -> GitSyncSettings {
        GitSyncSettings {
            dir: dir.to_string_lossy().to_string(),
            remote_url: url.to_string(),
            branch: "main".to_string(),
            token: String::new(),
            author_name: "Test".to_string(),
            author_email: "test@example.com".to_string(),
        }
    }

    fn init_bare_remote(path: &Path) -> bool {
        run_git(None, &["init".into(), "--bare".into(), "-b".into(), "main".into(), path.to_string_lossy().to_string()])
            .map(|o| o.ok)
            .unwrap_or(false)
    }

    #[test]
    fn normalize_remote_accepts_short_and_url() {
        assert_eq!(normalize_remote("owner/repo").unwrap(), "https://github.com/owner/repo.git");
        assert_eq!(normalize_remote("https://github.com/owner/repo").unwrap(), "https://github.com/owner/repo.git");
        assert_eq!(normalize_remote("https://github.com/owner/repo.git").unwrap(), "https://github.com/owner/repo.git");
        assert!(normalize_remote("").is_err());
        assert!(normalize_remote("not a repo").is_err());
    }

    #[test]
    fn url_origin_extracts_scheme_and_host() {
        assert_eq!(url_origin("https://github.com/owner/repo.git").unwrap(), "https://github.com/");
        assert_eq!(url_origin("https://github.com").unwrap(), "https://github.com/");
        assert!(url_origin("git@github.com:owner/repo.git").is_none());
    }

    #[test]
    fn run_commits_merges_and_pushes_between_two_worktrees() {
        if git_version().is_none() {
            return;
        }
        let root = temp_root("basic");
        let remote = root.join("remote.git");
        assert!(init_bare_remote(&remote));
        let url = format!("file:///{}", remote.to_string_lossy().replace('\\', "/"));

        // 第一台：初始化文件夹并同步
        let work = root.join("work");
        std::fs::create_dir_all(&work).unwrap();
        std::fs::write(work.join("a.md"), "hello").unwrap();
        let s1 = settings_for(&work, &url);
        let r1 = run(&s1, Some("first sync")).unwrap();
        assert!(r1.ok);
        assert!(r1.committed);
        assert!(r1.pushed);

        let st = status(&s1.dir);
        assert!(st.is_repo);
        assert_eq!(st.branch, "main");
        assert_eq!(st.remote_url, url);
        assert_eq!(st.changes, 0);
        assert!(st.last_commit.is_some());

        // 第二台：克隆远端，改一个文件并推送
        let work2 = root.join("work2");
        let clone = run_git(None, &["clone".into(), url.clone(), work2.to_string_lossy().to_string()]).unwrap();
        assert!(clone.ok);
        let _ = run_git(Some(&work2), &["config".into(), "user.name".into(), "Other".into()]);
        let _ = run_git(Some(&work2), &["config".into(), "user.email".into(), "other@example.com".into()]);
        std::fs::write(work2.join("b.md"), "world").unwrap();
        assert!(run_git(Some(&work2), &["add".into(), "-A".into()]).unwrap().ok);
        assert!(run_git(Some(&work2), &["commit".into(), "-m".into(), "second".into()]).unwrap().ok);
        assert!(run_git(Some(&work2), &["push".into(), "origin".into(), "HEAD:refs/heads/main".into()]).unwrap().ok);

        // 第一台：再改一个文件并同步 → 提交 + 拉取合并 + 推送
        std::fs::write(work.join("c.md"), "mine").unwrap();
        let r2 = run(&s1, Some("second sync")).unwrap();
        assert!(r2.ok);
        assert!(r2.committed);
        assert!(r2.merged);
        assert!(r2.pulled_commits >= 1);
        assert!(r2.pushed);
        assert!(work.join("b.md").exists(), "应拉取到远端新增的文件");
        assert!(work.join("c.md").exists());

        // 第三台检查：远端已包含两边的内容
        let work3 = root.join("work3");
        let clone3 = run_git(None, &["clone".into(), url.clone(), work3.to_string_lossy().to_string()]).unwrap();
        assert!(clone3.ok);
        assert!(work3.join("a.md").exists() && work3.join("b.md").exists() && work3.join("c.md").exists());

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn conflict_reports_files_and_aborts_merge() {
        if git_version().is_none() {
            return;
        }
        let root = temp_root("conflict");
        let remote = root.join("remote.git");
        assert!(init_bare_remote(&remote));
        let url = format!("file:///{}", remote.to_string_lossy().replace('\\', "/"));

        let work = root.join("work");
        std::fs::create_dir_all(&work).unwrap();
        std::fs::write(work.join("a.md"), "base line\n").unwrap();
        let s1 = settings_for(&work, &url);
        assert!(run(&s1, None).unwrap().ok);

        // 第二台克隆后改动同一行并推送
        let work2 = root.join("work2");
        assert!(run_git(None, &["clone".into(), url.clone(), work2.to_string_lossy().to_string()]).unwrap().ok);
        let _ = run_git(Some(&work2), &["config".into(), "user.name".into(), "Other".into()]);
        let _ = run_git(Some(&work2), &["config".into(), "user.email".into(), "other@example.com".into()]);
        std::fs::write(work2.join("a.md"), "remote edit\n").unwrap();
        assert!(run_git(Some(&work2), &["add".into(), "-A".into()]).unwrap().ok);
        assert!(run_git(Some(&work2), &["commit".into(), "-m".into(), "remote edit".into()]).unwrap().ok);
        assert!(run_git(Some(&work2), &["push".into(), "origin".into(), "HEAD:refs/heads/main".into()]).unwrap().ok);

        // 第一台改同一行后同步 → 冲突，报告 ok=false 且已中止合并
        std::fs::write(work.join("a.md"), "local edit\n").unwrap();
        let r = run(&s1, None).unwrap();
        assert!(!r.ok);
        assert!(r.conflicts.iter().any(|f| f.ends_with("a.md")));
        assert!(!r.conflicts.is_empty());
        // 合并已中止：工作区干净（本地提交保留），文件内容仍是本地版本
        assert_eq!(count_changes(&work).unwrap(), 0);
        assert_eq!(std::fs::read_to_string(work.join("a.md")).unwrap(), "local edit\n");

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn detail_lists_uncommitted_changes_and_unpushed_commits() {
        if git_version().is_none() {
            return;
        }
        let root = temp_root("detail");
        let remote = root.join("remote.git");
        assert!(init_bare_remote(&remote));
        let url = format!("file:///{}", remote.to_string_lossy().replace('\\', "/"));

        let work = root.join("work");
        std::fs::create_dir_all(&work).unwrap();
        std::fs::write(work.join("a.md"), "base\n").unwrap();
        let s1 = settings_for(&work, &url);
        assert!(run(&s1, None).unwrap().ok);

        // 已同步：无改动、无未推送
        let d = detail(&s1.dir);
        assert!(d.changes.is_empty());
        assert!(d.unpushed.is_empty());

        // 新增中文未跟踪文件 + 修改已跟踪文件
        std::fs::write(work.join("中文笔记.md"), "新文件\n").unwrap();
        std::fs::write(work.join("a.md"), "base\nmore\n").unwrap();
        let d = detail(&s1.dir);
        assert_eq!(d.changes.len(), 2);
        let cn = d.changes.iter().find(|c| c.path == "中文笔记.md").expect("应保留中文路径原样");
        assert_eq!(cn.status, "untracked");
        assert!(!cn.staged);
        let m = d.changes.iter().find(|c| c.path == "a.md").unwrap();
        assert_eq!(m.status, "modified");

        // 本地提交但不推送 → 出现在未推送列表
        assert!(run_git(Some(&work), &["add".into(), "-A".into()]).unwrap().ok);
        assert!(run_git(Some(&work), &["commit".into(), "-m".into(), "本地提交".into()]).unwrap().ok);
        let d = detail(&s1.dir);
        assert!(d.changes.is_empty());
        assert_eq!(d.unpushed.len(), 1);
        assert_eq!(d.unpushed[0].message, "本地提交");

        let _ = std::fs::remove_dir_all(&root);
    }
}