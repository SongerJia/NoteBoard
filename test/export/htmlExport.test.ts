// HTML 导出：文档骨架与路径生成

import { describe, expect, it } from 'vitest';
import { buildHtmlDocument, defaultHtmlPath } from '../../src/features/export/markdownHtmlExport';

describe('buildHtmlDocument', () => {
  it('生成完整骨架并转义标题', () => {
    const html = buildHtmlDocument('A & B', '<p>正文</p>');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>A &amp; B</title>');
    expect(html).toContain('<p>正文</p>');
    expect(html).toContain('<style>');
  });

  it('可选元信息也会转义', () => {
    const html = buildHtmlDocument('t', '<p>x</p>', 'C:/notes/<a>.md');
    expect(html).toContain('C:/notes/&lt;a&gt;.md');
  });
});

describe('defaultHtmlPath', () => {
  it('去掉 Markdown 扩展名并改为 .html', () => {
    expect(defaultHtmlPath('笔记.md', 'C:/notes/笔记.md')).toBe('C:/notes/笔记.html');
    expect(defaultHtmlPath('note.markdown', null)).toBe('note.html');
  });

  it('无扩展名时直接加 .html', () => {
    expect(defaultHtmlPath('untitled', null)).toBe('untitled.html');
  });
});