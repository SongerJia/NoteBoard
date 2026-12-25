// 逾期任务一键排期：计算“今天最近一个可用空档”。
// 占用区间来自其他未完成任务的排期时间（scheduleAt，或当天到期任务的 remindTime）+ 时长；
// 搜索窗口为 09:00–22:00，最小占位 15 分钟，时长不足按 30 分钟兜底。

import { todayStr, type Task } from './tasksStore';

const WORK_START_MIN = 9 * 60;
const WORK_END_MIN = 22 * 60;
const MIN_GAP_MIN = 15;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return NaN;
  return h * 60 + m;
}

function toHHmm(minutes: number): string {
  return `${`${Math.floor(minutes / 60)}`.padStart(2, '0')}:${`${minutes % 60}`.padStart(2, '0')}`;
}

/** 计算今天最近一个可用排期时刻；没有合适空档返回 null */
export function suggestTodaySlot(task: Task, tasks: Task[], now = new Date()): string | null {
  const day = todayStr(now);
  const busy: Array<[number, number]> = [];
  const push = (start: number, durationMin: number) => {
    if (start < 0 || start >= 24 * 60) return;
    const dur = durationMin > 0 ? durationMin : 60;
    busy.push([start, Math.min(start + dur, 24 * 60)]);
  };

  for (const other of tasks) {
    if (other.done || other.id === task.id) continue;
    const start = other.scheduleAt ?? (other.dueDate === day ? other.remindTime : undefined);
    if (!start) continue;
    const startMin = toMinutes(start);
    if (Number.isNaN(startMin)) continue;
    const durationMin = Math.round((other.durationMs ?? 60 * 60 * 1000) / 60000);
    push(startMin, durationMin);
  }

  busy.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of busy) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }

  const need = Math.max(MIN_GAP_MIN, Math.round((task.durationMs ?? 30 * 60 * 1000) / 60000));
  let cursor = WORK_START_MIN;
  for (const [s, e] of merged) {
    if (e <= cursor) continue;
    if (s > cursor && s - cursor >= need) return toHHmm(cursor);
    cursor = Math.max(cursor, e);
  }
  if (WORK_END_MIN - cursor >= need) return toHHmm(cursor);
  return null;
}
