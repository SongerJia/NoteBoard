// 主题分组：把「基础 3 套 + 主题包」按气质归类，供标题栏菜单与设置页分组展示
//
// 分组只影响展示顺序，不影响主题 id 与用户已选（选择值不变）。

import type { ThemeMeta } from '../../core/theme/themes';

export type ThemeGroupId =
  | 'basic'
  | 'light-paper'
  | 'light-screen'
  | 'dark-quiet'
  | 'dark-warm'
  | 'special'
  | 'custom';

export const THEME_GROUP_ORDER: ThemeGroupId[] = [
  'basic',
  'light-paper',
  'light-screen',
  'dark-quiet',
  'dark-warm',
  'special',
  'custom',
];

export const THEME_GROUP_LABEL: Record<ThemeGroupId, string> = {
  basic: '基础',
  'light-paper': '浅色 · 纸感',
  'light-screen': '浅色 · 屏幕',
  'dark-quiet': '深色 · 静谧',
  'dark-warm': '深色 · 暖夜',
  special: '特殊用途',
  custom: '自定义',
};

/** 内置主题包 id → 分组；未收录的（用户导入）归入「自定义」 */
const PACK_GROUP: Record<string, ThemeGroupId> = {
  celadon: 'light-paper',
  xuan: 'light-paper',
  terra: 'light-paper',
  morandi: 'light-paper',
  'bamboo-shadow': 'light-paper',
  editorial: 'light-screen',
  'zhu-qing': 'light-screen',
  'moon-white': 'light-screen',
  azure: 'light-screen',
  graphite: 'dark-quiet',
  indigo: 'dark-quiet',
  'mo-yu': 'dark-quiet',
  'dai-blue': 'dark-quiet',
  'pine-smoke': 'dark-quiet',
  'ink-wash': 'dark-quiet',
  'warm-night': 'dark-warm',
  'high-contrast': 'special',
  terminal: 'special',
};

export function themeGroupOf(meta: ThemeMeta): ThemeGroupId {
  if (meta.source !== 'pack') return 'basic';
  const id = String(meta.id).replace(/^pack:/, '');
  return PACK_GROUP[id] ?? 'custom';
}

export interface ThemeGroupBucket {
  id: ThemeGroupId;
  label: string;
  items: ThemeMeta[];
}

/** 按分组聚合（保持组内原有顺序，空组不返回） */
export function groupThemes(list: ThemeMeta[]): ThemeGroupBucket[] {
  const map = new Map<ThemeGroupId, ThemeMeta[]>();
  for (const meta of list) {
    const group = themeGroupOf(meta);
    const bucket = map.get(group) ?? [];
    bucket.push(meta);
    map.set(group, bucket);
  }
  return THEME_GROUP_ORDER.map((id) => ({ id, label: THEME_GROUP_LABEL[id], items: map.get(id) ?? [] })).filter(
    (bucket) => bucket.items.length > 0,
  );
}