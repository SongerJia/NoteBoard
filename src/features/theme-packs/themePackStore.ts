// 主题包运行时注册表：扫描 → 校验 → 注册元信息 → 注入 CSS → 缓存首屏
// CSS 与内置主题同构（:root[data-theme="pack:x"]），因此业务组件零改动即可识别

import type { ThemeSelection } from '../../core/ipc/types';
import {
  clearExternalThemes,
  getThemeMeta,
  isKnownTheme,
  registerExternalThemes,
  type ThemeMeta,
} from '../../core/theme/themes';
import { defaultThemePackDir, listThemePackFiles, trashThemePackFile } from './themePackService';
import { parseAndValidateThemePack } from './themePackValidate';
import type { ThemePackIssue, ThemePackScanResult, ValidatedThemePack } from './themePackTypes';

const DIR_KEY = 'nb.themePacks.dir';
const CACHE_KEY = 'nb.themePacks.cache';
const DISABLED_KEY = 'nb.themePacks.disabled';
const HIDDEN_MENU_KEY = 'nb.themePacks.menuHidden';
const STYLE_ID = 'nb-theme-packs';

interface PackCacheEntry {
  id: ThemeSelection;
  displayName: string;
  description: string;
  scheme: 'light' | 'dark';
  preview: [string, string, string];
  showInMenu?: boolean;
  /** 版式变量（圆角/字体/阴影），首屏应用字体时用 */
  style?: Record<string, string>;
  css: string;
}

interface PackCache {
  v: 1;
  dir: string | null;
  css: string;
  entries: PackCacheEntry[];
}

interface ThemePackListener {
  (state: ThemePackScanResult & { disabled: boolean; scanning: boolean }): void;
}

let scanning = false;
let lastScan: ThemePackScanResult = { dir: null, packs: [], failures: [], scannedAt: 0 };
/** 上次扫描的目录指纹（文件名+大小+mtime），用于跳过无变化的重扫 */
let lastSignature = '';
const listeners = new Set<ThemePackListener>();

// ── 本地存储 ──

export function getThemePackDir(): string | null {
  try {
    return localStorage.getItem(DIR_KEY);
  } catch {
    return null;
  }
}

export function setThemePackDir(dir: string | null): void {
  try {
    if (dir) localStorage.setItem(DIR_KEY, dir);
    else localStorage.removeItem(DIR_KEY);
  } catch {
    // ignore
  }
}

/** 标题栏菜单里被隐藏的主题包 id（只影响菜单，不影响选择与设置页） */
export function getHiddenMenuIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_MENU_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function isHiddenInMenu(id: string): boolean {
  return getHiddenMenuIds().includes(id);
}

export function setHiddenInMenu(id: string, hidden: boolean): void {
  try {
    const current = new Set(getHiddenMenuIds());
    if (hidden) current.add(id);
    else current.delete(id);
    localStorage.setItem(HIDDEN_MENU_KEY, JSON.stringify([...current]));
  } catch {
    // ignore
  }
}

