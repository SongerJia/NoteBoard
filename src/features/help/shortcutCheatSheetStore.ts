// 快捷键速查浮层的开关状态（F1 / 命令面板共用）

import { create } from 'zustand';

interface ShortcutCheatSheetState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useShortcutCheatSheetStore = create<ShortcutCheatSheetState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));