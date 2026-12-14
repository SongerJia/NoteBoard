// 任务中心：轻量待办，支持关联文档、到期日与优先级（本地持久化）
//
// 体验升级（S23）：
// 1. 每条任务可带「到期日」与「优先级」；旧数据自动补默认值，不丢已有任务；
// 2. 面板按「逾期 → 今天 → 未来 → 无日期」排序，同组按优先级；
// 3. 支持从任务跳回关联文档。

import { create } from 'zustand';

export type TaskPriority = 'low' | 'normal' | 'high';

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
  addTask: (title: string, docPath?: string, options?: { dueDate?: string; startDate?: string; priority?: TaskPriority }) => void;
  toggleTask: (id: string) => void;
  updateTask: (id: string, patch: Partial<Pick<Task, 'title' | 'docPath' | 'startDate' | 'dueDate' | 'priority'>>) => void;
  /** 从表格回读：按外部时间戳写回任务（仅当任务存在） */
  applyExternalUpdate: (id: string, patch: Partial<Pick<Task, 'title' | 'docPath' | 'startDate' | 'dueDate' | 'priority' | 'done'>>, updatedAt: number) => void;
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
      const tasks = state.tasks.map((task) => (task.id === id ? { ...task, done: !task.done, updatedAt: Date.now() } : task));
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

/** 当日待完成：未完成且结束日期 ≥ 今天（今天及之后到期的未完成任务） */
export function isTodayPending(task: Task, today = new Date()): boolean {
  if (task.done || !task.dueDate) return false;
  return task.dueDate >= todayStr(today);
}

/** 当日待完成数量（未完成 && dueDate ≥ 今天） */
export function countTodayPending(tasks: Task[], today = new Date()): number {
  return tasks.filter((task) => isTodayPending(task, today)).length;
}
