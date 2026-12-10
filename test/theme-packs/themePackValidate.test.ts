// 主题包校验器单测：用内置「晨光」的真实 token 作为合法样本
// 详见 docs/主题插件通道设计.md §11 验收标准

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { validateThemePack } from '../../src/features/theme-packs/themePackValidate';
import { REQUIRED_TOKENS } from '../../src/core/theme/tokens';

function readBuiltinTokens(): Record<string, string> {
  const cssPath = path.resolve(__dirname, '../../src/styles/globals.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  const start = css.indexOf(':root[data-theme="chen-guang"] {');
  const end = css.indexOf(':root[data-theme="hu-po"] {', start);
  const block = css.slice(start, end);
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    if (!(match[1] in tokens)) tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

const builtinTokens = readBuiltinTokens();

function makePack(overrides: Record<string, unknown> = {}) {
  return {
    schema: 1,
    id: 'test-pack',
    name: '测试主题',
    scheme: 'light' as const,
    preview: { bg: '#ffffff', accent: '#3b82f6' },
    tokens: { ...builtinTokens },
    ...overrides,
  };
}

describe('validateThemePack', () => {
  it('接受由内置主题 token 构成的合法主题包', () => {
    const result = validateThemePack(makePack(), 'test.nbtheme.json');
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.pack?.selectionId).toBe('pack:test-pack');
    expect(Object.keys(result.pack?.tokens ?? {}).length).toBeGreaterThanOrEqual(
      REQUIRED_TOKENS.length,
    );
  });

  it('缺少必需 token 时拒绝并列出缺失项', () => {
    const tokens = { ...builtinTokens };
    delete tokens['--editor-text'];
    const result = validateThemePack(makePack({ tokens }), 'missing.nbtheme.json');
    expect(result.ok).toBe(false);
    const issue = result.issues.find((item) => item.code === 'tokens-missing');
    expect(issue).toBeDefined();
    expect(issue?.items).toContain('--editor-text');
  });

  it('对比度不足时拒绝并给出比值', () => {
    const tokens = { ...builtinTokens, '--editor-text': '#ffffff' };
    const result = validateThemePack(makePack({ tokens }), 'contrast.nbtheme.json');
    expect(result.ok).toBe(false);
    const issue = result.issues.find((item) => item.code === 'contrast');
    expect(issue).toBeDefined();
    expect(issue?.items?.join(' ')).toContain('--editor-text');
  });

  it('拒绝 url() 等可外联写法', () => {
    const tokens = { ...builtinTokens, '--editor-bg': 'url(https://example.com/a.png)' };
    const result = validateThemePack(makePack({ tokens }), 'inject.nbtheme.json');
    expect(result.ok).toBe(false);
    expect(result.issues.some((item) => item.code === 'value-invalid')).toBe(true);
  });

  it('拒绝与内置主题重名的 id', () => {
    const result = validateThemePack(makePack({ id: 'chen-guang' }), 'conflict.nbtheme.json');
    expect(result.ok).toBe(false);
    expect(result.issues.some((item) => item.code === 'id')).toBe(true);
  });

  it('拒绝非法 JSON', () => {
    const result = validateThemePack('not-an-object', 'bad.nbtheme.json');
    expect(result.ok).toBe(false);
    expect(result.issues[0].code).toBe('json');
  });
});
