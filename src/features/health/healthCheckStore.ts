// 工作区健康检查弹窗开关（命令面板入口共用）
import { create } from 'zustand';

interface HealthCheckState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useHealthCheckStore = create<HealthCheckState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));