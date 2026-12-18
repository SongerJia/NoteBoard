import { describe, expect, it } from 'vitest';
import { findUnlinkedMentions } from '../../src/features/wikilink/backlinks';

describe('findUnlinkedMentions 未链接提及', () => {
  it('纯文本提及会被找到，已用 [[...]] 链接的不算', () => {
    const content = ['本文提到了笔记甲', '这里 [[笔记甲]] 是链接', '再说一次笔记甲'].join('\n');
    const items = findUnlinkedMentions(content, '笔记甲');
    expect(items.map((i) => i.line)).toEqual([0, 2]);
  });

  it('嵌入 ![[...]] 也不算未链接', () => {
    expect(findUnlinkedMentions('![[笔记甲]] 嵌入引用', '笔记甲')).toEqual([]);
  });

  it('跳过代码块与行内代码', () => {
    const content = ['```', '笔记甲 在代码块里', '```', '`笔记甲` 行内代码', '普通 笔记甲'].join('\n');
    const items = findUnlinkedMentions(content, '笔记甲');
    expect(items.map((i) => i.line)).toEqual([4]);
  });

  it('大小写不敏感', () => {
    expect(findUnlinkedMentions('这里提到 Notebook 这个词', 'notebook').length).toBe(1);
  });

  it('空标题返回空', () => {
    expect(findUnlinkedMentions('任何内容', '   ')).toEqual([]);
  });
});