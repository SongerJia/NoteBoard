// 扩展包校验器单测：代码高亮 / 画布风格 / 文档模板

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateHighlightPack,
  validateCanvasPack,
  validateTemplatePack,
} from '../../src/features/packs/packValidators';

const examples = path.resolve(__dirname, '../../examples');

function loadPack(category: string, name: string) {
  const file = path.join(examples, `${category}-packs`, name);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

describe('扩展包校验器', () => {
  it('代码高亮：合法包通过，url() 被拒', () => {
    const ok = validateHighlightPack(loadPack('highlight', 'ink.nbpack.json'), 'ink.nbpack.json');
    expect(ok.ok).toBe(true);
    const bad = loadPack('highlight', 'ink.nbpack.json');
    bad.colors['--hljs-keyword'] = 'url(https://evil.example/x.css)';
    const failed = validateHighlightPack(bad, 'bad.nbpack.json');
    expect(failed.ok).toBe(false);
    expect(failed.issues.some((i) => i.code === 'value-invalid')).toBe(true);
  });

  it('代码高亮：新增的 dawn / forest / plum 均合法', () => {
    for (const name of ['dawn.nbpack.json', 'forest.nbpack.json', 'plum.nbpack.json']) {
      const result = validateHighlightPack(loadPack('highlight', name), name);
      expect(result.ok).toBe(true);
    }
  });

  it('画布风格：未知键被拒', () => {
    const ok = validateCanvasPack(loadPack('canvas', 'ink-board.nbpack.json'), 'ink-board.nbpack.json');
    expect(ok.ok).toBe(true);
    const bad = loadPack('canvas', 'ink-board.nbpack.json');
    bad.colors['--not-a-token'] = '#111111';
    const failed = validateCanvasPack(bad, 'bad.nbpack.json');
    expect(failed.ok).toBe(false);
    expect(failed.issues.some((i) => i.code === 'key-invalid')).toBe(true);
  });

  it('画布风格：新增的 warm-brown / deep-space 均合法', () => {
    for (const name of ['warm-brown.nbpack.json', 'deep-space.nbpack.json']) {
      const result = validateCanvasPack(loadPack('canvas', name), name);
      expect(result.ok).toBe(true);
    }
  });

  it('文档模板：合法包通过，空模板被拒', () => {
    const ok = validateTemplatePack(loadPack('template', 'daily.nbpack.json'), 'daily.nbpack.json');
    expect(ok.ok).toBe(true);
    const failed = validateTemplatePack({ schema: 1, id: 'x', name: '空', template: '' }, 'empty.nbpack.json');
    expect(failed.ok).toBe(false);
  });

  it('通用：id 非法被拒', () => {
    const result = validateHighlightPack(
      { schema: 1, id: 'Bad Id', name: 'x', colors: { '--hljs-keyword': '#ffffff' } },
      'bad-id.nbpack.json',
    );
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === 'id')).toBe(true);
  });
});