// 插入目录（TOC）：slug 生成与 Markdown 目录文本（纯函数）

import { describe, expect, it } from 'vitest';
import { headingSlug } from '../../src/features/editor-md/headingSlug';
import { buildTocMarkdown } from '../../src/features/editor-md/tocInsert';

describe('headingSlug', () => {
  it('空白转连字符并小写', () => {
    expect(headingSlug('Hello World')).toBe('hello-world');
  });

  it('保留中文与数字', () => {
    expect(headingSlug('第一章 概述')).toBe('第一章-概述');
    expect(headingSlug('2026 年计划')).toBe('2026-年计划');
  });

  it('去掉常见标点', () => {
    expect(headingSlug('为什么？（上）')).toBe('为什么上');
    expect(headingSlug('A: B, C.')).toBe('a-b-c');
  });

  it('合并连续连字符并去掉首尾', () => {
    expect(headingSlug('  -- 标题 --  ')).toBe('标题');
  });

  it('空标题返回空串', () => {
    expect(headingSlug('   ')).toBe('');
  });
});

describe('buildTocMarkdown', () => {
  it('按层级缩进并生成锚点链接', () => {
    const md = buildTocMarkdown([
      { level: 1, text: '总览' },
      { level: 2, text: '背景' },
      { level: 2, text: '目标' },
      { level: 1, text: '方案' },
    ]);
    expect(md).toBe(
      ['- [总览](#总览)', '  - [背景](#背景)', '  - [目标](#目标)', '- [方案](#方案)', ''].join('\n'),
    );
  });

  it('以最小层级为基准缩进', () => {
    const md = buildTocMarkdown([
      { level: 2, text: '甲' },
      { level: 3, text: '乙' },
    ]);
    expect(md).toBe('- [甲](#甲)\n  - [乙](#乙)\n');
  });

  it('空输入返回空串', () => {
    expect(buildTocMarkdown([])).toBe('');
  });
});