export function isThemePacksDisabled(): boolean {
  try {
    return localStorage.getItem(DISABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setThemePacksDisabled(disabled: boolean): void {
  try {
    if (disabled) localStorage.setItem(DISABLED_KEY, 'true');
    else localStorage.removeItem(DISABLED_KEY);
  } catch {
    // ignore
  }
}

// ── CSS 生成与注入 ──

const LIGHT_SHADOWS = [
  '--shadow-sm: 0 1px 2px 0 rgb(0 0 0 / .05);',
  '--shadow-md: 0 4px 6px -1px rgb(0 0 0 / .1), 0 2px 4px -2px rgb(0 0 0 / .1);',
  '--shadow-lg: 0 10px 15px -3px rgb(0 0 0 / .1), 0 4px 6px -4px rgb(0 0 0 / .1);',
].join('\n  ');

const DARK_SHADOWS = [
  '--shadow-sm: 0 1px 2px 0 rgb(0 0 0 / .45);',
  '--shadow-md: 0 4px 8px -1px rgb(0 0 0 / .55), 0 2px 4px -2px rgb(0 0 0 / .4);',
  '--shadow-lg: 0 12px 24px -4px rgb(0 0 0 / .6), 0 4px 8px -4px rgb(0 0 0 / .45);',
].join('\n  ');

export function buildThemePackCss(packs: ValidatedThemePack[]): string {
  return packs
    .map((pack) => {
      const tokens = Object.entries(pack.tokens)
        .map(([name, value]) => `  ${name}: ${value};`)
        .join('\n');
      const shadows = pack.scheme === 'dark' ? DARK_SHADOWS : LIGHT_SHADOWS;
      // 主题包自带版式变量时，覆盖默认阴影（其余 style 项直接追加）
      const hasShadowOverride = Object.keys(pack.style ?? {}).some((key) => key.startsWith('--shadow'));
      const styleLines = Object.entries(pack.style ?? {})
        .map(([name, value]) => `  ${name}: ${value};`)
        .join('\n');
      const shadowBlock = hasShadowOverride ? '' : `  ${shadows}\n`;
      const styleBlock = styleLines ? `${styleLines}\n` : '';
      return `:root[data-theme="${pack.selectionId}"] {\n  color-scheme: ${pack.scheme};\n${tokens}\n${shadowBlock}${styleBlock}}`;
    })
    .join('\n\n');
}

function applyThemePackCss(css: string): void {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = css;
}

// ── 元信息转换与缓存 ──

function toMeta(pack: ValidatedThemePack): ThemeMeta {
  const codeBg = pack.tokens['--code-block-bg'];
  const codeText = pack.tokens['--code-block-text'];
  return {
    id: pack.selectionId,
    displayName: pack.name,
    description: pack.description,
    scheme: pack.scheme,
    preview: [pack.preview.bg, pack.preview.accent, pack.preview.accent],
    excalidrawTheme: pack.scheme,
    source: 'pack',
    filePath: pack.filePath,
    style: pack.style,
    showInMenu: !isHiddenInMenu(pack.selectionId),
    previewCode: codeBg && codeText ? [codeBg, codeText] : undefined,
  };
}

function writeCache(dir: string | null, packs: ValidatedThemePack[]): void {
  try {
    const css = buildThemePackCss(packs);
    const entries: PackCacheEntry[] = packs.map((pack) => ({
      id: pack.selectionId,
      displayName: pack.name,
      description: pack.description,
      scheme: pack.scheme,
      preview: [pack.preview.bg, pack.preview.accent, pack.preview.accent],
      showInMenu: !isHiddenInMenu(pack.selectionId),
      style: pack.style,
      css: '',
    }));
    const cache: PackCache = { v: 1, dir, css, entries };
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // 缓存失败不影响本次运行，只是下次首屏可能闪一下
  }
}

/**
 * 首屏同步引导：在 React 渲染与 applyCachedTheme 之前调用。
 * 只读 localStorage 缓存，不做文件扫描，保证同步且不阻塞首屏。
 */
export function bootstrapThemePackCacheSync(): void {
  if (isThemePacksDisabled()) return;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const cache = JSON.parse(raw) as PackCache;
    if (!cache || cache.v !== 1) return;
    const metas: ThemeMeta[] = cache.entries.map((entry) => ({
      id: entry.id,
      displayName: entry.displayName,
      description: entry.description,
      scheme: entry.scheme,
      preview: entry.preview,
      excalidrawTheme: entry.scheme,
      source: 'pack',
      style: entry.style,
      showInMenu: entry.showInMenu !== false && !isHiddenInMenu(entry.id),
    }));
    registerExternalThemes(metas);
    applyThemePackCss(cache.css);
  } catch {
    // 缓存损坏时忽略，稍后由 refreshThemePacks 重建
  }
}

// ── 扫描 ──

function notify(): void {
  const snapshot = { ...lastScan, disabled: isThemePacksDisabled(), scanning };
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // ignore
    }
  }
}

function normalizeSelection(): void {
  if (typeof document === 'undefined') return;
  const current = document.documentElement.dataset.theme;
  if (!current || !current.startsWith('pack:')) return;
  if (isKnownTheme(current)) return;
  // 选中的包已被移除：回退跟随系统，写回设置并给出一次提示
  void import('../../stores/settingsStore')
    .then(({ useSettingsStore }) => useSettingsStore.getState().setThemeMode('system'))
    .catch(() => {
      document.documentElement.dataset.theme = 'chen-guang';
    });
  void import('../../stores/toastStore')
    .then(({ showToast }) => showToast('选中的主题包已不可用，已切回跟随系统', 'warning'))
    .catch(() => {
      // 提示失败不影响回退
    });
}

