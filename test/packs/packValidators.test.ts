// 扩展包校验器单测：排版预设 / 代码高亮 / 画布风格 / 文档模板

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateTypographyPack,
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
  it('排版预设：合法包通过', () => {
    const result = validateTypographyPack(loadPack('typography', 'handwriting.nbpack.json'), 'handwriting.nbpack.json');
    expect(result.ok).toBe(true);
    expect(result.pack?.id).toBe('handwriting');
  });

  it('排版预设：非法键与非法数值被拒', () => {
    const pack = loadPack('typography', 'handwriting.nbpack.json');
    pack.typography.unknownField = 'x';
    pack.typography.contentFontSize = '巨大';
    const result = validateTypographyPack(pack, 'bad.nbpack.json');
    expect(result.ok).toBe(false);
    expect(result.issues.map((i) => i.code)).toContain('key-invalid');
    expect(result.issues.map((i) => i.code)).toContain('value-invalid');
  });

  it('代码高亮：合法包通过，url() 被拒', () => {
    const ok = validateHighlightPack(loadPack('highlight', 'ink.nbpack.json'), 'ink.nbpack.json');
    expect(ok.ok).toBe(true);
    const bad = loadPack('highlight', 'ink.nbpack.json');
    bad.colors['--hljs-keyword'] = 'url(https://evil.example/x.css)';
    const failed = validateHighlightPack(bad, 'bad.nbpack.json');
    expect(failed.ok).toBe(false);
    expect(failed.issues.some((i) => i.code === 'value-invalid')).toBe(true);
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

  it('文档模板：合法包通过，空模板被拒', () => {
    const ok = validateTemplatePack(loadPack('template', 'daily.nbpack.json'), 'daily.nbpack.json');
    expect(ok.ok).toBe(true);
    const failed = validateTemplatePack({ schema: 1, id: 'x', name: '空', template: '' }, 'empty.nbpack.json');
    expect(failed.ok).toBe(false);
  });

  it('通用：id 非法被拒', () => {
    const result = validateTypographyPack(
      { schema: 1, id: 'Bad Id', name: 'x', typography: { contentFontSize: 16 } },
      'bad-id.nbpack.json',
    );
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === 'id')).toBe(true);
  });
});
