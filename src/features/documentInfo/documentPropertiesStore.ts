// 文档属性弹窗的开关状态（命令面板 / 后续入口共用）

import { create } from 'zustand';

interface DocumentPropertiesState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useDocumentPropertiesStore = create<DocumentPropertiesState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));