// 任务中心：轻量待办，支持关联文档路径，本地持久化

import { create } from 'zustand';

export interface Task {
  id: string;
  title: string;
  done: boolean;
  createdAt: number;
  /** 关联文档路径（可空） */
  docPath?: string;
}

const STORE_KEY = 'nb.tasks';

function load(): Task[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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
  addTask: (title: string, docPath?: string) => void;
  toggleTask: (id: string) => void;
  removeTask: (id: string) => void;
  clearDone: () => void;
  setPanelOpen: (open: boolean) => void;
}

export const useTasksStore = create<TasksState>((set, get) => ({
  tasks: load(),
  panelOpen: false,

  setPanelOpen: (open) => set({ panelOpen: open }),

  addTask: (title, docPath) => {
    const text = title.trim();
    if (!text) return;
    const task: Task = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: text,
      done: false,
      createdAt: Date.now(),
      docPath,
    };
    set((state) => {
      const tasks = [task, ...state.tasks];
      save(tasks);
      return { tasks };
    });
  },

  toggleTask: (id) => {
    set((state) => {
      const tasks = state.tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task));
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
    void get();
  },
}));
