// 任务 ↔ 多维表格双向合并
//
// 语义（已与用户确认）：
// - 目标：当前打开的多维表格；没有则自动新建一个默认「项目与任务」表格；
// - 幂等：任务行的 id 固定为 `task-<taskId>`，重复同步只更新同一行；
// - 双向字段级合并：每个字段独立比较任务与表格的时间戳，新者胜——
//   推送时，若表格行 `_updatedAt` 比任务 `updatedAt` 更新，保留表格值不覆盖（冲突计数）；
//   拉取时，若表格行比任务新，回读表格值到任务；
//   任务被删除后，对应同步行会一并移除；用户手工创建且 id 不以 task- 开头的行不受影响。

import type { BitableColumn, BitableDocument, BitableRow } from '../bitable/bitableTypes';
import { createDefaultBitableDocument, parseBitableDocument, serializeBitableDocument } from '../bitable/bitableConverter';
import { useDocumentStore } from '../../stores/documentStore';
import { useWindowStore } from '../../stores/windowStore';
import { newBitable } from '../welcome/welcomeActions';
import type { Task, TaskPriority } from './tasksStore';
import { useTasksStore } from './tasksStore';
import { loadTaskBitableTarget, clearTaskBitableTarget, saveTaskBitableTarget, saveSyncStatus } from './taskBitableTarget';
import { pathKey } from '../explorer/pathUtils';
import { pathExists } from '../../core/ipc/commands';
import { showToast } from '../../stores/toastStore';
import { openDocument } from '../editor-code/orchestration/openDocument';

const ROW_PREFIX = 'task-';

function findColumn(doc: BitableDocument, key: string, hints: string[]): BitableColumn | undefined {
  return (
    doc.columns.find((column) => column.key === key) ??
    doc.columns.find((column) => hints.some((hint) => column.name.includes(hint)))
  );
}

function pickOption(column: BitableColumn, hints: string[]): string | undefined {
  const options = column.options ?? [];
  const byLabel = options.find((option) => hints.some((hint) => option.label.includes(hint)));
  return (byLabel ?? options[0])?.id;
}

function priorityLabel(priority: TaskPriority): string[] {
  if (priority === 'high') return ['高', 'P0'];
  if (priority === 'low') return ['低', 'P2'];
  return ['中', 'P1'];
}

export interface MergeResult {
  doc: BitableDocument;
  synced: number;
  removed: number;
  /** 冲突数：表格更新更晚，保留表格值的任务数 */
  conflicts: number;
}

/** 纯函数：把任务合并进表格文档（便于测试；不触碰存储与界面） */
export function mergeTasksIntoBitable(doc: BitableDocument, tasks: Task[]): MergeResult {
  const nameCol = findColumn(doc, 'name', ['任务名称', '名称', '标题']);
  const statusCol = findColumn(doc, 'status', ['状态']);
  const priorityCol = findColumn(doc, 'priority', ['优先级']);
  const startDateCol = findColumn(doc, 'startDate', ['开始', '起始', '开始日期']);
  const dueDateCol = findColumn(doc, 'dueDate', ['截止', '到期']);
  const notesCol = findColumn(doc, 'notes', ['说明', '备注']);

  const byId = new Map(doc.rows.map((row) => [row.id, row]));
  const taskIds = new Set(tasks.map((task) => task.id));
  let synced = 0;
  let conflicts = 0;

  for (const task of tasks) {
    const rowId = `${ROW_PREFIX}${task.id}`;
    const existing = byId.get(rowId);
    const taskUpdated = task.updatedAt ?? task.createdAt;

    // 双向合并：已存在的行，若表格更新更晚，保留表格值不覆盖（避免吞掉表格手工改动）
    if (existing) {
      const rowUpdated = typeof existing._updatedAt === 'number' ? existing._updatedAt : 0;
      if (rowUpdated > taskUpdated) {
        conflicts += 1;
        continue;
      }
    }

    // 新建行或任务更新更晚：用任务值覆盖
    const row: BitableRow = existing ? { ...existing } : { id: rowId, _createdAt: Date.now() };

    if (nameCol) row[nameCol.id] = task.title;
    if (statusCol) {
      row[statusCol.id] = task.done
        ? pickOption(statusCol, ['已完成', '完成', 'done'])
        : pickOption(statusCol, ['未开始', '待办', 'todo', '未处理']);
    }
    if (priorityCol) row[priorityCol.id] = pickOption(priorityCol, priorityLabel(task.priority));
    if (startDateCol) row[startDateCol.id] = task.startDate ?? '';
    if (dueDateCol) row[dueDateCol.id] = task.dueDate ?? '';
    // 备注字段每次同步都更新（去掉 !existing 限制，关联文档变化时同步反映）
    if (notesCol) {
      row[notesCol.id] = task.docPath ? `来自任务中心 · 关联文档：${task.docPath}` : '来自任务中心';
    }
    row._updatedAt = Date.now();

    if (existing) {
      // 更新原数组里的同一行，保证重复同步是幂等更新
      const index = doc.rows.findIndex((item) => item.id === rowId);
      if (index >= 0) doc.rows[index] = row;
      else doc.rows.push(row);
    } else {
      doc.rows.push(row);
    }
    byId.set(rowId, row);
    synced += 1;
  }

  // 清理已删除任务对应的同步行（只动 task- 前缀的行）
  const before = doc.rows.length;
  doc.rows = doc.rows.filter((row) => {
    if (!row.id.startsWith(ROW_PREFIX)) return true;
    return taskIds.has(row.id.slice(ROW_PREFIX.length));
  });
  const removed = before - doc.rows.length;

  return { doc, synced, removed, conflicts };
}


