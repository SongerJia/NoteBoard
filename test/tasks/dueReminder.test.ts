// 任务到期提醒：汇总逻辑与「每天一次」节流

import { beforeEach, describe, expect, it } from 'vitest';
import { maybeShowDueReminder, summarizeDue } from '../../src/features/tasks/dueReminder';
import { useTasksStore, type Task } from '../../src/features/tasks/tasksStore';

const today = new Date(2026, 11, 12);

const task = (over: Partial<Task>): Task => ({
  id: Math.random().toString(36),
  title: 't',
  done: false,
  createdAt: 1,
  priority: 'normal',
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  useTasksStore.setState({ tasks: [], panelOpen: false });
});

describe('summarizeDue', () => {
  it('只统计未完成任务', () => {
    expect(
      summarizeDue(
        [
          task({ dueDate: '2026-12-12' }),
          task({ dueDate: '2026-12-11' }),
          task({ dueDate: '2026-12-11' }),
          task({ dueDate: '2026-12-12', done: true }),
          task({}),
        ],
        today,
      ),
    ).toEqual({ today: 1, overdue: 2 });
  });

  it('没有日期时返回 0', () => {
    expect(summarizeDue([task({}), task({ done: true })], today)).toEqual({ today: 0, overdue: 0 });
  });
});

describe('maybeShowDueReminder', () => {
  it('有到期任务时提示一次，同一天不重复', () => {
    useTasksStore.setState({ tasks: [task({ dueDate: '2026-12-12' })] });
    expect(maybeShowDueReminder(today)).toBe(true);
    expect(maybeShowDueReminder(today)).toBe(false);
  });

  it('没有到期任务时不提示，也不写入标记', () => {
    useTasksStore.setState({ tasks: [task({ dueDate: '2026-12-20' })] });
    expect(maybeShowDueReminder(today)).toBe(false);
    expect(localStorage.getItem('nb.tasks.reminderDate')).toBeNull();
  });

  it('跨天会再次提示', () => {
    useTasksStore.setState({ tasks: [task({ dueDate: '2026-12-11' })] });
    expect(maybeShowDueReminder(today)).toBe(true);
    const tomorrow = new Date(2026, 11, 13);
    expect(maybeShowDueReminder(tomorrow)).toBe(true);
  });
});