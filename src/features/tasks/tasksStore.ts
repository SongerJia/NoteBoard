// 任务中心：轻量待办，支持关联文档、到期日与优先级（本地持久化）
//
// 体验升级（S23）：
// 1. 每条任务可带「到期日」与「优先级」；旧数据自动补默认值，不丢已有任务；
// 2. 面板按「逾期 → 今天 → 未来 → 无日期」排序，同组按优先级；
// 3. 支持从任务跳回关联文档。

import { create } from 'zustand';

export type TaskPriority = 'low' | 'normal' | 'high';

/** 重复规则：完成一次后自动生成下一周期的任务 */
export type TaskRepeat = 'daily' | 'weekly' | 'monthly';

const REPEATS: TaskRepeat[] = ['daily', 'weekly', 'monthly'];

/** 提醒时间 HH:mm（本地时区的当日提醒） */
function isTimeString(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** 任务可更新字段集合（'' 便于清空日期/重复） */
export interface TaskPatch {
  title?: string;
  docPath?: string;
  startDate?: string;
  dueDate?: string;
  priority?: TaskPriority;
  repeat?: TaskRepeat | '';
  remindTime?: string;
  done?: boolean;
}

export interface Task {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
  /** 关联文档路径（可空） */
  docPath?: string;
  /** 开始日期（YYYY-MM-DD，可空） */
  startDate?: string;
  /** 结束/截止日期（YYYY-MM-DD，可空） */
  dueDate?: string;
  /** 优先级（默认 normal） */
  priority: TaskPriority;
  /** 重复规则（可空 = 不重复） */
  repeat?: TaskRepeat;
  /** 当日提醒时间（HH:mm，可空 = 不提醒） */
  remindTime?: string;
  /** 最后修改时间（毫秒）；与表格行时间戳做双向合并 */
  updatedAt?: number;
}

const STORE_KEY = 'nb.tasks';
const PRIORITIES: TaskPriority[] = ['low', 'normal', 'high'];

function isDateString(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** 归一化旧数据：补齐 priority，剔除非法日期 */
function normalizeTask(raw: unknown): Task | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<Task>;
  if (typeof item.id !== 'string' || typeof item.title !== 'string') return null;
  return {
    id: item.id,
    title: item.title,
    done: Boolean(item.done),
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    docPath: typeof item.docPath === 'string' ? item.docPath : undefined,
    startDate: isDateString(item.startDate) ? item.startDate : undefined,
    dueDate: isDateString(item.dueDate) ? item.dueDate : undefined,
    priority: PRIORITIES.includes(item.priority as TaskPriority) ? (item.priority as TaskPriority) : 'normal',
    repeat: REPEATS.includes(item.repeat as TaskRepeat) ? (item.repeat as TaskRepeat) : undefined,
    remindTime: isTimeString(item.remindTime) ? item.remindTime : undefined,
    updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : (typeof item.createdAt === 'number' ? item.createdAt : Date.now()),
  };
}

function load(): Task[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeTask).filter((task): task is Task => Boolean(task));
  } catch {
    return [];
  }
}

function save(tasks: Task[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(tasks));
  } catch {
    // ignore
  }
}

interface TasksState {
  tasks: Task[];
  panelOpen: boolean;
  addTask: (title: string, docPath?: string, options?: { dueDate?: string; startDate?: string; priority?: TaskPriority; repeat?: TaskRepeat; remindTime?: string }) => void;
  toggleTask: (id: string) => void;
  updateTask: (id: string, patch: TaskPatch) => void;
  /** 从表格回读：按外部时间戳写回任务（仅当任务存在） */
  applyExternalUpdate: (id: string, patch: TaskPatch, updatedAt: number) => void;
  removeTask: (id: string) => void;
  clearDone: () => void;
  /** 清理 N 天前完成的任务（按 updatedAt 作为完成时间），返回清理数量 */
  clearDoneBefore: (days: number) => number;
  setPanelOpen: (open: boolean) => void;
}

