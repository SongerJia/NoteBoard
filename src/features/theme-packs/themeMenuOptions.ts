// 标题栏快捷菜单的主题选项：系统/定时 + 内置主题 + 调色板预设 + 已加载主题包（按气质分组）
// 独立成文件，ThemeMenu 只保留渲染，上游改菜单时冲突更小

import { getMenuThemes, getThemeMeta } from '../../core/theme/themes';
import { PRESETS } from '../../core/theme/palette';
import type { ThemeMode } from '../../core/ipc/types';
import { themeGroupOf, type ThemeGroupId } from './themeGroups';

export interface ThemeMenuOption {
  id: ThemeMode;
  label: string;
  desc: string;
  previewBg: string;
  previewAccent: string;
  group: ThemeGroupId;
}

/** 调色板预设的分组：浅色调色板进「浅色 · 纸感」，深色进「深色 · 暖夜」，纯黑进「特殊用途」 */
function paletteGroup(id: string): ThemeGroupId {
  if (id === 'paper' || id === 'bamboo') return 'light-paper';
  if (id === 'black') return 'special';
  return 'dark-warm';
}

export function buildThemeOptions(): ThemeMenuOption[] {
  const system: ThemeMenuOption = {
    id: 'system',
    label: '跟随系统',
    desc: '自动跟随系统明暗设置',
    previewBg: 'linear-gradient(135deg, #ffffff 50%, #111113 50%)',
    previewAccent: '#8b5cf6',
    group: 'basic',
  };
  const schedule: ThemeMenuOption = {
    id: 'schedule',
    label: '定时切换',
    desc: '按设定的明暗时间自动切换',
    previewBg: 'linear-gradient(135deg, #f2e8d5 50%, #17212e 50%)',
    previewAccent: '#c98643',
    group: 'basic',
  };
  const themes: ThemeMenuOption[] = getMenuThemes().map((meta) => ({
    id: meta.id,
    label: meta.displayName,
    desc: meta.description ?? (meta.scheme === 'dark' ? '深色主题' : '浅色主题'),
    previewBg: meta.preview[0],
    previewAccent: meta.preview[1],
    group: themeGroupOf(meta),
  }));
  // 上游新增的调色板预设（paper/bamboo/dusk/ocean/black）；晨光/琥珀/墨夜已是内置主题，不重复列出
  const palettePresets: ThemeMenuOption[] = PRESETS.filter((p) => !getThemeMeta(p.id)).map((p) => ({
    id: p.id,
    label: p.name,
    desc: '调色板预设',
    previewBg: p.bg,
    previewAccent: p.accent,
    group: paletteGroup(p.id),
  }));
  return [system, schedule, ...themes, ...palettePresets];
}