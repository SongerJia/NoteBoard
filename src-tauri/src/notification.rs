// NoteBoard 系统通知
//
// 只做最小封装：把标题/正文交给 tauri-plugin-notification，桌面端发送系统通知。
// 任务到期提醒的调度与去重在前端完成（见 features/tasks/taskReminderScheduler.ts）。

use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

/// 发送一条系统通知；系统不支持时返回原因而不是抛错，避免打断调度逻辑
#[tauri::command]
pub fn send_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    let body = body.trim();
    if body.is_empty() {
        return Err("通知内容为空".to_string());
    }
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|error| format!("发送通知失败：{error}"))?;
    Ok(())
}