export const useTasksStore = create<TasksState>((set) => ({
  tasks: load(),
  panelOpen: false,

  setPanelOpen: (open) => set({ panelOpen: open }),

  addTask: (title, docPath, options) => {
    const text = title.trim();
    if (!text) return;
    const task: Task = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: text,
      done: false,
      createdAt: Date.now(),
      docPath,
      startDate: options?.startDate && isDateString(options.startDate) ? options.startDate : undefined,
      dueDate: options?.dueDate && isDateString(options.dueDate) ? options.dueDate : undefined,
      priority: options?.priority && PRIORITIES.includes(options.priority) ? options.priority : 'normal',
      repeat: options?.repeat && REPEATS.includes(options.repeat) ? options.repeat : undefined,
      remindTime: options?.remindTime && isTimeString(options.remindTime) ? options.remindTime : undefined,
      updatedAt: Date.now(),
    };
    set((state) => {
      const tasks = [task, ...state.tasks];
      save(tasks);
      return { tasks };
    });
  },

  toggleTask: (id) => {
    set((state) => {
      const now = Date.now();
      const target = state.tasks.find((t) => t.id === id);
      if (!target) return {};
      const nextDone = !target.done;
      let spawned: Task | null = null;
      let removeSpawnedId: string | null = null;
      // 重复任务：完成时生成下一周期实例；取消完成时收回它，勾选可逆
      if (target.repeat) {
        const nextDue = nextRepeatDue(target.dueDate, target.repeat);
        const matches = (t: Task) =>
          !t.done && t.id !== target.id && t.title === target.title && t.dueDate === nextDue && t.repeat === target.repeat;
        if (nextDone) {
          if (!state.tasks.some(matches)) {
            spawned = {
              ...target,
              id: `task-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
              done: false,
              dueDate: nextDue,
              createdAt: now,
              updatedAt: now,
            };
          }
        } else {
          const extra = state.tasks.find(matches);
          if (extra) removeSpawnedId = extra.id;
        }
      }
      const tasks = state.tasks
        .filter((t) => t.id !== removeSpawnedId)
        .map((t) => (t.id === id ? { ...t, done: nextDone, updatedAt: now } : t));
      const next = spawned ? [spawned, ...tasks] : tasks;
      save(next);
      return { tasks: next };
    });
  },

  updateTask: (id, patch) => {
    set((state) => {
      const tasks = state.tasks.map((task) => {
        if (task.id !== id) return task;
        return {
          ...task,
          ...patch,
          startDate: patch.startDate === '' ? undefined : (patch.startDate ?? task.startDate),
          dueDate: patch.dueDate === '' ? undefined : (patch.dueDate ?? task.dueDate),
          priority: patch.priority && PRIORITIES.includes(patch.priority) ? patch.priority : task.priority,
          repeat: patch.repeat === '' ? undefined : (patch.repeat ?? task.repeat),
          remindTime: patch.remindTime === '' ? undefined : (patch.remindTime ?? task.remindTime),
          updatedAt: Date.now(),
        };
      });
      save(tasks);
      return { tasks };
    });
  },

  applyExternalUpdate: (id, patch, updatedAt) => {
    set((state) => {
      const tasks = state.tasks.map((task) => {
        if (task.id !== id) return task;
        return {
          ...task,
          ...patch,
          startDate: patch.startDate === '' ? undefined : (patch.startDate ?? task.startDate),
          dueDate: patch.dueDate === '' ? undefined : (patch.dueDate ?? task.dueDate),
          repeat: patch.repeat === '' ? undefined : (patch.repeat ?? task.repeat),
          remindTime: patch.remindTime === '' ? undefined : (patch.remindTime ?? task.remindTime),
          updatedAt,
        };
      });
      save(tasks);
      return { tasks };
    });
  },

  removeTask: (id) => {
    set((state) => {
      const tasks = state.tasks.filter((task) => task.id !== id);
      save(tasks);
      return { tasks };
    });
  },

  clearDone: () => {
    set((state) => {
      const tasks = state.tasks.filter((task) => !task.done);
      save(tasks);
      return { tasks };
    });
  },

  clearDoneBefore: (days) => {
    const cutoff = Date.now() - Math.max(0, days) * 24 * 60 * 60 * 1000;
    let removed = 0;
    set((state) => {
      const tasks = state.tasks.filter((task) => {
        const keep = !(task.done && (task.updatedAt ?? task.createdAt) < cutoff);
        if (!keep) removed += 1;
        return keep;
      });
      save(tasks);
      return { tasks };
    });
    return removed;
  },
}));

/** 未完成数量（入口徽标用） */
export function countOpenTasks(tasks: Task[]): number {
  return tasks.filter((task) => !task.done).length;
}

/** 今天是否到期（含逾期判断由调用方决定） */
export function isDueToday(task: Task, today = new Date()): boolean {
  if (!task.dueDate) return false;
  const y = today.getFullYear();
  const m = `${today.getMonth() + 1}`.padStart(2, '0');
  const d = `${today.getDate()}`.padStart(2, '0');
  return task.dueDate === `${y}-${m}-${d}`;
}

/** 是否已逾期（未完成且到期日早于今天） */
export function isOverdue(task: Task, today = new Date()): boolean {
  if (task.done || !task.dueDate) return false;
  const y = today.getFullYear();
  const m = `${today.getMonth() + 1}`.padStart(2, '0');
  const d = `${today.getDate()}`.padStart(2, '0');
  return task.dueDate < `${y}-${m}-${d}`;
}

/** 今日日期字符串（YYYY-MM-DD） */
export function todayStr(today = new Date()): string {
  const m = `${today.getMonth() + 1}`.padStart(2, '0');
  const d = `${today.getDate()}`.padStart(2, '0');
  return `${today.getFullYear()}-${m}-${d}`;
}

function fmtDate(dt: Date): string {
  const m = `${dt.getMonth() + 1}`.padStart(2, '0');
  const d = `${dt.getDate()}`.padStart(2, '0');
  return `${dt.getFullYear()}-${m}-${d}`;
}

/**
 * 按重复规则推进到下一次日期。
 * base 缺省用当天；月度规则取「下个月同一天」，目标月没有该日时落到月末（如 1-31 → 2-28）。
 */
export function nextRepeatDue(dueDate: string | undefined, repeat: TaskRepeat, now = new Date()): string {
  const base = dueDate && isDateString(dueDate) ? dueDate : todayStr(now);
  const [y, m, d] = base.split('-').map(Number);
  if (repeat === 'daily') {
    const dt = new Date(y, m - 1, d + 1);
    return fmtDate(dt);
  }
  if (repeat === 'weekly') {
    const dt = new Date(y, m - 1, d + 7);
    return fmtDate(dt);
  }
  // monthly：目标月 = 当前月 + 1（0-based 的 m 即下月下标）
  const nextYear = y + Math.floor(m / 12);
  const monthIdx = m % 12;
  const lastDay = new Date(nextYear, monthIdx + 1, 0).getDate();
  return fmtDate(new Date(nextYear, monthIdx, Math.min(d, lastDay)));
}

/** 当日待完成：未完成且结束日期 ≥ 今天（今天及之后到期的未完成任务） */
export function isTodayPending(task: Task, today = new Date()): boolean {
  if (task.done || !task.dueDate) return false;
  return task.dueDate >= todayStr(today);
}

/** 当日待完成数量（未完成 && dueDate ≥ 今天） */
export function countTodayPending(tasks: Task[], today = new Date()): number {
  return tasks.filter((task) => isTodayPending(task, today)).length;
}
