import { describe, expect, it } from 'vitest';
import {
  buildTagTree,
  extractDocTags,
  parseFrontmatterTags,
  parseInlineTags,
  removeTagFromMarkdown,
  splitFrontmatter,
} from '../../src/features/tags/tagIndex';

describe('行内 #标签', () => {
  it('基础与层级', () => {
    expect(parseInlineTags('今天研究 #技术/Java 与 #笔记 。')).toEqual(['技术/Java', '笔记']);
  });
  it('大小写不敏感去重，保留首次写法', () => {
    expect(parseInlineTags('#Java 和 #java')).toEqual(['Java']);
  });
  it('中文紧邻也能识别（正文语境）', () => {
    expect(parseInlineTags('这个话题#技术/Java 很有意思')).toEqual(['技术/Java']);
  });
  it('排除标题、颜色、实体、代码里的 #', () => {
    const body = '# 一级标题\n颜色 #fff #123456\n实体 &#123;\n```\n#code 不算\n```\n行内 `#x` 不算，正常 #真标签';
    expect(parseInlineTags(body)).toEqual(['真标签']);
  });
});

describe('frontmatter tags', () => {
  it('行内数组 / 逗号 / 列表式', () => {
    expect(parseFrontmatterTags('tags: [a, b]')).toEqual(['a', 'b']);
    expect(parseFrontmatterTags('tags: a, b')).toEqual(['a', 'b']);
    expect(parseFrontmatterTags('tags:\n  - x\n  - y')).toEqual(['x', 'y']);
  });
  it('splitFrontmatter 分离正文', () => {
    const { fm, body } = splitFrontmatter('---\ntags: [a]\n---\n正文 #b');
    expect(fm).toContain('tags: [a]');
    expect(body).toBe('正文 #b');
  });
});

describe('合并并集', () => {
  it('frontmatter ∪ 行内 去重', () => {
    const text = '---\ntags: [笔记, 技术/Java]\n---\n正文提到 #技术/Java 和 #临时';
    expect(extractDocTags(text)).toEqual(['笔记', '技术/Java', '临时']);
  });
});

describe('删除标签引用', () => {
  it('移除正文 #name 与 frontmatter 项', () => {
    const text = '---\ntags: [a, b]\n---\n正文 #a 和 #c 以及 #ab 不误删';
    const r = removeTagFromMarkdown(text, 'a');
    expect(r.changed).toBe(true);
    expect(r.content).toContain('tags: [b]');
    expect(r.content).not.toMatch(/#a(?![\p{L}\p{N}_\/\-])/u);
    expect(r.content).toContain('#c');
    expect(r.content).toContain('#ab');
  });
  it('无该标签时 changed=false', () => {
    const text = '正文 #b';
    expect(removeTagFromMarkdown(text, 'a').changed).toBe(false);
  });
});

describe('层级树计数', () => {
  it('子级向上汇总', () => {
    const tree = buildTagTree([
      { name: '技术/Java', count: 2 },
      { name: '技术/Java/并发', count: 1 },
      { name: '笔记', count: 3 },
    ]);
    const tech = tree.find((n) => n.full === '技术')!;
    expect(tech.total).toBe(3); // 2 + 1
    const j = tech.children.find((n) => n.full === '技术/Java')!;
    expect(j.count).toBe(2);
    expect(j.total).toBe(3);
  });
});