// 任务到期提醒：启动时汇总「今日到期 / 已逾期」，每天只提醒一次
//
// 设计取舍：
// - 不弹模态、不阻塞启动，用一次性 toast 提示，点击任务徽标进面板查看；
// - 每天一次（localStorage 记日期），避免每次启动都打扰；
// - 只统计未完成任务。

import { isDueToday, isOverdue, useTasksStore, type Task } from './tasksStore';
import { showToast } from '../../stores/toastStore';

const STORE_KEY = 'nb.tasks.reminderDate';

export interface DueSummary {
  today: number;
  overdue: number;
}

/** 纯函数：计算今日到期与逾期数量（便于测试） */
export function summarizeDue(tasks: Task[], today = new Date()): DueSummary {
  const open = tasks.filter((task) => !task.done);
  return {
    today: open.filter((task) => isDueToday(task, today)).length,
    overdue: open.filter((task) => isOverdue(task, today)).length,
  };
}

function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = `${now.getMonth() + 1}`.padStart(2, '0');
  const d = `${now.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 若今天还没提醒过且有到期任务，弹一次提示；返回是否提示 */
export function maybeShowDueReminder(now = new Date()): boolean {
  const summary = summarizeDue(useTasksStore.getState().tasks, now);
  if (summary.today === 0 && summary.overdue === 0) return false;
  const key = todayKey(now);
  try {
    if (localStorage.getItem(STORE_KEY) === key) return false;
    localStorage.setItem(STORE_KEY, key);
  } catch {
    // 隐私模式等场景：失败也不影响提醒
  }
  const parts: string[] = [];
  if (summary.today > 0) parts.push(`今日到期 ${summary.today} 项`);
  if (summary.overdue > 0) parts.push(`已逾期 ${summary.overdue} 项`);
  showToast(`待办提醒：${parts.join(' · ')}（点击状态栏任务图标查看）`, 'info', 6000);
  return true;
}