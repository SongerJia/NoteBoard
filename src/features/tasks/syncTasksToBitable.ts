// 任务 → 多维表格单向同步
//
// 语义（已与用户确认）：
// - 目标：当前打开的多维表格；没有则自动新建一个默认「项目与任务」表格；
// - 幂等：任务行的 id 固定为 `task-<taskId>`，重复同步只更新同一行；
// - 以任务为准：同步会覆盖这些行的名称/状态/优先级/截止日期；
//   表格里手工改这些字段后，下次同步会被任务值覆盖（单向语义）；
// - 任务被删除后，对应同步行会一并移除；用户手工创建且 id 不以 task- 开头的行不受影响。

import type { BitableColumn, BitableDocument, BitableRow } from '../bitable/bitableTypes';
import { createDefaultBitableDocument, parseBitableDocument, serializeBitableDocument } from '../bitable/bitableConverter';
import { useDocumentStore } from '../../stores/documentStore';
import { useWindowStore } from '../../stores/windowStore';
import { newBitable } from '../welcome/welcomeActions';
import type { Task, TaskPriority } from './tasksStore';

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
}

/** 纯函数：把任务合并进表格文档（便于测试；不触碰存储与界面） */
export function mergeTasksIntoBitable(doc: BitableDocument, tasks: Task[]): MergeResult {
  const nameCol = findColumn(doc, 'name', ['任务名称', '名称', '标题']);
  const statusCol = findColumn(doc, 'status', ['状态']);
  const priorityCol = findColumn(doc, 'priority', ['优先级']);
  const dueDateCol = findColumn(doc, 'dueDate', ['截止', '到期']);
  const notesCol = findColumn(doc, 'notes', ['说明', '备注']);

  const byId = new Map(doc.rows.map((row) => [row.id, row]));
  const taskIds = new Set(tasks.map((task) => task.id));
  let synced = 0;

  for (const task of tasks) {
    const rowId = `${ROW_PREFIX}${task.id}`;
    const existing = byId.get(rowId);
    const row: BitableRow = existing ? { ...existing } : { id: rowId, _createdAt: Date.now() };

    if (nameCol) row[nameCol.id] = task.title;
    if (statusCol) {
      row[statusCol.id] = task.done
        ? pickOption(statusCol, ['已完成', '完成', 'done'])
        : pickOption(statusCol, ['未开始', '待办', 'todo', '未处理']);
    }
    if (priorityCol) row[priorityCol.id] = pickOption(priorityCol, priorityLabel(task.priority));
    if (dueDateCol) row[dueDateCol.id] = task.dueDate ?? '';
    if (notesCol && !existing) {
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

  return { doc, synced, removed };
}

export interface SyncResult {
  key: string;
  title: string;
  created: boolean;
  synced: number;
  removed: number;
}

/** 找到目标表格：优先当前活动标签，其次任意已打开的多维表格；没有则新建 */
function resolveTargetKey(): { key: string; created: boolean } | null {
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
  const target = resolveTargetKey();
  if (!target) throw new Error('无法定位或新建多维表格');

  const docStore = useDocumentStore.getState();
  const content = docStore.getDocument(target.key)?.content ?? '';
  const doc = content.trim() ? parseBitableDocument(content) : createDefaultBitableDocument('任务清单');

  const merged = mergeTasksIntoBitable(doc, tasks);
  docStore.setContent(target.key, serializeBitableDocument(merged.doc));
  useWindowStore.getState().setTabDirty(target.key, true);
  useWindowStore.getState().activateTab(target.key);

  return {
    key: target.key,
    title: merged.doc.title || '多维表格',
    created: target.created,
    synced: merged.synced,
    removed: merged.removed,
  };
}