// NoteBoard 任务到点提醒调度器
//
// 与「启动时汇总今日到期」（dueReminder.ts）互补：这里负责「当天到达 remindTime 时提醒一次」。
// - 每个任务在「任务 id + 到期日」维度只提醒一次（localStorage 记录）；
// - 只提醒未完成、dueDate 是今天且设置了 remindTime 的任务；
// - 定时器 30 秒检查一次，跨午夜后新一天自动重新开始（键含日期）。

import { showToast } from '../../stores/toastStore';
import { todayStr, useTasksStore, type Task } from './tasksStore';

const FIRED_STORE_KEY = 'nb.tasks.remindFired.v1';

function loadFired(): Record<string, true> {
  try {
    const raw = localStorage.getItem(FIRED_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, true>) : {};
  } catch {
    return {};
  }
}

function saveFired(fired: Record<string, true>): void {
  try {
    // 只保留近 2 天的记录，避免长期膨胀
    const keep: Record<string, true> = {};
    const today = new Date();
    const dayKeys = [0, 1].map((offset) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      return todayStr(d);
    });
    for (const [key, val] of Object.entries(fired)) {
      if (dayKeys.some((day) => key.endsWith(`@${day}`))) keep[key] = val;
    }
    localStorage.setItem(FIRED_STORE_KEY, JSON.stringify(keep));
  } catch {
    // ignore
  }
}

/** 提醒去重键：任务 id + 到期日 */
export function reminderKey(task: Pick<Task, 'id'>, day: string): string {
  return `${task.id}@${day}`;
}

/** 纯函数：给定当前时间与已提醒记录，找出此刻应提醒的任务 */
export function collectDueReminders(
  tasks: Task[],
  fired: Record<string, true>,
  now: Date,
): Task[] {
  const day = todayStr(now);
  const hhmm = `${`${now.getHours()}`.padStart(2, '0')}:${`${now.getMinutes()}`.padStart(2, '0')}`;
  return tasks.filter(
    (task) =>
      !task.done
      && task.dueDate === day
      && !!task.remindTime
      && task.remindTime <= hhmm
      && !fired[reminderKey(task, day)],
  );
}

/** 启动调度器：立即检查一次，之后每 intervalMs 检查一次；返回停止函数。 */
export function startTaskReminderScheduler(intervalMs = 30000): () => void {
  if (typeof window === 'undefined') return () => {};
  const tick = () => {
    try {
      const now = new Date();
      const fired = loadFired();
      const due = collectDueReminders(useTasksStore.getState().tasks, fired, now);
      if (due.length === 0) return;
      const day = todayStr(now);
      for (const task of due) fired[reminderKey(task, day)] = true;
      saveFired(fired);
      showToast(`⏰ 任务提醒：${due.map((t) => t.title).join('、')}`, 'info');
    } catch {
      // 提醒失败不影响主流程
    }
  };
  tick();
  const timer = window.setInterval(tick, intervalMs);
  return () => window.clearInterval(timer);
}