// 正文行内 #标签的轻量装饰：给匹配区间套一层 chip 样式（不改文本、不影响编辑）。
// 色相由标签名派生，底色/描边与主题表面/文字混合，随浅深主题自适应。
import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { findInlineTagRanges } from './tagIndex';
import { useTagsStore } from './tagsStore';

const inlineTagKey = new PluginKey<DecorationSet>('nbInlineTagChips');

function build(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock || node.type.name === 'codeBlock') return;
    if (!node.textContent.includes('#')) return;
    let offset = pos + 1;
    node.forEach((child) => {
      if (child.isText && child.text && !child.marks.some((m) => m.type.name === 'code')) {
        for (const r of findInlineTagRanges(child.text)) {
          const col = useTagsStore.getState().colorFor(r.name);
          decos.push(
            Decoration.inline(offset + r.from, offset + r.to, {
              class: 'nb-inline-tag',
              style: `--nb-tag-h:${Math.round(col.hue)};--nb-tag-s:${col.sat}%;--nb-tag-l:${col.light}%`,
              'data-tag': r.name,
            } as Record<string, string>),
          );
        }
      }
      offset += child.nodeSize;
    });
  });
  return DecorationSet.create(doc, decos);
}

export const InlineTagChips = Extension.create({
  name: 'nbInlineTagChips',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: inlineTagKey,
        state: {
          init: (_config, state: EditorState) => build(state.doc),
          apply(tr, decorations, _oldState, newState) {
            if (!tr.docChanged) return decorations;
            return build(newState.doc);
          },
        },
        props: { decorations: (state) => inlineTagKey.getState(state) },
      }),
    ];
  },
});