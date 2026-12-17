// 标签配色：颜色由「槽位」决定（在 store 中按分配顺序持久化，保证唯一且稳定）。
//  - 新标签按递增槽分配颜色；改名时颜色随名字迁移（不变色）；删除后再重建会拿到新槽（可能换色）。
//  - 提供纯兜底（按名字散列）用于极少数未分配场景。
import type { CSSProperties } from 'react';

export interface TagPalette { hue: number; sat: number; light: number }

/** 由槽位生成唯一颜色：黄金角错开色相 + 槽位驱动的饱和/亮度，数值上两两不同。 */
export function paletteFromSlot(slot: number): TagPalette {
  const hue = (slot * 137.508) % 360;
  const sat = 58 + ((slot * 7) % 29);        // 58–86
  const light = 40 + ((slot * 5) % 21);      // 40–60
  return { hue, sat, light };
}

/** 兜底：按名字散列（仅当某处尚未拿到 store 颜色时使用）。 */
export function paletteFromName(name: string): TagPalette {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return paletteFromSlot(h % 4096);
}

/** 实心圆点/色块用色。 */
export function dotFromColor(c: TagPalette): string {
  return `hsl(${c.hue} ${c.sat}% ${c.light}%)`;
}

/** chip 的内联样式（底色/描边取色，文字与主题文字混合保证对比度）。 */
export function styleFromColor(c: TagPalette): CSSProperties {
  const base = `hsl(${c.hue} ${c.sat}% ${c.light}%)`;
  return {
    backgroundColor: `color-mix(in srgb, ${base} 24%, var(--editor-surface))`,
    borderColor: `color-mix(in srgb, ${base} 52%, transparent)`,
    color: `color-mix(in srgb, hsl(${c.hue} ${Math.min(c.sat, 70)}% ${Math.max(c.light - 12, 26)}%) 78%, var(--editor-text))`,
  };
}