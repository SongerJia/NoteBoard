// NoteBoard 主题注册表
// 三套内置主题元信息（中文名、明暗分组、预览三色）
// 运行时主题包（theme-packs）通过 registerExternalThemes 注册到同一张表
// 详见 docs/06-主题与设计规范.md §3/4/5 与 docs/主题插件通道设计.md

import type { ThemeId, ThemeSelection } from '../ipc/types';

export interface ThemeMeta {
  /** 内置主题 id，或主题包的 `pack:<id>` */
  id: ThemeSelection;
  /** 中文显示名 */
  displayName: string;
  /** 一句话说明（标题栏菜单与设置页使用） */
  description?: string;
  /** 明暗分组（Excalidraw 用） */
  scheme: 'light' | 'dark';
  /** 预览三色：[背景, 身份色, 指示色] */
  preview: [string, string, string];
  /** 代码块预览色：[背景, 文字]；主题包可提供，缺省回退内置 */
  previewCode?: [string, string];
  /** Excalidraw 的 theme prop */
  excalidrawTheme: 'light' | 'dark';
  /** 来源：内置或运行时主题包 */
  source?: 'builtin' | 'pack';
  /** 主题包来源文件（内置为空） */
  filePath?: string;
  /** 主题包声明的版式变量（圆角/字体/阴影） */
  style?: Record<string, string>;
  /** 主题包是否在标题栏菜单中展示 */
  showInMenu?: boolean;
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  'chen-guang': {
    id: 'chen-guang',
    displayName: '晨光',
    description: '清新明亮 · 晨曦蓝调',
    scheme: 'light',
    preview: ['#ffffff', '#3b82f6', '#2563eb'],
    previewCode: ['#f8fafc', '#1d4ed8'],
    excalidrawTheme: 'light',
    source: 'builtin',
    showInMenu: true,
  },
  'hu-po': {
    id: 'hu-po',
    displayName: '琥珀',
    description: '温暖纸质 · 琥珀赤陶',
    scheme: 'light',
    preview: ['#FAF9F5', '#D97757', '#C4623E'],
    previewCode: ['#EFEEE9', '#C2410C'],
    excalidrawTheme: 'light',
    source: 'builtin',
    showInMenu: true,
  },
  'mo-ye': {
    id: 'mo-ye',
    displayName: '墨夜',
    description: '墨色沉静 · 纯黑护眼',
    scheme: 'dark',
    preview: ['#111113', '#60a5fa', '#60a5fa'],
    previewCode: ['#19191c', '#a5c8fc'],
    excalidrawTheme: 'dark',
    source: 'builtin',
    showInMenu: true,
  },
};

// ── 运行时主题包覆盖层 ──
// 只存元信息；样式来自 theme-packs 生成的 <style id="nb-theme-packs">。
const externalThemes = new Map<ThemeSelection, ThemeMeta>();

/** 用最新扫描结果整体替换主题包元信息（保留内置三套不变） */
export function registerExternalThemes(list: ThemeMeta[]): void {
  externalThemes.clear();
  for (const meta of list) {
    if (meta.id in THEMES) continue;
    externalThemes.set(meta.id, meta);
  }
}

/** 清空主题包元信息（功能总开关关闭或扫描失败时使用） */
export function clearExternalThemes(): void {
  externalThemes.clear();
}

/** 获取主题元信息：内置优先，其次运行时主题包；未知返回 undefined */
export function getThemeMeta(id: ThemeSelection | string): ThemeMeta | undefined {
  if (id in THEMES) return THEMES[id as ThemeId];
  return externalThemes.get(id as ThemeSelection);
}

/** 获取全部主题列表（内置在前，主题包在后） */
export function getAllThemes(): ThemeMeta[] {
  return [...Object.values(THEMES), ...externalThemes.values()];
}

/** 只取允许出现在标题栏快捷菜单里的主题 */
export function getMenuThemes(): ThemeMeta[] {
  return getAllThemes().filter((meta) => meta.showInMenu !== false);
}

/** 判断某个 id 是否为已知主题（内置或已注册的主题包） */
export function isKnownTheme(id: string | undefined | null): boolean {
  if (!id) return false;
  return id in THEMES || externalThemes.has(id as ThemeSelection);
}

/** 主题明暗：未知 id 按浅色处理，避免导出/画布走错分支 */
export function getThemeScheme(id: string | undefined | null): 'light' | 'dark' {
  if (!id) return 'light';
  return getThemeMeta(id)?.scheme ?? 'light';
}

/** 当前实际生效主题的明暗（供 canvas / 导出使用） */
export function getResolvedScheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  return getThemeScheme(document.documentElement.dataset.theme);
}
