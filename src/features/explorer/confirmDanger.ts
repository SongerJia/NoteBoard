// 批量操作的危险确认：桌面端用原生对话框，网页端回退 window.confirm
import { isTauri } from '@tauri-apps/api/core';

export async function confirmDanger(message: string, title = '确认操作'): Promise<boolean> {
  if (isTauri()) {
    try {
      const { ask } = await import('@tauri-apps/plugin-dialog');
      return await ask(message, { title, kind: 'warning', okLabel: '继续', cancelLabel: '取消' });
    } catch {
      return false;
    }
  }
  return window.confirm(message);
}