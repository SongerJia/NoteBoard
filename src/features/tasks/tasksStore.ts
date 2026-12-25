// 任务中心：轻量待办，支持关联文档、到期日与优先级（本地持久化）
//
// 体验升级（S23）：
// 1. 每条任务可带「到期日」与「优先级」；旧数据自动补默认值，不丢已有任务；
// 2. 面板按「逾期 → 今天 → 未来 → 无日期」排序，同组按优先级；
// 3. 支持从任务跳回关联文档。

import { create } from 'zustand';

export type TaskPriority = 'low' | 'normal' | 'high';

/** 重复规则：完成一次后自动生成下一周期的任务；interval 为自定义间隔 */
export type TaskRepeat = 'daily' | 'weekly' | 'monthly' | 'workday' | 'interval';

const REPEATS: TaskRepeat[] = ['daily', 'weekly', 'monthly', 'workday', 'interval'];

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
  scheduleAt?: string;
  repeatDays?: number;
  durationMs?: number;
  tags?: string[];
  subtasks?: TaskSubtask[];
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
  /** 排期时间（HH:mm，可空 = 未排期；用于逾期一键排入今日空档与行内展示） */
  scheduleAt?: string;
  /** interval 重复的间隔天数（1~365） */
  repeatDays?: number;
  /** 预计时长（毫秒，可空 = 未填） */
  durationMs?: number;
  /** 快速录入时解析出的标签（#xxx），仅作文本备注展示，不与正文标签系统耦合 */
  tags?: string[];
  /** 子任务（可空） */
  subtasks?: TaskSubtask[];
  /** 最后修改时间（毫秒）；与表格行时间戳做双向合并 */
  updatedAt?: number;
}

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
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
    scheduleAt: isTimeString(item.scheduleAt) ? item.scheduleAt : undefined,
    repeatDays:
      typeof item.repeatDays === 'number' && Number.isFinite(item.repeatDays) && item.repeatDays >= 1 && item.repeatDays <= 365
        ? Math.round(item.repeatDays)
        : undefined,
    durationMs: typeof item.durationMs === 'number' && item.durationMs >= 0 ? item.durationMs : undefined,
    tags: Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => t.trim()) : undefined,
    subtasks: Array.isArray(item.subtasks)
      ? item.subtasks
          .filter((s): s is TaskSubtask => !!s && typeof (s as TaskSubtask).id === 'string' && typeof (s as TaskSubtask).title === 'string')
          .map((s) => ({ id: (s as TaskSubtask).id, title: (s as TaskSubtask).title, done: Boolean((s as TaskSubtask).done), createdAt: typeof (s as TaskSubtask).createdAt === 'number' ? (s as TaskSubtask).createdAt : Date.now() }))
      : undefined,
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
  addTask: (title: string, docPath?: string, options?: { dueDate?: string; startDate?: string; priority?: TaskPriority; repeat?: TaskRepeat; remindTime?: string; scheduleAt?: string; repeatDays?: number; durationMs?: number; tags?: string[] }) => void;
  toggleTask: (id: string) => void;
  /** 给任务添加子任务 */
  addSubtask: (taskId: string, title: string) => void;
  /** 勾选/取消子任务；父任务勾选会联动全部子任务 */
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  /** 删除子任务 */
  removeSubtask: (taskId: string, subtaskId: string) => void;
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
      scheduleAt: options?.scheduleAt && isTimeString(options.scheduleAt) ? options.scheduleAt : undefined,
      repeatDays: options?.repeatDays && options.repeatDays >= 1 && options.repeatDays <= 365 ? Math.round(options.repeatDays) : undefined,
      durationMs: options?.durationMs && options.durationMs > 0 ? options.durationMs : undefined,
      tags: options?.tags && options.tags.length > 0 ? options.tags : undefined,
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
        const nextDue = nextRepeatDue(target.dueDate, target.repeat, undefined, target.repeatDays);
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
        .map((t) => {
          if (t.id !== id) return t;
          // 勾选父任务时联动子任务（勾上全勾、取消全取消），子任务完成率不自动改父任务完成态
          const subtasks = t.subtasks?.length ? t.subtasks.map((s) => (s.done === nextDone ? s : { ...s, done: nextDone })) : undefined;
          return { ...t, done: nextDone, updatedAt: now, ...(subtasks ? { subtasks } : {}) };
        });
      const next = spawned ? [spawned, ...tasks] : tasks;
      save(next);
      return { tasks: next };
    });
  },

  addSubtask: (taskId, title) => {
    const text = title.trim();
    if (!text) return;
    set((state) => {
      const now = Date.now();
      const tasks = state.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const subtasks = [...(t.subtasks ?? []), { id: `sub-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, title: text, done: false, createdAt: now }];
        return { ...t, subtasks, updatedAt: now };
      });
      save(tasks);
      return { tasks };
    });
  },

  toggleSubtask: (taskId, subtaskId) => {
    set((state) => {
      const now = Date.now();
      const tasks = state.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const subtasks = (t.subtasks ?? []).map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s));
        return { ...t, subtasks, updatedAt: now };
      });
      save(tasks);
      return { tasks };
    });
  },

  removeSubtask: (taskId, subtaskId) => {
    set((state) => {
      const now = Date.now();
      const tasks = state.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const subtasks = (t.subtasks ?? []).filter((s) => s.id !== subtaskId);
        return { ...t, subtasks: subtasks.length ? subtasks : undefined, updatedAt: now };
      });
      save(tasks);
      return { tasks };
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
          scheduleAt: patch.scheduleAt === '' ? undefined : (patch.scheduleAt ?? task.scheduleAt),
          repeatDays: patch.repeatDays !== undefined ? (patch.repeatDays >= 1 && patch.repeatDays <= 365 ? Math.round(patch.repeatDays) : undefined) : task.repeatDays,
          durationMs: patch.durationMs !== undefined ? (patch.durationMs > 0 ? patch.durationMs : undefined) : task.durationMs,
          tags: patch.tags !== undefined ? (patch.tags.length ? patch.tags : undefined) : task.tags,
          subtasks: patch.subtasks !== undefined ? (patch.subtasks.length ? patch.subtasks : undefined) : task.subtasks,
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
          scheduleAt: patch.scheduleAt === '' ? undefined : (patch.scheduleAt ?? task.scheduleAt),
          repeatDays: patch.repeatDays !== undefined ? (patch.repeatDays >= 1 && patch.repeatDays <= 365 ? Math.round(patch.repeatDays) : undefined) : task.repeatDays,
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
 * workday 跳过周六周日；interval 按 repeatDays 天数推进（缺省 1 天）。
 */
export function nextRepeatDue(
  dueDate: string | undefined,
  repeat: TaskRepeat,
  now = new Date(),
  repeatDays?: number,
): string {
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
  if (repeat === 'workday') {
    let dt = new Date(y, m - 1, d);
    do {
      dt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1);
    } while (dt.getDay() === 0 || dt.getDay() === 6);
    return fmtDate(dt);
  }
  if (repeat === 'interval') {
    const days = repeatDays && repeatDays >= 1 ? Math.round(repeatDays) : 1;
    const dt = new Date(y, m - 1, d + days);
    return fmtDate(dt);
  }
  // monthly：目标月 = 当前月 + 1（0-based 的 m 即下月下标）
  const nextYear = y + Math.floor(m / 12);
  const monthIdx = m % 12;
  const lastDay = new Date(nextYear, monthIdx + 1, 0).getDate();
  return fmtDate(new Date(nextYear, monthIdx, Math.min(d, lastDay)));
}

/** 是否为工作日（周一至周五） */
export function isWorkday(date = new Date()): boolean {
  const day = date.getDay();
  return day !== 0 && day !== 6;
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
