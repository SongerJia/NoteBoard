// 任务中心勾选回写正文（A 二期）
//
// 设计：两种内核各自走原生编辑事务，保证
// 1. 进入文档历史（可撤销）；2. 触发既有 updateListener → 脏标记/自动保存；
// 3. 不做批量重写，只改当前行的 `[ ]` / `[x]`（或对应 taskItem 节点属性）。
//
// 只读场景（沉浸阅读等）由调用方根据自身状态决定是否允许调用。

import type { Editor } from '@tiptap/core';
import { getMdSourceView, getMdTipTapEditor } from '../editor-md/editorInstances';

/** 从一行 Markdown 里定位复选框字符：返回字符偏移与目标字符；找不到返回 null */
export function locateCheckbox(lineText: string): { index: number; next: ' ' | 'x' } | null {
  const match = /\[([ xX])\]/.exec(lineText);
  if (!match) return null;
  const current = match[1].toLowerCase();
  // match.index 指向 '['，复选框字符在 +1
  return { index: match.index + 1, next: current === 'x' ? ' ' : 'x' };
}

/** 源码模式：替换指定行的复选框字符 */
function toggleInSource(docKey: string, line: number): boolean {
  const view = getMdSourceView(docKey);
  if (!view) return false;
  const total = view.state.doc.lines;
  if (line < 1 || line > total) return false;
  const info = view.state.doc.line(line);
  const target = locateCheckbox(info.text);
  if (!target) return false;
  view.dispatch({
    changes: { from: info.from + target.index, to: info.from + target.index + 1, insert: target.next },
  });
  return true;
}

/** 可视化模式：找到对应 taskItem 节点并切换 checked 属性 */
function toggleInVisual(docKey: string, text: string): boolean {
  const editor = getMdTipTapEditor(docKey) as Editor | undefined;
  if (!editor || editor.isDestroyed) return false;

  const needle = text.trim().slice(0, 30);
  if (!needle) return false;

  let target: { pos: number; checked: boolean; attrs: Record<string, unknown> } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (target) return false;
    if (node.type.name !== 'taskItem') return true;
    // 用节点文本判断，避免文本节点被行内标记切分导致匹配不到
    if (!node.textContent.includes(needle)) return true;
    target = { pos, checked: Boolean(node.attrs.checked), attrs: node.attrs as Record<string, unknown> };
    return false;
  });

  if (!target) return false;
  // TS 不会跟踪回调内的赋值，这里显式收窄
  const found = target as { pos: number; checked: boolean; attrs: Record<string, unknown> };
  const { pos, checked, attrs } = found;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.setNodeMarkup(pos, undefined, { ...attrs, checked: !checked });
      return true;
    })
    .run();
  return true;
}

/** 切换某条正文待办的完成状态；成功返回 true（失败时调用方可回退 UI 或提示） */
export function toggleDocTask(docKey: string, line: number, text: string): boolean {
  // 优先当前实际挂载的内核；两者只会有一个处于可用状态
  if (getMdSourceView(docKey)) return toggleInSource(docKey, line);
  return toggleInVisual(docKey, text);
}