// NoteBoard 同步与备份 IPC 命令

use super::backend::Backend;
use super::backup;
use super::config::{self, GitSyncSettings, ProviderConfig, SyncConfigFile};
use super::gitsync;
use super::scheduler::{self, Job};
use super::trash;
use super::types::{BackupInfo, SyncStatus, TrashItem};
use std::path::PathBuf;

fn sched() -> Result<std::sync::Arc<scheduler::Scheduler>, String> {
    scheduler::get().ok_or_else(|| "同步服务尚未启动".to_string())
}

/// 已设置的同步目录（回收站与备份恢复需要）
fn root_of(cfg: &SyncConfigFile) -> Result<PathBuf, String> {
    let root = cfg.sync.root_dir.trim();
    if root.is_empty() {
        return Err("尚未设置同步文件夹".to_string());
    }
    let p = PathBuf::from(root);
    if !p.is_dir() {
        return Err(format!("同步文件夹不存在：{}", root));
    }
    Ok(p)
}

#[tauri::command]
pub fn sync_get_config() -> SyncConfigFile {
    scheduler::current_config()
}

/// 保存配置：数值做合理范围校正，设备 ID 以本机为准
#[tauri::command]
pub fn sync_save_config(config: SyncConfigFile) -> Result<SyncConfigFile, String> {
    let current = scheduler::current_config();
    let mut cfg = config;
    cfg.device_id = current.device_id.clone();
    cfg.sync.interval_minutes = cfg.sync.interval_minutes.clamp(1, 24 * 60);
    cfg.sync.trash_days = cfg.sync.trash_days.min(3650);
    cfg.backup.interval_hours = cfg.backup.interval_hours.clamp(1, 24 * 30);
    cfg.backup.keep_count = cfg.backup.keep_count.min(1000);
    cfg.sync.root_dir = cfg.sync.root_dir.trim().to_string();
    if cfg.sync.device_name.trim().is_empty() {
        cfg.sync.device_name = config::default_device_name();
    }
    // Git 同步配置：只做首尾空白校正；分支留空时回落到 main
    cfg.git_sync.dir = cfg.git_sync.dir.trim().to_string();
    cfg.git_sync.remote_url = cfg.git_sync.remote_url.trim().to_string();
    cfg.git_sync.branch = cfg.git_sync.branch.trim().to_string();
    if cfg.git_sync.branch.is_empty() {
        cfg.git_sync.branch = "main".to_string();
    }
    cfg.git_sync.author_name = cfg.git_sync.author_name.trim().to_string();
    cfg.git_sync.author_email = cfg.git_sync.author_email.trim().to_string();
    // 历史记录为跨设备同步时，关闭同步、更换同步目录或远端前先把旧目录中的历史迁回本机
    crate::history::service::before_sync_config_saved(&current, &cfg);
    config::save(&cfg)?;
    if let Ok(s) = sched() {
        s.set_config(cfg.clone());
    }
    Ok(cfg)
}

/// 测试远端连接（不保存配置）
#[tauri::command]
pub async fn sync_test_connection(provider: ProviderConfig) -> Result<String, String> {
    let mut backend = Backend::new(&provider).map_err(|e| e.message)?;
    backend.test().await.map_err(|e| e.message)
}

/// 立即同步（结果通过事件返回）
#[tauri::command]
pub fn sync_now() -> Result<(), String> {
    let cfg = scheduler::current_config();
    if !cfg.sync.enabled {
        return Err("请先开启多端同步".to_string());
    }
    root_of(&cfg)?;
    sched()?.request_sync("manual");
    Ok(())
}

#[tauri::command]
pub fn sync_get_status() -> Result<SyncStatus, String> {
    Ok(sched()?.status())
}

/// 确认或取消首次同名文件更新，真正执行仍由唯一的后台调度线程完成。
#[tauri::command]
pub fn sync_resolve_updates(id: String, accept: bool) -> Result<(), String> {
    sched()?.resolve_updates(&id, accept)
}

#[tauri::command]
pub fn sync_trash_list() -> Result<Vec<TrashItem>, String> {
    let cfg = scheduler::current_config();
    let root = root_of(&cfg)?;
    Ok(trash::list_items(&root, cfg.sync.trash_days, cfg.sync.trash_enabled))
}

