// 模板选择弹窗开关（轻量 store）

import { create } from 'zustand';

interface TemplatePickerState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useTemplatePickerStore = create<TemplatePickerState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));