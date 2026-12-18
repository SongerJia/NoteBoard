// NoteBoard 日历核心：月历网格与按日聚合（纯函数，便于单测）

import type { Task } from '../tasks/tasksStore';

/** Date -> YYYY-MM-DD（本地时区） */
export function toDateKey(date: Date): string {
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

export function parseDateKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** 月历网格：周一为一周起始，固定 6 行 × 7 列（42 天，含上月/下月补位） */
export function buildMonthGrid(year: number, month0: number): Date[] {
  const first = new Date(year, month0, 1);
  // getDay(): 0=周日 ... 6=周六 → 转成周一为 0
  const monFirstOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, month0, 1 - monFirstOffset);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }
  return days;
}

export function isSameMonth(date: Date, year: number, month0: number): boolean {
  return date.getFullYear() === year && date.getMonth() === month0;
}

/** 某个日期到期的未完成任务 */
export function tasksOnDate(tasks: Task[], dateKey: string): Task[] {
  return tasks.filter((t) => t.dueDate === dateKey);
}

/** 是否为日记文件名（YYYY-MM-DD 主名） */
export function isJournalStem(stem: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(stem);
}

/** 月历里某一天在月内日期的中文标签 */
export function monthTitle(year: number, month0: number): string {
  return `${year} 年 ${month0 + 1} 月`;
}