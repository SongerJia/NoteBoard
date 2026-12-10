// 主题包运行时：CSS 生成与首屏缓存引导
// jsdom 环境，直接检查注入到 <head> 的 <style> 与注册表

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildThemePackCss, bootstrapThemePackCacheSync } from '../../src/features/theme-packs/themePackStore';
import { clearExternalThemes, getThemeMeta } from '../../src/core/theme/themes';
import type { ValidatedThemePack } from '../../src/features/theme-packs/themePackTypes';

const CACHE_KEY = 'nb.themePacks.cache';
const DIR_KEY = 'nb.themePacks.dir';
const DISABLED_KEY = 'nb.themePacks.disabled';
const STYLE_ID = 'nb-theme-packs';

function fakePack(): ValidatedThemePack {
  return {
    selectionId: 'pack:demo',
    id: 'demo',
    name: '演示',
    description: '',
    author: '',
    version: '1.0.0',
    scheme: 'light',
    preview: { bg: '#ffffff', accent: '#3b82f6' },
    tokens: { '--editor-bg': '#ffffff', '--editor-text': '#111111' },
    style: {},
    filePath: 'demo.nbtheme.json',
  };
}

beforeEach(() => {
  localStorage.clear();
  clearExternalThemes();
  document.getElementById(STYLE_ID)?.remove();
});

afterEach(() => {
  localStorage.clear();
  clearExternalThemes();
  document.getElementById(STYLE_ID)?.remove();
});

describe('buildThemePackCss', () => {
  it('生成与内置主题同构的 data-theme 选择器', () => {
    const css = buildThemePackCss([fakePack()]);
    expect(css).toContain(':root[data-theme="pack:demo"]');
    expect(css).toContain('color-scheme: light;');
    expect(css).toContain('--editor-bg: #ffffff;');
    expect(css).toContain('--shadow-sm:');
  });

  it('深色包的 color-scheme 与阴影走暗色分支', () => {
    const pack = { ...fakePack(), scheme: 'dark' as const };
    const css = buildThemePackCss([pack]);
    expect(css).toContain('color-scheme: dark;');
    expect(css).toContain('--shadow-lg: 0 12px 24px -4px rgb(0 0 0 / .6)');
  });
});

describe('bootstrapThemePackCacheSync', () => {
  it('从缓存注册元信息并注入 CSS', () => {
    localStorage.setItem(DIR_KEY, 'D:/themes');
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        v: 1,
        dir: 'D:/themes',
        css: ':root[data-theme="pack:cached"] { --editor-bg: #fff; }',
        entries: [
          {
            id: 'pack:cached',
            displayName: '缓存主题',
            description: '',
            scheme: 'light',
            preview: ['#ffffff', '#3b82f6', '#3b82f6'],
            css: '',
          },
        ],
      }),
    );

    bootstrapThemePackCacheSync();

    const style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    expect(style?.textContent).toContain('pack:cached');
    expect(getThemeMeta('pack:cached')?.displayName).toBe('缓存主题');
  });

  it('停用时不注入任何样式', () => {
    localStorage.setItem(DISABLED_KEY, 'true');
    localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, dir: null, css: ':root{--x:1}', entries: [] }));

    bootstrapThemePackCacheSync();

    expect(document.getElementById(STYLE_ID)).toBeNull();
  });
});
