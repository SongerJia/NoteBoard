// 主题分组（展示用，不影响主题 id 与用户选择）

import { describe, expect, it } from 'vitest';
import { groupThemes, themeGroupOf } from '../../src/features/theme-packs/themeGroups';
import type { ThemeMeta } from '../../src/core/theme/themes';

const meta = (id: string, source?: 'builtin' | 'pack'): ThemeMeta => ({
  id: id as ThemeMeta['id'],
  displayName: id,
  scheme: 'light',
  preview: ['#fff', '#000', '#111'],
  excalidrawTheme: 'light',
  source,
});

describe('themeGroupOf', () => {
  it('内置主题归入「基础」', () => {
    expect(themeGroupOf(meta('chen-guang', 'builtin'))).toBe('basic');
  });

  it('内置主题包按气质归类', () => {
    expect(themeGroupOf(meta('pack:celadon', 'pack'))).toBe('light-paper');
    expect(themeGroupOf(meta('pack:azure', 'pack'))).toBe('light-screen');
    expect(themeGroupOf(meta('pack:warm-night', 'pack'))).toBe('dark-warm');
    expect(themeGroupOf(meta('pack:terminal', 'pack'))).toBe('special');
    expect(themeGroupOf(meta('pack:high-contrast', 'pack'))).toBe('special');
  });

  it('用户导入的未知包归入「自定义」', () => {
    expect(themeGroupOf(meta('pack:my-own', 'pack'))).toBe('custom');
  });
});

describe('groupThemes', () => {
  it('按固定顺序分组并过滤空组', () => {
    const buckets = groupThemes([
      meta('chen-guang', 'builtin'),
      meta('pack:celadon', 'pack'),
      meta('pack:azure', 'pack'),
      meta('pack:warm-night', 'pack'),
    ]);
    expect(buckets.map((b) => b.id)).toEqual(['basic', 'light-paper', 'light-screen', 'dark-warm']);
    expect(buckets[0].items).toHaveLength(1);
    expect(buckets[1].label).toBe('浅色 · 纸感');
  });
});