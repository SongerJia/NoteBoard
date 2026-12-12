// 标题栏快捷菜单的主题选项：系统 + 内置 + 已加载主题包（按气质分组）
// 独立成文件，ThemeMenu 只保留渲染，上游改菜单时冲突更小

import { getMenuThemes } from '../../core/theme/themes';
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

export function buildThemeOptions(): ThemeMenuOption[] {
  const system: ThemeMenuOption = {
    id: 'system',
    label: '跟随系统',
    desc: '自动跟随系统明暗设置',
    previewBg: 'linear-gradient(135deg, #ffffff 50%, #111113 50%)',
    previewAccent: '#8b5cf6',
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
  return [system, ...themes];
}