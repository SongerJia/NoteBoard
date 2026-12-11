// 命令面板（Command Palette）：全局入口，Ctrl/Cmd+K 唤起
// 与本地搜索、设置弹窗同一层级：先收起设置，再打开面板

import { create } from 'zustand';

interface CommandPaletteState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

export const useCommandPaletteStore = create<CommandPaletteState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set((s) => ({ open: !s.open })),
}));
