// 文档内锚点跳转：`[标题](#slug)` 链接在没有 DOM id 时，按 slug 在标题节点里查找并滚动
//
// 为什么不用渲染层 id：ProseMirror 的 props.attributes 是编辑器级而非节点级；
// 用 node decoaration 注入 id 需要在每个事务里扫描全文（大文档会进入热路径）。
// 这里只在「点击锚点」时做一次扫描，正常编辑零开销。

import { getMdTipTapEditor } from './editorInstances';
import { headingSlug } from './headingSlug';

/** 在当前可视化文档中按 slug 查找标题并滚动；成功返回 true */
export function scrollToHeadingBySlug(docKey: string, slug: string): boolean {
  if (!slug) return false;
  const editor = getMdTipTapEditor(docKey);
  if (!editor || editor.isDestroyed) return false;

  let targetPos: number | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (targetPos !== null) return false;
    if (node.type.name !== 'heading') return true;
    if (headingSlug(node.textContent) === slug) {
      targetPos = pos + 1;
      return false;
    }
    return true;
  });

  if (targetPos === null) return false;
  editor.chain().focus().setTextSelection(targetPos).scrollIntoView().run();
  return true;
}