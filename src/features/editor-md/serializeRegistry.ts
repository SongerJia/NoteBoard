// NoteBoard Markdown 序列化能力注册表
//
// 🔴 启动链解耦（gate:budget / 启动性能计划 P2）：
//    保存与会话链只需要「把可视化文档物化成 Markdown」这一能力，
//    但该能力的实现（serialize.ts）静态依赖 @tiptap + prosemirror 运行时（约 489 KiB）。
//    因此这里只保留能力接口，实现由 Markdown 编辑器分包在加载时注册，
//    首屏路径（saveDocument / visualSnapshot / documentSession）不得直接 import serialize.ts。
//
// 不变量：暂存快照只有可视化编辑器产生过（stagePendingVisualSnapshot 由 TipTapEditor 调用），
//        故 flush 时实现必定已注册；未注册时按「无编辑器」语义返回 null，保留 pending。

import type { Editor } from '@tiptap/core';
import type { MarkdownManagerLike } from './serialize';

export interface MarkdownSerializerImplementation {
  /** 从编辑器实例序列化（供无纯适配器配置时降级使用） */
  serializeMarkdown: (editor: Editor) => string;
  /** 对不可变文档快照序列化（J2 纯适配器，主路径） */
  serializeMarkdownFromDoc: (
    manager: MarkdownManagerLike,
    schema: { nodeFromJSON(json: unknown): { eq(other: unknown): boolean } },
    doc: {
      toJSON(): ReturnType<Editor['getJSON']>;
      eq(other: unknown): boolean;
      attrs?: Record<string, unknown>;
    },
  ) => string;
}

let implementation: MarkdownSerializerImplementation | null = null;

/** 由 Markdown 编辑器分包在模块求值时注册（幂等覆盖） */
export function registerMarkdownSerializer(next: MarkdownSerializerImplementation): void {
  implementation = next;
}

/** 取当前已注册的序列化实现；可视化编辑器未加载时为 null */
export function getMarkdownSerializer(): MarkdownSerializerImplementation | null {
  return implementation;
}