export interface PullResult {
  updated: number;
}

/** 判断表格状态选项是否表示「已完成」 */
function optionIsDone(column: BitableColumn | undefined, value: unknown): boolean {
  if (!column || typeof value !== 'string') return false;
  const option = (column.options ?? []).find((item) => item.id === value);
  if (!option) return false;
  return option.label.includes('完成') || option.id.toLowerCase().includes('done');
}

/** 由表格优先级选项反推任务优先级 */
function optionToPriority(column: BitableColumn | undefined, value: unknown): TaskPriority | null {
  if (!column || typeof value !== 'string') return null;
  const option = (column.options ?? []).find((item) => item.id === value);
  if (!option) return null;
  const label = `${option.label}${option.id}`;
  if (label.includes('高') || label.toLowerCase().includes('p0')) return 'high';
  if (label.includes('低') || label.toLowerCase().includes('p2')) return 'low';
  return 'normal';
}

/**
 * 表格 → 任务：按时间戳回读（行 `_updatedAt` 比任务 `updatedAt` 更新时才覆盖）。
 * 双向合并的拉取方向——仅在目标表格已打开时读取，避免与未保存的表格内容冲突；表格关闭时不读盘。
 */
export async function pullTasksFromBitable(): Promise<PullResult> {
  const target = loadTaskBitableTarget();
  if (!target) return { updated: 0 };

  const windowState = useWindowStore.getState();
  const tab =
    windowState.tabs.find((item) => item.key === target.key) ??
    (target.path
      ? windowState.tabs.find((item) => item.path && pathKey(item.path) === pathKey(target.path as string))
      : undefined);
  if (!tab) {
    // 目标表格未打开：若文件已删除，清除死引用并提示重新同步
    if (target.path) {
      try {
        const exists = await pathExists(target.path);
        if (!exists.exists) {
          clearTaskBitableTarget();
          showToast('任务表格已删除，重新同步可新建', 'info');
        }
      } catch {
        // 校验失败不阻断
      }
    }
    return { updated: 0 };
  }

  const content = useDocumentStore.getState().getDocument(tab.key)?.content ?? '';
  if (!content.trim()) return { updated: 0 };

  const doc = parseBitableDocument(content);
  const nameCol = findColumn(doc, 'name', ['任务名称', '名称', '标题']);
  const statusCol = findColumn(doc, 'status', ['状态']);
  const priorityCol = findColumn(doc, 'priority', ['优先级']);
  const startDateCol = findColumn(doc, 'startDate', ['开始', '起始', '开始日期']);
  const dueDateCol = findColumn(doc, 'dueDate', ['截止', '到期']);

  const tasks = useTasksStore.getState().tasks;
  const byId = new Map(tasks.map((task) => [task.id, task]));
  let updated = 0;

  for (const row of doc.rows) {
    if (!row.id.startsWith(ROW_PREFIX)) continue;
    const task = byId.get(row.id.slice(ROW_PREFIX.length));
    if (!task) continue;

    const rowUpdated = typeof row._updatedAt === 'number' ? row._updatedAt : 0;
    const taskUpdated = task.updatedAt ?? task.createdAt;
    if (rowUpdated <= taskUpdated) continue; // 任务更新更晚：保留任务值，等待下次推送

    const patch: Partial<Pick<Task, 'title' | 'done' | 'startDate' | 'dueDate' | 'priority'>> = {};
    if (nameCol && typeof row[nameCol.id] === 'string' && row[nameCol.id] !== task.title) {
      patch.title = row[nameCol.id] as string;
    }
    if (statusCol) {
      const done = optionIsDone(statusCol, row[statusCol.id]);
      if (done !== task.done) patch.done = done;
    }
    if (priorityCol) {
      const priority = optionToPriority(priorityCol, row[priorityCol.id]);
      if (priority && priority !== task.priority) patch.priority = priority;
    }
    if (startDateCol) {
      const raw = row[startDateCol.id];
      const startDate = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
      if (startDate !== task.startDate) patch.startDate = startDate;
    }
    if (dueDateCol) {
      const raw = row[dueDateCol.id];
      const dueDate = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
      if (dueDate !== task.dueDate) patch.dueDate = dueDate;
    }

    if (Object.keys(patch).length === 0) continue;
    useTasksStore.getState().applyExternalUpdate(task.id, patch, rowUpdated);
    updated += 1;
  }

  return { updated };
}