/// 恢复回收站条目，返回恢复后的绝对路径
#[tauri::command]
pub fn sync_trash_restore(id: String) -> Result<String, String> {
    let cfg = scheduler::current_config();
    let root = root_of(&cfg)?;
    let restored = trash::restore(&root, &id)?;
    if let Some(s) = scheduler::get() {
        s.notify_change();
    }
    Ok(restored)
}

#[tauri::command]
pub fn sync_trash_delete(id: String) -> Result<(), String> {
    let cfg = scheduler::current_config();
    let root = root_of(&cfg)?;
    trash::delete_item(&root, &id)?;
    if let Some(s) = scheduler::get() {
        s.notify_change();
    }
    Ok(())
}

#[tauri::command]
pub fn sync_trash_empty() -> Result<u32, String> {
    let cfg = scheduler::current_config();
    let root = root_of(&cfg)?;
    let n = trash::empty(&root)?;
    if let Some(s) = scheduler::get() {
        s.notify_change();
    }
    Ok(n)
}

/// 立即备份（结果通过事件返回）
#[tauri::command]
pub fn backup_now() -> Result<(), String> {
    let cfg = scheduler::current_config();
    root_of(&cfg)?;
    sched()?.request_backup("manual");
    Ok(())
}

#[tauri::command]
pub async fn backup_list() -> Result<Vec<BackupInfo>, String> {
    let cfg = scheduler::current_config();
    backup::list_backups(&cfg).await.map_err(|e| e.message)
}

#[tauri::command]
pub async fn backup_delete(name: String) -> Result<(), String> {
    let cfg = scheduler::current_config();
    backup::delete_backup(&cfg, &name).await.map_err(|e| e.message)
}

/// 恢复备份：target_dir 为空表示恢复到同步目录（在同步线程中串行执行，避免与同步交叉）
#[tauri::command]
pub async fn backup_restore(name: String, target_dir: Option<String>) -> Result<String, String> {
    let cfg = scheduler::current_config();
    match target_dir.filter(|d| !d.trim().is_empty()) {
        Some(dir) => {
            let p = PathBuf::from(dir.trim());
            if !p.is_dir() {
                return Err("目标文件夹不存在".to_string());
            }
            let out = backup::restore_to_dir(&cfg, &name, &p).await.map_err(|e| e.message)?;
            Ok(format!("已解压到：{}", out))
        }
        None => {
            root_of(&cfg)?;
            let (tx, rx) = std::sync::mpsc::channel();
            sched()?.push_job(Job::RestoreToRoot { name, reply: tx });
            tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|_| "恢复任务被中断".to_string())?)
                .await
                .map_err(|e| e.to_string())?
        }
    }
}

// ── Git 同步（项目式：git 提交 / 拉取 / 推送到 GitHub 仓库） ──

/// 读取笔记文件夹的 Git 状态（是否仓库、未提交改动数、领先/落后、最近提交）
#[tauri::command]
pub fn gitsync_status(dir: String) -> gitsync::GitSyncStatus {
    gitsync::status(&dir)
}

/// Git 详情（标题栏 Git 弹窗用）：整体状态 + 未提交改动列表 + 未推送提交列表
#[tauri::command]
pub fn gitsync_detail(dir: String) -> gitsync::GitSyncDetail {
    gitsync::detail(&dir)
}

/// 测试 Git 远端仓库与访问令牌（不要求文件夹已初始化）
#[tauri::command]
pub async fn gitsync_test(settings: GitSyncSettings) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || gitsync::test(&settings))
        .await
        .map_err(|e| format!("Git 连接测试失败：{}", e))?
}

/// 执行一次 Git 同步：提交本地改动 → 拉取并合并远端 → 推送
#[tauri::command]
pub async fn gitsync_run(settings: GitSyncSettings, message: Option<String>) -> Result<gitsync::GitSyncReport, String> {
    tauri::async_runtime::spawn_blocking(move || gitsync::run(&settings, message.as_deref()))
        .await
        .map_err(|e| format!("Git 同步失败：{}", e))?
}
