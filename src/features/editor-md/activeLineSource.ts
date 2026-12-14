// 活动行源码标记：把「光标所在的那一行/块」切换成源码形态显示。
//
// 当光标停在某个文本块（标题 / 段落 / 引用 / 列表项）时：
//   1. 在该块左侧浮出对应的 Markdown 标记（# 标题、> 引用、- / 1. 列表、[ ] 任务）；
//   2. 给该块加一道极淡主题色底板 + 左侧竖条，作为「当前行」高亮。
// 只依赖 Decoration.node 挂 class 与 data-src-marker 属性，标记由 CSS ::before(attr) 渲染，
// 不插入真实节点、不改变文档结构、不影响序列化与保存，也不抢光标。
// 仅在「光标（空选区）」时生效；存在真实选区时交给 selectionHighlight 的整块描边标识。

import { Extension } from '@tiptap/core';
import type { ResolvedPos } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const activeLineKey = new PluginKey<DecorationSet>('nbActiveLineSource');

// 这些块已有各自的源码/工具条呈现，不再叠加活动行标记
const SKIP_TYPES = new Set([
  'codeBlock',
  'mathBlock',
  'mermaidBlock',
  'plantumlBlock',
  'infographicBlock',
  'mindmapBlock',
  'table',
  'rawHtmlBlock',
  'detailsBlock',
]);

/** 依据光标所在块的祖先链，拼出 Markdown 行首标记字符串（外层在前）。 */
function markerFor($from: ResolvedPos): string {
  const parts: string[] = [];
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    const name = node.type.name;
    if (name === 'heading') {
      const level = Number(node.attrs.level) || 1;
      parts.unshift(`${'#'.repeat(Math.min(Math.max(level, 1), 6))} `);
    } else if (name === 'blockquote') {
      parts.unshift('> ');
    } else if (name === 'listItem') {
      const parentName = depth > 1 ? $from.node(depth - 1).type.name : '';
      if (parentName === 'orderedList') parts.unshift('1. ');
      else if (parentName === 'taskList') parts.unshift('[-] ');
      else parts.unshift('- ');
    } else if (name === 'taskItem') {
      parts.unshift(node.attrs.checked ? '[x] ' : '[ ] ');
    }
  }
  const joined = parts.join('');
  return joined ? joined.replace(/\s*$/, ' ') : '';
}

function buildDecorations(state: EditorState): DecorationSet {
  const { selection } = state;
  // 只在空选区（光标）时展示活动行源码标记；真实选区交给整块描边
  if (!selection.empty) return DecorationSet.empty;

  const $from = selection.$from;
  const parent = $from.parent;
  if (!parent.isTextblock || SKIP_TYPES.has(parent.type.name)) return DecorationSet.empty;

  const start = $from.before($from.depth);
  const end = $from.after($from.depth);
  if (start < 0 || end <= start) return DecorationSet.empty;

  const marker = markerFor($from);
  const attrs: Record<string, string> = { class: 'nb-active-line' };
  if (marker) attrs['data-src-marker'] = marker;

  return DecorationSet.create(state.doc, [Decoration.node(start, end, attrs)]);
}

/** 活动行源码标记扩展 */
export const ActiveLineSource = Extension.create({
  name: 'nbActiveLineSource',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: activeLineKey,
        state: {
          init: (_config, state) => buildDecorations(state),
          apply(tr, decorations, oldState, newState) {
            if (!tr.docChanged && oldState.selection.eq(newState.selection)) return decorations;
            return buildDecorations(newState);
          },
        },
        props: {
          decorations: (state) => activeLineKey.getState(state),
        },
      }),
    ];
  },
});