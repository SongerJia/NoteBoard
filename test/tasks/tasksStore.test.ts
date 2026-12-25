// 任务中心数据层（S23）：旧数据迁移、到期日/优先级、更新与统计辅助

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countOpenTasks,
  countTodayPending,
  isDueToday,
  isOverdue,
  isTodayPending,
  nextRepeatDue,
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

  it('countTodayPending 统计未完成且结束日期≥今天', () => {
    const list = [
      base({ dueDate: '2026-12-12' }), // 今天
      base({ dueDate: '2026-12-15' }), // 之后
      base({ dueDate: '2026-12-11' }), // 之前（逾期，不算）
      base({ dueDate: '2026-12-12', done: true }), // 已完成，不算
      base({}), // 无日期，不算
    ];
    expect(countTodayPending(list, today)).toBe(2);
    expect(isTodayPending(base({ dueDate: '2026-12-12' }), today)).toBe(true);
    expect(isTodayPending(base({ dueDate: '2026-12-11' }), today)).toBe(false);
    expect(isTodayPending(base({ dueDate: '2026-12-12', done: true }), today)).toBe(false);
  });
});

describe('开始日期', () => {
  it('addTask 可带开始日期', () => {
    useTasksStore.getState().addTask('任务', undefined, { startDate: '2026-12-01', dueDate: '2026-12-20' });
    const [task] = useTasksStore.getState().tasks;
    expect(task).toMatchObject({ startDate: '2026-12-01', dueDate: '2026-12-20' });
  });

  it('updateTask 可清空开始日期', () => {
    useTasksStore.getState().addTask('任务', undefined, { startDate: '2026-12-01' });
    const id = useTasksStore.getState().tasks[0].id;
    useTasksStore.getState().updateTask(id, { startDate: '' });
    expect(useTasksStore.getState().tasks[0].startDate).toBeUndefined();
  });
});

describe('已完成按时间清理', () => {
  it('清理 N 天前完成的任务，保留近期完成与未完成', () => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    useTasksStore.setState({
      tasks: [
        { id: 'old', title: '旧完成', done: true, createdAt: now - 40 * day, priority: 'normal', updatedAt: now - 40 * day },
        { id: 'recent', title: '新完成', done: true, createdAt: now - 1 * day, priority: 'normal', updatedAt: now - 1 * day },
        { id: 'open', title: '未完成', done: false, createdAt: now - 60 * day, priority: 'normal', updatedAt: now - 60 * day },
      ],
    });
    const removed = useTasksStore.getState().clearDoneBefore(30);
    expect(removed).toBe(1);
    const ids = useTasksStore.getState().tasks.map((t) => t.id).sort();
    expect(ids).toEqual(['open', 'recent']);
  });
});

