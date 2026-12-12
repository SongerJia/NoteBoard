// 文件树拖拽移动：拖拽会话状态（源节点 + 当前悬停目录）
//
// 说明：Tauri 的 dragDropEnabled 会接管原生 HTML5 拖放，内部拖拽统一用指针事件实现
// （与收藏列表的做法一致）。这里只存会话状态，真正的移动逻辑见 moveNode.ts。

import { create } from 'zustand';

export interface DragSource {
  path: string;
  name: string;
  isDir: boolean;
  parent: string;
}

interface DragMoveState {
  source: DragSource | null;
  /** 当前悬停的合法目标目录（null 表示无） */
  targetDir: string | null;
  begin: (source: DragSource) => void;
  setTarget: (dir: string | null) => void;
  end: () => void;
}

export const useDragMoveStore = create<DragMoveState>((set) => ({
  source: null,
  targetDir: null,
  begin: (source) => set({ source, targetDir: null }),
  setTarget: (targetDir) => set({ targetDir }),
  end: () => set({ source: null, targetDir: null }),
}));

/** 判断目标目录是否可作为 src 的落点（不能是自身/子目录/原父目录） */
export function isValidMoveTarget(source: DragSource, targetDir: string): boolean {
  const normalize = (value: string) => value.replace(/\\/g, '/').replace(/\/+$/g, '');
  const target = normalize(targetDir);
  const srcPath = normalize(source.path);
  const srcParent = normalize(source.parent);
  if (!target) return false;
  if (target === srcParent) return false;
  if (source.isDir && (target === srcPath || target.startsWith(`${srcPath}/`))) return false;
  return true;
}