// 任务与多维表格的联动目标记忆 + 「在表格中查看」定位
//
// 目标在同步成功后写入本地（路径 + 标题）；表格未保存（无路径）时仅本次会话可用。

import { useWindowStore } from '../../stores/windowStore';
import { openDocument } from '../editor-code/orchestration/openDocument';
import { pathKey } from '../explorer/pathUtils';
import { requestBitableRecord } from '../bitable/recordOpenRequests';
import { showToast } from '../../stores/toastStore';
import { pathExists } from '../../core/ipc/commands';

const STORE_KEY = 'nb.tasks.bitableTarget';

export interface TaskBitableTarget {
  key: string;
  path: string | null;
  displayName: string;
  title: string;
}

export function saveTaskBitableTarget(target: TaskBitableTarget): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(target));
  } catch {
    // 隐私模式等场景忽略
  }
}

/** 清除联动目标（目标表格已删除时调用，避免死引用） */
export function clearTaskBitableTarget(): void {
  try {
    localStorage.removeItem(STORE_KEY);
  } catch {
    // ignore
  }
}

// ── 同步状态 ──

const SYNC_STATUS_KEY = 'nb.tasks.syncStatus';

export interface SyncStatus {
  /** 上次同步时间（毫秒） */
  lastSyncedAt: number;
  /** 上次同步时的任务数 */
  lastSyncedCount: number;
}

export function saveSyncStatus(status: SyncStatus): void {
  try {
    localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify(status));
  } catch {
    // ignore
  }
}

export function loadSyncStatus(): SyncStatus | null {
  try {
    const raw = localStorage.getItem(SYNC_STATUS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.lastSyncedAt !== 'number') return null;
    return {
      lastSyncedAt: parsed.lastSyncedAt,
      lastSyncedCount: typeof parsed.lastSyncedCount === 'number' ? parsed.lastSyncedCount : 0,
    };
  } catch {
    return null;
  }
}

export function loadTaskBitableTarget(): TaskBitableTarget | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.key !== 'string') return null;
    return {
      key: parsed.key,
      path: typeof parsed.path === 'string' ? parsed.path : null,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '多维表格',
      title: typeof parsed.title === 'string' ? parsed.title : '任务表格',
    };
  } catch {
    return null;
  }
}

/** 在同步的目标表格中定位到该任务对应的行（打开记录面板） */
export async function locateTaskInBitable(taskId: string): Promise<boolean> {
  const target = loadTaskBitableTarget();
  if (!target) return false;

  let key = target.key;
  if (!useWindowStore.getState().tabs.some((tab) => tab.key === key)) {
    if (!target.path) {
      showToast('任务表格尚未保存，保存后才能再次定位', 'info');
      return false;
    }
    // 文件已删除：清除死引用并提示重新同步
    try {
      const exists = await pathExists(target.path);
      if (!exists.exists) {
        clearTaskBitableTarget();
        showToast('原任务表格已删除，请重新同步以新建表格', 'warning');
        return false;
      }
    } catch {
      // 校验失败时继续尝试打开
    }
    const opened = await openDocument(target.path);
    if (opened === 'failed') {
      showToast('任务表格已删除或无法打开，请重新同步', 'warning');
      return false;
    }
    const tab = useWindowStore
      .getState()
      .tabs.find((item) => item.path && pathKey(item.path) === pathKey(target.path as string));
    if (!tab) return false;
    key = tab.key;
  }

  useWindowStore.getState().activateTab(key);
  requestBitableRecord(key, `task-${taskId}`);
  return true;
}