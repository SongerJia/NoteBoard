// 正文任务清单提取（A 项：任务中心「来自当前文档」）

import { describe, expect, it } from 'vitest';
import { countOpenDocTasks, extractDocTasks } from '../../src/features/tasks/docTasks';

describe('extractDocTasks', () => {
  it('识别未完成与已完成任务并给出行号', () => {
    const md = ['# 标题', '', '- [ ] 写周报', '- [x] 回邮件', '正文'].join('\n');
    expect(extractDocTasks(md)).toEqual([
      { line: 3, text: '写周报', done: false, indent: 0 },
      { line: 4, text: '回邮件', done: true, indent: 0 },
    ]);
  });

  it('支持无序与有序列表、嵌套缩进', () => {
    const md = ['* [ ] 一', '  1. [x] 二', '\t- [ ] 三'].join('\n');
    const items = extractDocTasks(md);
    expect(items.map((i) => i.text)).toEqual(['一', '二', '三']);
    expect(items[1].done).toBe(true);
    expect(items[1].indent).toBe(2);
    expect(items[2].indent).toBe(4); // tab 计 4 空格
  });

  it('忽略代码块中的伪任务行', () => {
    const md = ['```md', '- [ ] 不应出现', '```', '- [ ] 应出现', '~~~', '- [ ] 也不应出现', '~~~'].join('\n');
    expect(extractDocTasks(md).map((i) => i.text)).toEqual(['应出现']);
  });

  it('忽略空任务与普通列表', () => {
    const md = ['- [ ]', '- 普通条目', '- [x]   ', '- [ ] 有效'].join('\n');
    expect(extractDocTasks(md).map((i) => i.text)).toEqual(['有效']);
  });

  it('空文本返回空数组', () => {
    expect(extractDocTasks('')).toEqual([]);
  });
});

describe('countOpenDocTasks', () => {
  it('只统计未完成', () => {
    const items = extractDocTasks(['- [ ] a', '- [x] b', '- [ ] c'].join('\n'));
    expect(countOpenDocTasks(items)).toBe(2);
  });
});