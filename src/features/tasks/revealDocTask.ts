// 把任务中心里「来自当前文档」的条目定位到编辑器对应位置
//
// 定位策略：
// - 源码模式（CodeMirror 已挂载）：按行号定位并选中整行；
// - 可视化模式（TipTap 已挂载）：在文本节点里查找任务文本并选中；
// - 编辑器尚未挂载（懒加载 / 模式切换中）：返回 false，由调用方打开文档后重试。

import type { Editor } from '@tiptap/core';
import { getMdSourceView, getMdTipTapEditor } from '../editor-md/editorInstances';

/** 在可视化文档里查找文本位置（只在文本节点内匹配，取前 40 字，避免过长就匹配不到） */
function findTextPosition(editor: Editor, text: string): { from: number; to: number } | null {
  const needle = text.trim().slice(0, 40);
  if (!needle) return null;
  let found: { from: number; to: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (!node.isText || !node.text) return true;
    const index = node.text.indexOf(needle);
    if (index < 0) return true;
    found = { from: pos + index, to: pos + index + Math.min(needle.length, node.text.length - index) };
    return false;
  });
  return found;
}

/** 定位任务；成功返回 true */
export function revealDocTask(docKey: string, line: number, text: string): boolean {
  const source = getMdSourceView(docKey);
  if (source) {
    const target = Math.max(1, Math.min(line, source.state.doc.lines));
    const info = source.state.doc.line(target);
    source.dispatch({ selection: { anchor: info.from, head: info.to }, scrollIntoView: true });
    source.focus();
    return true;
  }

  const editor = getMdTipTapEditor(docKey);
  if (!editor || editor.isDestroyed) return false;

  const pos = findTextPosition(editor, text);
  if (!pos) return false;
  editor.chain().focus().setTextSelection({ from: pos.from, to: pos.to }).scrollIntoView().run();
  return true;
}