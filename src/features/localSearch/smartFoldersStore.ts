// 智能文件夹弹窗开关（轻量 store）

import { create } from 'zustand';

interface SmartFoldersState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useSmartFoldersStore = create<SmartFoldersState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));