// NoteBoard 多维表格「长文本富文本编辑器」按需加载
//
// 🔴 体积约束（docs/performance/S17 与 S21）：
//    `BitableRichTextEditor` 复用了整条 Markdown 编辑器链路（TipTap + prosemirror + 工具栏
//    + 右键菜单等，约 600 KiB）。它只在「编辑 Markdown 长文本单元格」时才需要，
//    但此前被 BitableCellEditor / BitableLongTextPopover 静态导入，导致打开任何多维表格
//    都要先付这笔钱。因此组件侧改用 React.lazy，这里负责幂等的动态导入与预热。

export type BitableRichTextModule = typeof import('./BitableRichTextEditor');

let loading: Promise<BitableRichTextModule> | null = null;

/** 动态加载富文本编辑器模块；失败可重试 */
export function loadBitableRichText(): Promise<BitableRichTextModule> {
  if (!loading) {
    loading = import('./BitableRichTextEditor').catch((error) => {
      // 允许下次重试（避免一次抖动导致编辑器永久不可用）
      loading = null;
      throw error;
    });
  }
  return loading;
}

/** 在用户明确要编辑长文本时提前预热（不阻塞、失败静默） */
export function prefetchBitableRichText(): void {
  void loadBitableRichText().catch(() => undefined);
}