export interface SyncResult {
  key: string;
  title: string;
  created: boolean;
  synced: number;
  removed: number;
  /** 冲突数：表格更新更晚，保留表格值的任务数 */
  conflicts: number;
}

/** 找到目标表格：优先用户指定的目标（自动打开），其次当前活动标签，再次任意已打开的多维表格；没有则新建 */
async function resolveTargetKey(): Promise<{ key: string; created: boolean } | null> {
  // 优先用户指定的联动目标
  const remembered = loadTaskBitableTarget();
  if (remembered?.path) {
    try {
      const exists = await pathExists(remembered.path);
      if (exists.exists) {
        const windowState = useWindowStore.getState();
        const openTab =
          windowState.tabs.find((t) => t.key === remembered.key) ??
          windowState.tabs.find((t) => t.path && pathKey(t.path) === pathKey(remembered.path));
        if (openTab) return { key: openTab.key, created: false };
        // 目标未打开：自动打开
        const opened = await openDocument(remembered.path);
        if (opened !== 'failed') {
          const tab = useWindowStore.getState().tabs.find((t) => t.path && pathKey(t.path) === pathKey(remembered.path));
          if (tab) return { key: tab.key, created: false };
        }
      } else {
        // 文件已删除：清除死引用，回退自动选择
        clearTaskBitableTarget();
        showToast('原任务表格已删除，将使用其他表格', 'info');
      }
    } catch {
      // 校验/打开失败，继续自动选择
    }
  }

  const windowState = useWindowStore.getState();
  const active = windowState.activeKey ? windowState.getTab(windowState.activeKey) : null;
  if (active?.kind === 'bitable') return { key: active.key, created: false };

  const opened = windowState.tabs.find((tab) => tab.kind === 'bitable' && !tab.toolKind);
  if (opened) return { key: opened.key, created: false };

  const before = new Set(windowState.tabs.map((tab) => tab.key));
  newBitable();
  const after = useWindowStore.getState();
  const createdTab = after.tabs.find((tab) => tab.kind === 'bitable' && !before.has(tab.key));
  return createdTab ? { key: createdTab.key, created: true } : null;
}

/** 同步任务到多维表格；失败抛错由调用方提示 */
export async function syncTasksToBitable(tasks: Task[]): Promise<SyncResult> {
  // 目标有效性预检：记住的联动目标若文件已删除，清除死引用
  const remembered = loadTaskBitableTarget();
  if (remembered?.path) {
    try {
      const result = await pathExists(remembered.path);
      if (!result.exists) {
        clearTaskBitableTarget();
        showToast('原任务表格已删除，将重新同步', 'info');
      }
    } catch {
      // 校验失败不阻断同步流程
    }
  }

  const target = await resolveTargetKey();
  if (!target) throw new Error('无法定位或新建多维表格');

const docStore = useDocumentStore.getState();
  const existingDoc = docStore.getDocument(target.key);
  if (!existingDoc) throw new Error('目标表格尚未加载完成，请稍后重试');
  // 会话恢复中的已保存表格可能尚未加载完成（tab 有 path 但 content 为空）：此时写空表会覆盖原内容，先挡住；
  // 新建的未保存表格（content 为空、无 path）则直接创建默认表格。
  const targetTab = useWindowStore.getState().getTab(target.key);
  const isSaved = Boolean(targetTab?.path);
  const content = existingDoc.content;
  if (content == null && isSaved) {
    throw new Error('目标表格尚未加载完成，请稍后重试');
  }
  const doc = content?.trim() ? parseBitableDocument(content) : createDefaultBitableDocument('任务清单');

  const merged = mergeTasksIntoBitable(doc, tasks);
  docStore.setContent(target.key, serializeBitableDocument(merged.doc));
useWindowStore.getState().setTabDirty(target.key, true);
  useWindowStore.getState().activateTab(target.key);

  // 记住联动目标，供任务行「在表格中查看」定位
  const tab = useWindowStore.getState().getTab(target.key);
  saveTaskBitableTarget({
    key: target.key,
    path: tab?.path ?? null,
    displayName: tab?.displayName ?? '多维表格',
    title: merged.doc.title || '多维表格',
  });
  // 记录同步状态，供面板显示「上次同步 / 待同步」
  saveSyncStatus({ lastSyncedAt: Date.now(), lastSyncedCount: tasks.length });

  return {
    key: target.key,
    title: merged.doc.title || '多维表格',
    created: target.created,
    synced: merged.synced,
    removed: merged.removed,
    conflicts: merged.conflicts,
  };
}