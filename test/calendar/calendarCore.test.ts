import { describe, expect, it } from 'vitest';
import { buildMonthGrid, isJournalStem, isSameMonth, parseDateKey, tasksOnDate, toDateKey } from '../../src/features/calendar/calendarCore';
import { formatDate, renderTemplate } from '../../src/features/templates/templateCore';
import type { Task } from '../../src/features/tasks/tasksStore';

describe('calendarCore', () => {
  it('toDateKey / parseDateKey', () => {
    const d = new Date(2026, 11, 18);
    expect(toDateKey(d)).toBe('2026-12-18');
    expect(parseDateKey('2026-12-18')?.getDate()).toBe(18);
    expect(parseDateKey('bad')).toBeNull();
  });

  it('月历网格：42 天，周一开头，覆盖整月', () => {
    const grid = buildMonthGrid(2026, 11); // 2026-12
    expect(grid).toHaveLength(42);
    // 2026-12-01 是周二 → 第一天应是 11-30（周一）
    expect(toDateKey(grid[0])).toBe('2026-11-30');
    expect(grid.some((d) => toDateKey(d) === '2026-12-31')).toBe(true);
    expect(isSameMonth(grid[0], 2026, 11)).toBe(false);
  });

  it('tasksOnDate 按 dueDate 过滤', () => {
    const tasks: Task[] = [
      { id: 'a', title: 'a', done: false, createdAt: 1, priority: 'normal', dueDate: '2026-12-18' },
      { id: 'b', title: 'b', done: false, createdAt: 1, priority: 'normal', dueDate: '2026-12-19' },
    ];
    expect(tasksOnDate(tasks, '2026-12-18').map((t) => t.id)).toEqual(['a']);
  });

  it('isJournalStem 识别日期文件名', () => {
    expect(isJournalStem('2026-12-18')).toBe(true);
    expect(isJournalStem('周报')).toBe(false);
  });
});

describe('templateCore 变量渲染', () => {
  const date = new Date(2026, 11, 18, 9, 5, 7);

  it('基础变量', () => {
    const out = renderTemplate('标题：{{title}}\n日期：{{date}}\n时间：{{time}}', { title: '周报', date });
    expect(out).toBe('标题：周报\n日期：2026-12-18\n时间：09:05');
  });

  it('自定义格式', () => {
    expect(renderTemplate('{{date:YYYY/MM/DD}}', { date })).toBe('2026/12/18');
    expect(formatDate(date, 'HH:mm:ss')).toBe('09:05:07');
  });

  it('未知变量原样保留', () => {
    expect(renderTemplate('{{unknown}} {{date}}', { date })).toBe('{{unknown}} 2026-12-18');
  });

  it('正文里普通花括号不受影响', () => {
    expect(renderTemplate('代码 {a: 1} 不是模板变量', { date })).toBe('代码 {a: 1} 不是模板变量');
  });
});