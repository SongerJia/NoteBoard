// NoteBoard 任务提醒调度器
//
// 与「启动时汇总今日到期」（dueReminder.ts）互补，负责两类提醒：
// - 到点提醒：任务设置了 remindTime，到达当天提醒时间时提醒一次；
// - 逾期提醒：任务逾期且未处理时，每天提醒一次。
// - 每个任务在「任务 id + 日期」维度只提醒一次（localStorage 记录），避免重复打扰；
// - 定时器 30 秒检查一次；系统通知与页面 Toast 同时发送，用户可在设置里关闭通知。

import * as ipc from '../../core/ipc/commands';
import { showToast } from '../../stores/toastStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { isOverdue, todayStr, useTasksStore, type Task } from './tasksStore';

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

/** 提醒去重键：任务 id + 日期 */
export function reminderKey(task: Pick<Task, 'id'>, day: string): string {
  return `${task.id}@${day}`;
}

/** 逾期提醒去重键：任务 id + 日期 */
export function overdueReminderKey(task: Pick<Task, 'id'>, day: string): string {
  return `overdue:${task.id}@${day}`;
}

/** 纯函数：给定当前时间与已提醒记录，找出此刻应提醒的到点任务 */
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

/** 纯函数：找出今天应提醒的逾期任务（每天一次） */
export function collectOverdueReminders(tasks: Task[], fired: Record<string, true>, now: Date): Task[] {
  const day = todayStr(now);
  return tasks.filter((task) => !task.done && isOverdue(task, now) && !fired[overdueReminderKey(task, day)]);
}

async function notify(title: string, body: string): Promise<void> {
  try {
    await ipc.sendNotification(title, body);
  } catch (error) {
    // 系统不支持通知时静默降级，不影响 Toast 提醒
    console.warn('系统通知发送失败:', error);
  }
}

/** 启动调度器：立即检查一次，之后每 intervalMs 检查一次；返回停止函数。 */
export function startTaskReminderScheduler(intervalMs = 30000): () => void {
  if (typeof window === 'undefined') return () => {};
  const tick = async () => {
    try {
      const now = new Date();
      const fired = loadFired();
      const tasks = useTasksStore.getState().tasks;
      const due = collectDueReminders(tasks, fired, now);
      const overdue = collectOverdueReminders(tasks, fired, now);
      if (due.length === 0 && overdue.length === 0) return;

      const day = todayStr(now);
      for (const task of due) fired[reminderKey(task, day)] = true;
      for (const task of overdue) fired[overdueReminderKey(task, day)] = true;
      saveFired(fired);

      const wantsNotify = useSettingsStore.getState().settings.system.taskNotify !== false;
      for (const task of due) {
        showToast(`⏰ 任务提醒：${task.title}`, 'info');
        if (wantsNotify) void notify(`任务提醒 · ${task.title}`, `到点了：${task.title}`);
      }
      if (overdue.length > 0) {
        const names = overdue.slice(0, 5).map((task) => task.title);
        const suffix = overdue.length > 5 ? ` 等 ${overdue.length} 项` : '';
        showToast(`⏰ 逾期任务：${names.join('、')}${suffix}`, 'warning');
        if (wantsNotify) void notify(`逾期任务 · ${overdue.length} 项`, names.join('、') + suffix);
      }
    } catch {
      // 提醒失败不影响主流程
    }
  };
  void tick();
  const timer = window.setInterval(tick, intervalMs);
  return () => window.clearInterval(timer);
}