/** 重新扫描主题包目录：校验 → 注册 → 注入 → 缓存 */
export async function refreshThemePacks(): Promise<ThemePackScanResult> {
  let dir = getThemePackDir();

  // 每次都触达一次固定目录：Rust 会在首次运行时把内置主题包落盘
  try {
    const defaultDir = await defaultThemePackDir();
    if (!dir) {
      dir = defaultDir;
      setThemePackDir(defaultDir);
    }
  } catch {
    // 命令不可用时保留已有目录设置
  }

  if (isThemePacksDisabled() || !dir) {
    clearExternalThemes();
    applyThemePackCss('');
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {
      // ignore
    }
    lastScan = { dir, packs: [], failures: [], scannedAt: Date.now() };
    notify();
    return lastScan;
  }

  scanning = true;
  notify();

  const packs: ValidatedThemePack[] = [];
  const failures: Array<{ filePath: string; issues: ThemePackIssue[] }> = [];
  const seen = new Map<string, string>();

  try {
    const listing = await listThemePackFiles(dir);

    // 目录内容没变（文件名/大小/mtime 全一致）且本会话已扫过，直接复用结果
    if (listing.signature === lastSignature && lastScan.dir === dir && lastScan.packs.length > 0) {
      scanning = false;
      notify();
      return lastScan;
    }
    lastSignature = listing.signature;

    for (const file of listing.items) {
      if ('error' in file) {
        failures.push({
          filePath: file.path,
          issues: [{ code: 'json', message: `读取失败：${file.error}` }],
        });
        continue;
      }
      const result = parseAndValidateThemePack(file.text, file.path);
      if (!result.ok || !result.pack) {
        failures.push({ filePath: file.path, issues: result.issues });
        continue;
      }
      const previous = seen.get(result.pack.id);
      if (previous) {
        failures.push({
          filePath: file.path,
          issues: [{ code: 'duplicate', message: `id「${result.pack.id}」与 ${previous} 重复，已忽略` }],
        });
        continue;
      }
      seen.set(result.pack.id, file.path);
      packs.push(result.pack);
    }
  } catch (error) {
    failures.push({
      filePath: dir,
      issues: [{ code: 'json', message: `读取目录失败：${error instanceof Error ? error.message : String(error)}` }],
    });
  }

  registerExternalThemes(packs.map(toMeta));
  applyThemePackCss(buildThemePackCss(packs));
  writeCache(dir, packs);
  normalizeSelection();

  lastScan = { dir, packs, failures, scannedAt: Date.now() };
  scanning = false;
  notify();
  return lastScan;
}

/** 只刷新菜单可见性：不重读磁盘、不重建 CSS，仅重注册元信息并更新缓存 */
export function refreshMenuVisibility(): void {
  if (!lastScan.packs.length) return;
  registerExternalThemes(lastScan.packs.map(toMeta));
  writeCache(lastScan.dir, lastScan.packs);
  notify();
}

// ── 删除（移入回收站） ──

/** 把主题包移入回收站并立即重扫；若正被选中，normalizeSelection 会回退并提示 */
export async function removeThemePack(filePath: string): Promise<void> {
  await trashThemePackFile(filePath);
  await refreshThemePacks();
}

// ── 订阅与查询 ──

export function subscribeThemePacks(listener: ThemePackListener): () => void {
  listeners.add(listener);
  listener({ ...lastScan, disabled: isThemePacksDisabled(), scanning });
  return () => listeners.delete(listener);
}

export function getThemePackScan(): ThemePackScanResult & { disabled: boolean; scanning: boolean } {
  return { ...lastScan, disabled: isThemePacksDisabled(), scanning };
}

/** 已加载的主题包元信息（用于设置页列表） */
export function getLoadedThemePackMetas(): ThemeMeta[] {
  return lastScan.packs.map(toMeta);
}

/** 当前生效主题的显示名，供设置页兜底展示 */
export function getThemeDisplayName(id: ThemeSelection | string): string {
  return getThemeMeta(id)?.displayName ?? String(id);
}
