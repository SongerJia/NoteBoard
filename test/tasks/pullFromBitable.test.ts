// 表格 → 任务回读：按时间戳合并（表格更新更晚才覆盖任务）

import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultBitableDocument, serializeBitableDocument } from '../../src/features/bitable/bitableConverter';
import { useDocumentStore } from '../../src/stores/documentStore';
import { useWindowStore, type Tab } from '../../src/stores/windowStore';
import { useTasksStore, type Task } from '../../src/features/tasks/tasksStore';
import { pullTasksFromBitable } from '../../src/features/tasks/syncTasksToBitable';
import { saveTaskBitableTarget } from '../../src/features/tasks/taskBitableTarget';

const KEY = 't';

function bitableTab(): Tab {
  return {
    key: KEY,
    displayName: '任务表.bitable',
    path: null,
    kind: 'bitable',
    language: 'json',
    isDirty: false,
    isPreview: false,
    viewMode: null,
    externalStatus: null,
    isDetached: false,
  };
}

function seedTable(rowUpdatedAt: number): void {
  const doc = createDefaultBitableDocument('任务表');
  doc.rows = [
    {
      id: 'task-a',
      col_name: '表格改标题',
      col_status: 'opt_done',
      col_priority: 'p_p0',
      col_dueDate: '2026-12-30',
      _updatedAt: rowUpdatedAt,
    },
  ];
  useDocumentStore.getState().upsertFromPayload({
    key: KEY,
    displayName: '任务表.bitable',
    dirPath: '',
    kind: 'bitable',
    language: 'json',
    content: serializeBitableDocument(doc),
    encoding: 'utf8',
    eol: 'lf',
    size: 1,
    mtime: 0,
    readonly: false,
  });
}

function seedTask(updatedAt: number): void {
  const task: Task = {
    id: 'a',
    title: '旧标题',
    done: false,
    createdAt: 1,
    priority: 'normal',
    updatedAt,
  };
  useTasksStore.setState({ tasks: [task], panelOpen: false });
}

describe('pullTasksFromBitable', () => {
  beforeEach(() => {
    localStorage.clear();
    useWindowStore.setState({ tabs: [], activeKey: null, closedTabs: [], pendingCloseKeys: [], isWindowClosing: false });
    useDocumentStore.getState().clear?.();
    useTasksStore.setState({ tasks: [], panelOpen: false });
    useWindowStore.setState({ tabs: [bitableTab()], activeKey: KEY });
    saveTaskBitableTarget({ key: KEY, path: null, displayName: '任务表.bitable', title: '任务表' });
  });

  it('表格更新更晚时覆盖任务字段', async () => {
    seedTable(2000);
    seedTask(1000);
    const result = await pullTasksFromBitable();

    expect(result.updated).toBe(1);
    const task = useTasksStore.getState().tasks[0];
    expect(task.title).toBe('表格改标题');
    expect(task.done).toBe(true);
    expect(task.priority).toBe('high');
    expect(task.dueDate).toBe('2026-12-30');
    expect(task.updatedAt).toBe(2000);
  });

  it('任务更新更晚时保留任务值（等待下次推送）', async () => {
    seedTable(500);
    seedTask(1000);
    const result = await pullTasksFromBitable();

    expect(result.updated).toBe(0);
    expect(useTasksStore.getState().tasks[0].title).toBe('旧标题');
  });

  it('目标表格未打开时不读盘', async () => {
    seedTable(2000);
    seedTask(1000);
    useWindowStore.setState({ tabs: [], activeKey: null });

    const result = await pullTasksFromBitable();
    expect(result.updated).toBe(0);
    expect(useTasksStore.getState().tasks[0].title).toBe('旧标题');
  });
});