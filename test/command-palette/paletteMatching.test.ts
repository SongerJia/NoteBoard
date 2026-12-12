// 命令面板匹配与排序（S23）
//
// 保障点：
// 1. 中文命令支持首字母（dksz）与全拼（dakaishezhi）匹配；
// 2. 匹配质量分层：字面精确 > 标题前缀 > 标题包含 > 关键词词首 > 拼音；
// 3. 排序取最高分，同分时短标题优先；
// 4. 完全不相关的查询返回 0。

import { describe, expect, it } from 'vitest';
import { rankByQuery, scoreMatch } from '../../src/features/command-palette/paletteMatching';

const save = { title: '保存当前文档', keywords: '保存 save 写盘' };
const settings = { title: '打开设置', keywords: '设置 偏好 外观' };
const theme = { title: '切换主题：青瓷', subtitle: '清透的青绿色', keywords: '主题 配色 青瓷' };

describe('scoreMatch', () => {
  it('字面精确/前缀/包含依次递减', () => {
    expect(scoreMatch(save, '保存当前文档')).toBe(100);
    expect(scoreMatch(save, '保存当')).toBeGreaterThan(scoreMatch(save, '文档'));
    expect(scoreMatch(save, '文档')).toBeGreaterThan(0);
  });

  it('支持拼音首字母', () => {
    expect(scoreMatch(settings, 'dksz')).toBeGreaterThan(0);
    expect(scoreMatch(save, 'bcdqwd')).toBeGreaterThan(0);
  });

  it('支持全拼', () => {
    expect(scoreMatch(settings, 'dakaishezhi')).toBeGreaterThan(0);
    expect(scoreMatch(save, 'baocundangqianwendang')).toBeGreaterThan(0);
  });

  it('忽略空格差异：输入「新建 Markdown」可命中「新建 Markdown 文档」', () => {
    const item = { title: '新建 Markdown 文档', keywords: '新建 markdown 文档 create' };
    expect(scoreMatch(item, '新建 Markdown')).toBeGreaterThan(0);
    expect(scoreMatch(item, '新建markdown')).toBeGreaterThan(0);
  });

  it('关键词词首命中', () => {
    expect(scoreMatch(save, 'save')).toBeGreaterThan(0);
  });

  it('副标题命中', () => {
    expect(scoreMatch(theme, '青绿')).toBeGreaterThan(0);
  });

  it('无关查询返回 0', () => {
    expect(scoreMatch(save, 'qwertyuiop')).toBe(0);
    expect(scoreMatch(save, '')).toBe(0);
  });
});

describe('rankByQuery', () => {
  it('按分数排序，字面命中优先', () => {
    const ranked = rankByQuery([settings, save], '保存');
    expect(ranked[0].item.title).toBe('保存当前文档');
  });

  it('拼音查询也能召回并按质量排序', () => {
    const ranked = rankByQuery([save, settings], 'dksz');
    expect(ranked.length).toBe(1);
    expect(ranked[0].item.title).toBe('打开设置');
  });

  it('过滤掉不匹配项', () => {
    const ranked = rankByQuery([save, settings, theme], '设置');
    expect(ranked.map((r) => r.item.title)).toContain('打开设置');
    expect(ranked.map((r) => r.item.title)).not.toContain('切换主题：青瓷');
  });
});