describe('子任务与快速录入字段', () => {
  it('添加子任务并可勾选/删除', () => {
    useTasksStore.getState().addTask('大任务');
    const task = useTasksStore.getState().tasks[0];
    useTasksStore.getState().addSubtask(task.id, '第一步');
    useTasksStore.getState().addSubtask(task.id, '第二步');
    let updated = useTasksStore.getState().tasks[0];
    expect(updated.subtasks).toHaveLength(2);
    expect(updated.subtasks?.[0]?.title).toBe('第一步');

    const subId = updated.subtasks![0].id;
    useTasksStore.getState().toggleSubtask(task.id, subId);
    updated = useTasksStore.getState().tasks[0];
    expect(updated.subtasks?.[0]?.done).toBe(true);

    useTasksStore.getState().removeSubtask(task.id, subId);
    updated = useTasksStore.getState().tasks[0];
    expect(updated.subtasks).toHaveLength(1);
    expect(updated.subtasks?.[0]?.title).toBe('第二步');
  });

  it('空子任务标题不添加', () => {
    useTasksStore.getState().addTask('任务');
    const task = useTasksStore.getState().tasks[0];
    useTasksStore.getState().addSubtask(task.id, '   ');
    expect(useTasksStore.getState().tasks[0].subtasks).toBeUndefined();
  });

  it('勾选父任务联动全部子任务，取消时一并还原', () => {
    useTasksStore.getState().addTask('任务');
    const task = useTasksStore.getState().tasks[0];
    useTasksStore.getState().addSubtask(task.id, 'A');
    useTasksStore.getState().addSubtask(task.id, 'B');
    useTasksStore.getState().toggleTask(task.id);
    let updated = useTasksStore.getState().tasks[0];
    expect(updated.done).toBe(true);
    expect(updated.subtasks?.every((s) => s.done)).toBe(true);

    useTasksStore.getState().toggleTask(task.id);
    updated = useTasksStore.getState().tasks[0];
    expect(updated.done).toBe(false);
    expect(updated.subtasks?.every((s) => !s.done)).toBe(true);
  });

  it('更新任务可保存时长与标签字段', () => {
    useTasksStore.getState().addTask('任务', undefined, { durationMs: 60 * 60 * 1000, tags: ['工作'] });
    const task = useTasksStore.getState().tasks[0];
    expect(task.durationMs).toBe(60 * 60 * 1000);
    expect(task.tags).toEqual(['工作']);

    useTasksStore.getState().updateTask(task.id, { durationMs: 0, tags: [] });
    const updated = useTasksStore.getState().tasks[0];
    expect(updated.durationMs).toBeUndefined();
    expect(updated.tags).toBeUndefined();
  });

  it('旧数据缺子任务字段不影响迁移', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: 't1', title: '旧任务', done: false, createdAt: 1, priority: 'normal' }]));
    vi.resetModules();
    const mod = await import('../../src/features/tasks/tasksStore');
    const tasks = mod.useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0].subtasks).toBeUndefined();
    expect(tasks[0].durationMs).toBeUndefined();
    expect(tasks[0].tags).toBeUndefined();
  });
});

describe('重复规则扩展（工作日/自定义间隔）', () => {
  it('workday 跳过周六周日', () => {
    // 2026-12-25 是周五：下一次工作日是下周一 12-28
    expect(nextRepeatDue('2026-12-25', 'workday')).toBe('2026-12-28');
    // 2026-12-26 周六：下一次工作日是周一 12-28
    expect(nextRepeatDue('2026-12-26', 'workday')).toBe('2026-12-28');
    // 2026-12-28 周一：下一次工作日是周二 12-29
    expect(nextRepeatDue('2026-12-28', 'workday')).toBe('2026-12-29');
  });

  it('interval 按 repeatDays 推进，缺省 1 天', () => {
    expect(nextRepeatDue('2026-12-24', 'interval', undefined, 3)).toBe('2026-12-27');
    expect(nextRepeatDue('2026-12-24', 'interval')).toBe('2026-12-25');
  });

  it('勾选完成时按新规则生成下一周期实例', () => {
    useTasksStore.getState().addTask('值班', undefined, { repeat: 'workday', dueDate: '2026-12-25' });
    const [task] = useTasksStore.getState().tasks;
    useTasksStore.getState().toggleTask(task.id);
    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(2);
    expect(tasks.some((t) => !t.done && t.dueDate === '2026-12-28')).toBe(true);
  });

  it('可保存排期时间 scheduleAt', () => {
    useTasksStore.getState().addTask('任务', undefined, { scheduleAt: '09:30' });
    expect(useTasksStore.getState().tasks[0].scheduleAt).toBe('09:30');
    useTasksStore.getState().updateTask(useTasksStore.getState().tasks[0].id, { scheduleAt: '10:15' });
    expect(useTasksStore.getState().tasks[0].scheduleAt).toBe('10:15');
    useTasksStore.getState().updateTask(useTasksStore.getState().tasks[0].id, { scheduleAt: '' });
    expect(useTasksStore.getState().tasks[0].scheduleAt).toBeUndefined();
  });
});