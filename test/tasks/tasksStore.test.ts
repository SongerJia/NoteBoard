// 任务中心数据层（S23）：旧数据迁移、到期日/优先级、更新与统计辅助

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countOpenTasks,
  isDueToday,
  isOverdue,
  useTasksStore,
  type Task,
} from '../../src/features/tasks/tasksStore';

const KEY = 'nb.tasks';

function reset(): void {
  localStorage.clear();
  useTasksStore.setState({ tasks: [], panelOpen: false });
}

beforeEach(reset);

describe('旧数据迁移', () => {
  it('缺少 priority / 非法 dueDate 的旧任务自动补默认值', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { id: 't1', title: '旧任务', done: false, createdAt: 1 },
        { id: 't2', title: '坏日期', done: true, createdAt: 2, dueDate: '2026/1/1', priority: 'urgent' },
      ]),
    );
    vi.resetModules();
    const mod = await import('../../src/features/tasks/tasksStore');
    const tasks = mod.useTasksStore.getState().tasks;

    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ title: '旧任务', priority: 'normal' });
    expect(tasks[0].dueDate).toBeUndefined();
    expect(tasks[1]).toMatchObject({ priority: 'normal', dueDate: undefined, done: true });
  });

  it('损坏的 JSON 不抛错，返回空列表', async () => {
    localStorage.setItem(KEY, '{not json');
    vi.resetModules();
    const mod = await import('../../src/features/tasks/tasksStore');
    expect(mod.useTasksStore.getState().tasks).toEqual([]);
  });
});

describe('新增与更新', () => {
  it('新增任务可带到期日与优先级', () => {
    useTasksStore.getState().addTask('写周报', 'C:/notes/a.md', { dueDate: '2026-12-20', priority: 'high' });
    const [task] = useTasksStore.getState().tasks;
    expect(task).toMatchObject({ title: '写周报', docPath: 'C:/notes/a.md', dueDate: '2026-12-20', priority: 'high', done: false });
  });

  it('空标题不产生任务', () => {
    useTasksStore.getState().addTask('   ');
    expect(useTasksStore.getState().tasks).toHaveLength(0);
  });

  it('updateTask 可清空到期日', () => {
    useTasksStore.getState().addTask('任务', undefined, { dueDate: '2026-12-20' });
    const id = useTasksStore.getState().tasks[0].id;
    useTasksStore.getState().updateTask(id, { dueDate: '' });
    expect(useTasksStore.getState().tasks[0].dueDate).toBeUndefined();
  });

  it('toggleTask 切换完成状态', () => {
    useTasksStore.getState().addTask('任务');
    const id = useTasksStore.getState().tasks[0].id;
    useTasksStore.getState().toggleTask(id);
    expect(useTasksStore.getState().tasks[0].done).toBe(true);
  });
});

describe('统计辅助', () => {
  const base = (over: Partial<Task>): Task => ({
    id: 'x',
    title: 't',
    done: false,
    createdAt: 0,
    priority: 'normal',
    ...over,
  });
  const today = new Date(2026, 11, 12); // 2026-12-12

  it('isDueToday 只认当天', () => {
    expect(isDueToday(base({ dueDate: '2026-12-12' }), today)).toBe(true);
    expect(isDueToday(base({ dueDate: '2026-12-13' }), today)).toBe(false);
    expect(isDueToday(base({}), today)).toBe(false);
  });

  it('isOverdue 只看未完成且早于今天', () => {
    expect(isOverdue(base({ dueDate: '2026-12-11' }), today)).toBe(true);
    expect(isOverdue(base({ dueDate: '2026-12-12' }), today)).toBe(false);
    expect(isOverdue(base({ dueDate: '2026-12-11', done: true }), today)).toBe(false);
  });

  it('countOpenTasks 统计未完成数量', () => {
    expect(countOpenTasks([base({ done: false }), base({ done: true }), base({ done: false })])).toBe(2);
  });
});