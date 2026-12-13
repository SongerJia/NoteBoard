// 附件管理弹窗开关（命令面板等入口共用）
import { create } from 'zustand';

interface AttachmentManagerState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useAttachmentManagerStore = create<AttachmentManagerState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));