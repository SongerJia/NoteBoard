// 日历面板开关（轻量 store，供命令面板与 App 挂载共用）

import { create } from 'zustand';

interface CalendarState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useCalendarStore = create<CalendarState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));