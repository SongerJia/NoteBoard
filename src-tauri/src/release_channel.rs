//! 发布渠道：GitHub 主仓库与腾讯云 CNB 镜像。
//! 检查更新、安装包、字体包与官方插件均按设置中的渠道选择下载来源；
//! 官方资源统一以 GitHub 下载地址登记，切换到 CNB 时只替换固定前缀，不接受任意外部地址。
//! fork: 应用更新发布在本 fork 的 GitHub 仓库（SongerJia/NoteBoard，标签 nb-v0.9.13.1），
//! 字体包/插件仍从上游仓库下载，因此下载前缀分为应用更新（APP_GITHUB_DOWNLOAD_BASE）与上游资源（GITHUB_DOWNLOAD_BASE）。

/// GitHub Release 附件下载前缀（上游官方字体包 / 插件资源）
pub const GITHUB_DOWNLOAD_BASE: &str = "https://github.com/CrazyFigure/NoteBoard/releases/download/";
/// fork 仓库应用更新安装包（安装版 / 便携版 / .sig）的 GitHub Release 下载前缀
pub const APP_GITHUB_DOWNLOAD_BASE: &str = "https://github.com/SongerJia/NoteBoard/releases/download/";
/// CNB 镜像 Release 附件下载前缀（由 GitHub Actions 同步，文件名与 tag 保持一致）
pub const CNB_DOWNLOAD_BASE: &str = "https://cnb.cool/crazy-figure/NoteBoard/-/releases/download/";

const GITHUB_REPO_URL: &str = "https://github.com/SongerJia/NoteBoard";
const CNB_REPO_URL: &str = "https://cnb.cool/crazy-figure/NoteBoard";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReleaseChannel {
    Github,
    Cnb,
}

impl ReleaseChannel {
    /// 返回设置与 IPC 使用的渠道值。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Github => "github",
            Self::Cnb => "cnb",
        }
    }

    /// 设置值只认 "cnb"，缺失或未知值一律回到默认 GitHub
    pub fn from_setting(value: &str) -> Self {
        if value.trim().eq_ignore_ascii_case("cnb") {
            Self::Cnb
        } else {
            Self::Github
        }
    }

    /// 每次网络操作前读取设置，切换渠道后无需重启即可生效
    pub fn current() -> Self {
        Self::from_setting(&crate::settings::model::load().system.update_channel)
    }

    /// 仓库主页
    pub fn repo_url(self) -> &'static str {
        match self {
            Self::Github => GITHUB_REPO_URL,
            Self::Cnb => CNB_REPO_URL,
        }
    }

    /// Release 列表接口：fork 版本的发布只在本仓库 GitHub Releases（CNB 未镜像 fork 构建），
    /// 两个渠道都查询 fork 仓库，避免把上游版本误判为可更新版本。
    pub fn release_list_url(self, page_size: usize) -> String {
        let _ = self;
        format!("https://api.github.com/repos/SongerJia/NoteBoard/releases?per_page={page_size}")
    }

    /// Release 列表请求的 Accept 头（GitHub Releases API 统一用 vnd.github+json）
    pub fn release_list_accept(self) -> &'static str {
        let _ = self;
        "application/vnd.github+json"
    }

    /// 单个版本的 Release 页面；CNB 接口不返回 html_url，按固定格式拼接
    pub fn release_page_url(self, tag: &str) -> String {
        match self {
            Self::Github => format!("{GITHUB_REPO_URL}/releases/tag/{tag}"),
            Self::Cnb => format!("{CNB_REPO_URL}/-/releases/tag/{tag}"),
        }
    }

    /// 把登记的 GitHub 附件地址换成当前渠道地址；非官方前缀原样返回，由调用方继续校验
    pub fn rewrite_download_url(self, github_url: &str) -> String {
        match (self, github_url.strip_prefix(GITHUB_DOWNLOAD_BASE)) {
            (Self::Cnb, Some(rest)) => format!("{CNB_DOWNLOAD_BASE}{rest}"),
            _ => github_url.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_setting_falls_back_to_github() {
        assert_eq!(ReleaseChannel::from_setting(""), ReleaseChannel::Github);
        assert_eq!(ReleaseChannel::from_setting("gitee"), ReleaseChannel::Github);
        assert_eq!(ReleaseChannel::from_setting("CNB"), ReleaseChannel::Cnb);
    }

    #[test]
    fn cnb_rewrites_only_official_download_prefix() {
        let font = format!("{GITHUB_DOWNLOAD_BASE}fonts-v1.0.0/NoteBoard-fontpack-core-v1.0.0.zip");
        assert_eq!(
            ReleaseChannel::Cnb.rewrite_download_url(&font),
            "https://cnb.cool/crazy-figure/NoteBoard/-/releases/download/fonts-v1.0.0/NoteBoard-fontpack-core-v1.0.0.zip"
        );
        assert_eq!(ReleaseChannel::Github.rewrite_download_url(&font), font);
        assert_eq!(ReleaseChannel::Cnb.rewrite_download_url("https://example.com/a.zip"), "https://example.com/a.zip");
    }

    #[test]
    fn cnb_release_urls_follow_mirror_layout() {
        assert_eq!(
            ReleaseChannel::Cnb.release_page_url("v0.7.2"),
            "https://cnb.cool/crazy-figure/NoteBoard/-/releases/tag/v0.7.2"
        );
    }

    #[test]
    fn app_update_lists_fork_github_releases_for_both_channels() {
        // fork 只在 SongerJia/NoteBoard 发版；两个渠道都查 fork 的 GitHub Releases，避免混入上游版本
        for channel in [ReleaseChannel::Github, ReleaseChannel::Cnb] {
            assert_eq!(
                channel.release_list_url(30),
                "https://api.github.com/repos/SongerJia/NoteBoard/releases?per_page=30"
            );
            assert_eq!(channel.release_list_accept(), "application/vnd.github+json");
        }
        assert_eq!(ReleaseChannel::Github.repo_url(), "https://github.com/SongerJia/NoteBoard");
        // 应用更新下载前缀必须是 fork 仓库；不会被子系统的 CNB 改写误改
        assert!(APP_GITHUB_DOWNLOAD_BASE.starts_with("https://github.com/SongerJia/NoteBoard/releases/download/"));
        assert_eq!(
            ReleaseChannel::Cnb.rewrite_download_url("https://github.com/SongerJia/NoteBoard/releases/download/nb-v0.9.13.1/a.exe"),
            "https://github.com/SongerJia/NoteBoard/releases/download/nb-v0.9.13.1/a.exe"
        );
    }
}
