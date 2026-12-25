// 逾期任务今日空档计算
import { describe, expect, it } from 'vitest';
import { suggestTodaySlot } from '../../src/features/tasks/taskSlot';
import type { Task } from '../../src/features/tasks/tasksStore';

function task(partial: Partial<Task>): Task {
  return {
    id: partial.id ?? 't',
    title: partial.title ?? '任务',
    done: false,
    createdAt: 0,
    priority: 'normal',
    ...partial,
  };
}

const now = new Date('2026-12-24T08:00:00'); // 周四，工作日

describe('suggestTodaySlot', () => {
  it('没有占用时返回 09:00', () => {
    expect(suggestTodaySlot(task({}), [], now)).toBe('09:00');
  });

  it('已有占用时返回最近的空档', () => {
    const busy = task({ id: 'b1', scheduleAt: '09:00', durationMs: 60 * 60 * 1000 });
    const overdue = task({ id: 't1', durationMs: 30 * 60 * 1000 });
    expect(suggestTodaySlot(overdue, [busy], now)).toBe('10:00');
  });

  it('跳过重叠的占用区间', () => {
    const busy = [
      task({ id: 'b1', scheduleAt: '09:00', durationMs: 60 * 60 * 1000 }),
      task({ id: 'b2', scheduleAt: '09:30', durationMs: 30 * 60 * 1000 }),
    ];
    const overdue = task({ id: 't1', durationMs: 30 * 60 * 1000 });
    expect(suggestTodaySlot(overdue, busy, now)).toBe('10:00');
  });

  it('当天到期任务的提醒时间也视为占用', () => {
    const busy = task({ id: 'b1', dueDate: '2026-12-24', remindTime: '09:30', durationMs: 60 * 60 * 1000 });
    const overdue = task({ id: 't1', durationMs: 30 * 60 * 1000 });
    expect(suggestTodaySlot(overdue, [busy], now)).toBe('09:00');
  });

  it('自身与其他逾期任务不参与占用', () => {
    const overdue = task({ id: 't1', dueDate: '2026-12-20', durationMs: 30 * 60 * 1000 });
    const otherOverdue = task({ id: 't2', dueDate: '2026-12-20', durationMs: 30 * 60 * 1000 });
    expect(suggestTodaySlot(overdue, [otherOverdue], now)).toBe('09:00');
  });

  it('排满时返回 null', () => {
    const busy = task({ id: 'b1', scheduleAt: '09:00', durationMs: 13 * 60 * 60 * 1000 });
    const overdue = task({ id: 't1', durationMs: 30 * 60 * 1000 });
    expect(suggestTodaySlot(overdue, [busy], now)).toBeNull();
  });
});
