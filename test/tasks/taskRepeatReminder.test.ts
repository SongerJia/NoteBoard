import { beforeEach, describe, expect, it } from 'vitest';
import { nextRepeatDue, useTasksStore, type Task } from '../../src/features/tasks/tasksStore';
import { collectDueReminders, collectOverdueReminders, overdueReminderKey, reminderKey } from '../../src/features/tasks/taskReminderScheduler';

function reset(): void {
  localStorage.clear();
  useTasksStore.setState({ tasks: [], panelOpen: false });
}

beforeEach(reset);

describe('nextRepeatDue 重复推进', () => {
  it('每天 / 每周', () => {
    expect(nextRepeatDue('2026-03-01', 'daily')).toBe('2026-03-02');
    expect(nextRepeatDue('2026-03-01', 'weekly')).toBe('2026-03-08');
    expect(nextRepeatDue('2026-12-31', 'daily')).toBe('2027-01-01');
  });

  it('每月：跨月与月末对齐', () => {
    expect(nextRepeatDue('2026-01-15', 'monthly')).toBe('2026-02-15');
    expect(nextRepeatDue('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(nextRepeatDue('2026-12-10', 'monthly')).toBe('2027-01-10');
  });

  it('没有 dueDate 时基于今天', () => {
    const now = new Date(2026, 11, 18);
    expect(nextRepeatDue(undefined, 'daily', now)).toBe('2026-12-19');
  });
});

describe('collectDueReminders 到点提醒', () => {
  const base: Task = { id: 't1', title: '喝水', done: false, createdAt: 1, priority: 'normal', dueDate: '2026-12-18', remindTime: '09:00' };

  it('到达 remindTime 后命中一次，已提醒则不再命中', () => {
    const now = new Date(2026, 11, 18, 9, 0);
    expect(collectDueReminders([base], {}, now).map((t) => t.id)).toEqual(['t1']);
    const fired = { [reminderKey(base, '2026-12-18')]: true as const };
    expect(collectDueReminders([base], fired, now)).toEqual([]);
  });

  it('未到时间不提醒；已完成不提醒；非今天不提醒', () => {
    expect(collectDueReminders([base], {}, new Date(2026, 11, 18, 8, 59))).toEqual([]);
    expect(collectDueReminders([{ ...base, done: true }], {}, new Date(2026, 11, 18, 10, 0))).toEqual([]);
    expect(collectDueReminders([base], {}, new Date(2026, 11, 17, 10, 0))).toEqual([]);
  });
});

describe('collectOverdueReminders 逾期提醒', () => {
  const base: Task = { id: 't1', title: '交报告', done: false, createdAt: 1, priority: 'normal', dueDate: '2026-12-18' };

  it('逾期任务每天提醒一次，已提醒不再命中', () => {
    const now = new Date(2026, 11, 19, 9, 0);
    expect(collectOverdueReminders([base], {}, now).map((t) => t.id)).toEqual(['t1']);
    const fired = { [overdueReminderKey(base, '2026-12-19')]: true as const };
    expect(collectOverdueReminders([base], fired, now)).toEqual([]);
  });

  it('当天未到期、已完成、无到期日的不提醒', () => {
    const now = new Date(2026, 11, 18, 9, 0);
    expect(collectOverdueReminders([base], {}, now)).toEqual([]);
    expect(collectOverdueReminders([{ ...base, done: true }], {}, new Date(2026, 11, 19, 9, 0))).toEqual([]);
    expect(collectOverdueReminders([{ ...base, dueDate: undefined }], {}, new Date(2026, 11, 19, 9, 0))).toEqual([]);
  });
});

describe('完成重复任务自动生成下一周期', () => {
  it('勾选完成后新增下一天的同名任务', () => {
    const addTask = useTasksStore.getState().addTask;
    addTask('晨读', undefined, { dueDate: '2026-12-18', repeat: 'daily' });
    const first = useTasksStore.getState().tasks[0];
    useTasksStore.getState().toggleTask(first.id);
    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(2);
    const spawned = tasks.find((t) => !t.done);
    expect(spawned?.title).toBe('晨读');
    expect(spawned?.dueDate).toBe('2026-12-19');
    expect(spawned?.repeat).toBe('daily');
  });

  it('取消完成时收回生成的下一周期实例（可逆）', () => {
    const addTask = useTasksStore.getState().addTask;
    addTask('周会', undefined, { dueDate: '2026-12-18', repeat: 'weekly' });
    const id = useTasksStore.getState().tasks[0].id;
    useTasksStore.getState().toggleTask(id);
    expect(useTasksStore.getState().tasks).toHaveLength(2);
    useTasksStore.getState().toggleTask(id);
    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0].done).toBe(false);
  });
});