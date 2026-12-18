import { describe, expect, it } from 'vitest';
import {
  isValidPropKey,
  parseDocProperties,
  parseFrontmatterProps,
  setFrontmatterProp,
} from '../../src/features/properties/frontmatterProps';

describe('frontmatter 属性解析', () => {
  it('基础键值对', () => {
    const props = parseDocProperties('---\ntitle: 标题\nstatus: draft\n---\n正文');
    expect(props.map((p) => p.key)).toEqual(['title', 'status']);
    expect(props[0].value).toBe('标题');
    expect(props[1].value).toBe('draft');
  });

  it('无 frontmatter 返回空', () => {
    expect(parseDocProperties('# 只有正文\n正常内容')).toEqual([]);
  });

  it('列表值与内联数组', () => {
    const props = parseFrontmatterProps('tags:\n  - a\n  - b\nauthors: [张三, 李四]');
    expect(props[0].value).toBe('a, b');
    expect(props[0].isList).toBe(true);
    expect(props[1].value).toBe('张三, 李四');
  });

  it('带引号的值去引号显示', () => {
    const props = parseFrontmatterProps('title: " hello "\nnote: \'world\'');
    expect(props[0].value).toBe(' hello ');
    expect(props[1].value).toBe('world');
  });
});

describe('frontmatter 属性写入', () => {
  const base = '---\ntitle: 标题\n---\n正文';

  it('更新已有键', () => {
    expect(setFrontmatterProp(base, 'title', '新标题')).toBe('---\ntitle: 新标题\n---\n正文');
  });

  it('新增键追加到末尾', () => {
    expect(setFrontmatterProp(base, 'status', 'draft')).toBe('---\ntitle: 标题\nstatus: draft\n---\n正文');
  });

  it('删除键', () => {
    expect(setFrontmatterProp(base, 'title', null)).toBe('正文');
  });

  it('无 frontmatter 时新建', () => {
    expect(setFrontmatterProp('正文', 'status', 'draft')).toBe('---\nstatus: draft\n---\n正文');
  });

  it('删除列表块整段', () => {
    const text = '---\ntags:\n  - a\n  - b\ntitle: x\n---\nbody';
    expect(setFrontmatterProp(text, 'tags', null)).toBe('---\ntitle: x\n---\nbody');
  });

  it('保留 CRLF 换行', () => {
    const text = '---\r\ntitle: a\r\n---\r\nbody';
    expect(setFrontmatterProp(text, 'title', 'b')).toBe('---\r\ntitle: b\r\n---\r\nbody');
  });

  it('非法键名拒绝', () => {
    expect(isValidPropKey('a:b')).toBe(false);
    expect(isValidPropKey('ok')).toBe(true);
    expect(isValidPropKey('  ')).toBe(false);
  });
});