// 插入目录（TOC）：按文档标题层级生成可点击的锚点列表
//
// - 可视化模式：插入嵌套 bulletList，条目为 `[标题](#slug)` 链接（配合 HeadingAnchor 生成的 id 跳转）
// - 源码模式：在光标处插入等价的 Markdown 列表文本
// 只处理 1~4 级标题；不改变文档其它内容，插入操作可撤销。

import type { Editor } from '@tiptap/core';
import { getMdSourceView, getMdTipTapEditor } from './editorInstances';
import { headingSlug } from './headingSlug';

export interface TocHeading {
  level: number;
  text: string;
}

interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

/** 收集可入目录的标题（1~4 级，忽略空标题） */
export function collectHeadings(editor: Editor): TocHeading[] {
  const headings: TocHeading[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name !== 'heading') return true;
    const level = Number(node.attrs.level ?? 1);
    if (level < 1 || level > 4) return false;
    const text = node.textContent.trim();
    if (text) headings.push({ level, text });
    return false;
  });
  return headings;
}

/** 生成可视化模式的嵌套列表 JSON */
export function buildTocNode(headings: TocHeading[]): PMNode | null {
  if (headings.length === 0) return null;
  const root: PMNode = { type: 'bulletList', content: [] };
  const stack: Array<{ level: number; node: PMNode }> = [{ level: 0, node: root }];

  for (const heading of headings) {
    while (stack.length > 1 && stack[stack.length - 1].level >= heading.level) stack.pop();
    const parent = stack[stack.length - 1].node;
    const item: PMNode = {
      type: 'listItem',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: heading.text,
              marks: [{ type: 'link', attrs: { href: `#${headingSlug(heading.text)}` } }],
            },
          ],
        },
      ],
    };
    parent.content = parent.content ?? [];
    parent.content.push(item);
    stack.push({ level: heading.level, node: item });
  }
  return root;
}

/** 生成源码模式的 Markdown 目录文本 */
export function buildTocMarkdown(headings: TocHeading[]): string {
  if (headings.length === 0) return '';
  const baseLevel = Math.min(...headings.map((h) => h.level));
  return `${headings
    .map((h) => {
      const indent = '  '.repeat(Math.max(0, h.level - baseLevel));
      return `${indent}- [${h.text}](#${headingSlug(h.text)})`;
    })
    .join('\n')}\n`;
}

/**
 * 插入目录；返回插入的条目数（0 表示没有标题或无法插入）。
 * 源码模式优先（当前挂载的内核），否则走可视化编辑器。
 */
export function insertTableOfContents(docKey: string): number {
  const source = getMdSourceView(docKey);
  if (source) {
    // 从源码文本里解析标题
    const headings: TocHeading[] = [];
    let fence: string | null = null;
    for (const line of source.state.doc.toString().split(/\r?\n/)) {
      const fenceMatch = /^\s*(```+|~~~+)/.exec(line);
      if (fenceMatch) {
        const marker = fenceMatch[1][0];
        if (fence === null) fence = marker;
        else if (fence === marker) fence = null;
        continue;
      }
      if (fence) continue;
      const headingMatch = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
      if (headingMatch) headings.push({ level: headingMatch[1].length, text: headingMatch[2].trim() });
    }
    const text = buildTocMarkdown(headings);
    if (!text) return 0;
    const pos = source.state.selection.main.head;
    source.dispatch({ changes: { from: pos, insert: text } });
    source.focus();
    return headings.length;
  }

  const editor = getMdTipTapEditor(docKey);
  if (!editor || editor.isDestroyed) return 0;
  const headings = collectHeadings(editor);
  const node = buildTocNode(headings);
  if (!node) return 0;
  editor.chain().focus().insertContent(node).run();
  return headings.length;
}