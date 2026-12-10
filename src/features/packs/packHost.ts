// 声明式扩展包宿主：扫描 → 校验 → 注册 → 应用 → 缓存
// 与主题包同构；主题仍由 themePackStore 负责，这里承载排版/高亮/画布/模板四类

import { invoke } from '@tauri-apps/api/core';
import * as ipc from '../../core/ipc/commands';
import { resolveContentWidth } from '../../core/theme/applyTheme';
import {
  validateHighlightPack,
  validateTypographyPack,
  validateCanvasPack,
  validateTemplatePack,
} from './packValidators';
import type {
  PackCategory,
  PackCategorySpec,
  PackIssue,
  PackListener,
  PackMeta,
  PackScanResult,
  LoadedPack,
} from './packTypes';

export type { PackCategory, PackScanResult, PackMeta } from './packTypes';

const CACHE_KEY = (category: PackCategory) => `nb.packs.${category}.cache`;
const DIR_KEY = (category: PackCategory) => `nb.packs.${category}.dir`;
const ACTIVE_KEY = (category: PackCategory) => `nb.packs.${category}.active`;
const DISABLED_KEY = (category: PackCategory) => `nb.packs.${category}.disabled`;

export interface PackCssCache {
  v: 1;
  dir: string | null;
  css: string;
  entries: Array<{
    id: string;
    name: string;
    description: string;
    category: PackCategory;
    css?: string;
  }>;
}

function cssLines(colors: Record<string, string>): string {
  return Object.entries(colors)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
}

function toMeta(pack: LoadedPack) {
  return { ...pack, data: pack.data };
}

export const PACK_SPECS: Record<PackCategory, PackCategorySpec> = {
  typography: {
    category: 'typography',
    label: '排版预设',
    description: '控制正文/代码/界面的字体、字号、行高与行宽',
    suffix: '.nbpack.json',
    validate: validateTypographyPack,
  },
  highlight: {
    category: 'highlight',
    label: '代码高亮方案',
    description: '代码块、编辑器、差异对比的配色方案',
    suffix: '.nbpack.json',
    validate: validateHighlightPack,
    buildCss: (pack) => {
      const colors = (pack.data.colors as Record<string, string>) ?? {};
      return colors && Object.keys(colors).length ? cssLines(colors) : null;
    },
    cssSelector: () => ':root[data-pack-highlight="active"]',
  },
  canvas: {
    category: 'canvas',
    label: '画布风格',
    description: '白板 / Drawio / 脑图的画布与面板配色',
    suffix: '.nbpack.json',
    validate: validateCanvasPack,
    buildCss: (pack) => {
      const colors = (pack.data.colors as Record<string, string>) ?? {};
      return colors && Object.keys(colors).length ? cssLines(colors) : null;
    },
    cssSelector: () => ':root[data-pack-canvas="active"]',
  },
  template: {
    category: 'template',
    label: '文档模板',
    description: '新建文档的骨架与常用片段',
    suffix: '.nbpack.json',
    validate: validateTemplatePack,
  },
};

const state = new Map<
  PackCategory,
  { dir: string | null; packs: LoadedPack[]; failures: Array<{ filePath: string; issues: PackIssue[] }>; signature: string }
>();

function blankState(): { dir: string | null; packs: LoadedPack[]; failures: Array<{ filePath: string; issues: PackIssue[] }>; signature: string } {
  return { dir: null, packs: [], failures: [], signature: '' };
}

const listeners = new Map<PackCategory, Set<PackListener>>();

function notify(category: PackCategory): void {
  const current = state.get(category)!;
  const result: PackScanResult = {
    category,
    dir: current.dir,
    packs: current.packs.map(toMeta),
    failures: current.failures,
    scannedAt: Date.now(),
  };
  for (const listener of listeners.get(category) ?? []) {
    try {
      listener({ ...result, scanning: state.get(category)!.signature !== '' ? false : false });
    } catch {
      // ignore
    }
  }
}

function applyPackCss(category: PackCategory, css: string): void {
  if (typeof document === 'undefined') return;
  const spec = PACK_SPECS[category];
  const id = `nb-pack-${category}`;
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!css) {
    if (spec.cssSelector) document.documentElement.removeAttribute(`data-pack-${category}`);
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    document.head.appendChild(style);
  }
  // 用带命名属性的选择器提高特异性，确保覆盖主题包在 :root[data-theme] 上的同名变量
  const selector = spec.cssSelector?.() ?? `:root[data-pack-${category}="active"]`;
  document.documentElement.setAttribute(`data-pack-${category}`, 'active');
  style.textContent = `${selector} {\n${css}\n}`;
}

function writeCache(category: PackCategory, dir: string | null, packs: PackMeta[]): void {
  const spec = PACK_SPECS[category];
  try {
    const entries = packs.map((pack) => {
      const css = spec.buildCss?.(pack as never) ?? null;
      return {
        id: pack.id,
        name: pack.name,
        description: pack.description,
        category,
        css: css ?? '',
      };
    });
    const css = packs
      .map((pack) => spec.buildCss?.(pack as never) ?? '')
      .filter(Boolean)
      .join('\n');
    localStorage.setItem(
      CACHE_KEY(category),
      JSON.stringify({ v: 1, dir, css, entries } as PackCssCache),
    );
  } catch {
    // 缓存失败不影响本次运行
  }
}

/** 首屏同步引导：从缓存注册并注入已启用包的 CSS，保证不闪屏 */
export function bootstrapPackCacheSync(): void {
  for (const category of Object.keys(PACK_SPECS) as PackCategory[]) {
    if (isPackDisabled(category)) {
      applyPackCss(category, '');
      continue;
    }
    try {
      const raw = localStorage.getItem(CACHE_KEY(category));
      if (!raw) continue;
      const cache = JSON.parse(raw) as PackCssCache;
      if (!cache || cache.v !== 1) continue;
        state.set(category, {
          dir: cache.dir,
          packs: cache.entries.map((entry) => ({
            id: entry.id,
            name: entry.name,
            description: entry.description,
            author: '',
            version: '1.0.0',
            filePath: '',
            category,
            data: {},
          })),
        failures: [],
        signature: '',
      });
      const active = getActivePackId(category);
      if (active) {
        applyPackCss(category, activeCss(category, active, cache.css));
      }
    } catch {
      // 缓存损坏时忽略，稍后由 refreshPacks 重建
    }
  }
}

function activeCss(category: PackCategory, id: string, fallbackCss: string): string {
  const packs = state.get(category)?.packs ?? [];
  const pack = packs.find((item) => item.id === id);
  const spec = PACK_SPECS[category];
  const css = spec.buildCss?.(pack as never) ?? '';
  return css || fallbackCss;
}

export function getPackDir(category: PackCategory): string | null {
  return localStorage.getItem(DIR_KEY(category));
}

/** 确保默认目录存在（Rust 会播种内置包）并返回路径 */
export async function ensurePackDir(category: PackCategory): Promise<string> {
  return invoke<string>('pack_dir', { category });
}

export function setPackDir(category: PackCategory, dir: string | null): void {
  try {
    if (dir) localStorage.setItem(DIR_KEY(category), dir);
    else localStorage.removeItem(DIR_KEY(category));
  } catch {
    // ignore
  }
}

export function isPackDisabled(category: PackCategory): boolean {
  return localStorage.getItem(DISABLED_KEY(category)) === 'true';
}

export function setPackDisabled(category: PackCategory, disabled: boolean): void {
  try {
    if (disabled) localStorage.setItem(DISABLED_KEY(category), 'true');
    else localStorage.removeItem(DISABLED_KEY(category));
  } catch {
    // ignore
  }
}

export function getActivePackId(category: PackCategory): string | null {
  return localStorage.getItem(ACTIVE_KEY(category));
}

export function setActivePackId(category: PackCategory, id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_KEY(category), id);
    else localStorage.removeItem(ACTIVE_KEY(category));
  } catch {
    // ignore
  }
}

export function getPacks(category: PackCategory): LoadedPack[] {
  return state.get(category)?.packs ?? [];
}

export function getTemplatePacks(): Array<LoadedPack & { template: string }> {
  return getPacks('template').map((pack) => ({ ...pack, template: String(pack.data?.template ?? '') }));
}

/** 应用当前激活的排版预设（内联变量，覆盖排版设置） */
export function applyTypographyPack(): void {
  if (typeof document === 'undefined') return;
  const active = getActivePackId('typography');
  if (!active) return;
  const pack = getPacks('typography').find((item) => item.id === active);
  const data = (pack as unknown as { data?: Record<string, unknown> })?.data;
  if (!data) return;

  const root = document.documentElement;
  const fontMap: Record<string, string> = {
    contentFontFamily: '--content-font-family',
    contentFontFamilyZh: '--content-font-family-zh',
    monoFontFamily: '--mono-font-family',
    monoFontFamilyZh: '--mono-font-family-zh',
    explorerFontFamily: '--explorer-font-family',
    explorerFontFamilyZh: '--explorer-font-family-zh',
    uiFontFamily: '--ui-font-family',
    uiFontFamilyZh: '--ui-font-family-zh',
  };
  const numberMap: Record<string, [string, boolean]> = {
    contentFontSize: ['--content-font-size', true],
    monoFontSize: ['--mono-font-size', true],
    contentLineHeight: ['--content-line-height', false],
    monoLineHeight: ['--mono-line-height', false],
    contentParagraphSpacing: ['--content-paragraph-spacing', true],
    monoPaddingY: ['--mono-padding-y', true],
    monoPaddingX: ['--mono-padding-x', true],
    explorerFontSize: ['--explorer-font-size', true],
    explorerLineHeight: ['--explorer-item-height', true],
    uiFontSize: ['--ui-font-size', true],
  };
  const widthMap: Record<string, string> = {
    contentWidth: '--content-max-width',
    monoContentWidth: '--mono-max-width',
  };

  for (const [key, varName] of Object.entries(fontMap)) {
    if (typeof data[key] === 'string' && data[key]) root.style.setProperty(varName, String(data[key]));
  }
  for (const [key, [varName, asPx]] of Object.entries(numberMap)) {
    if (typeof data[key] === 'number') {
      root.style.setProperty(varName, asPx ? `${data[key]}px` : String(data[key]));
    }
  }
  for (const [key, varName] of Object.entries(widthMap)) {
    const value = data[key];
    if (typeof value === 'string' && ['wide', 'standard', 'full'].includes(value)) {
      root.style.setProperty(varName, resolveContentWidth(value));
    }
  }
}

/** 重新扫描某类别：目录 → 文件 → 校验 → 注册 → 应用 → 缓存 */
export async function refreshPacks(category: PackCategory): Promise<PackScanResult> {
  const spec = PACK_SPECS[category];
  const current = state.get(category) ?? blankState();
  state.set(category, current);

  let dir = getPackDir(category);
  try {
    const defaultDir = await invoke<string>('pack_dir', { category });
    if (!dir) {
      dir = defaultDir;
      setPackDir(category, defaultDir);
    }
  } catch {
    // 命令不可用时保留已有目录
  }

  if (isPackDisabled(category) || !dir) {
    state.set(category, { ...blankState(), dir });
    applyPackCss(category, '');
    notify(category);
    return toResult(category);
  }

  const listing = await listPackFiles(dir, spec.suffix);
  // 目录指纹未变且已扫过：复用
  if (listing.signature === current.signature && current.packs.length > 0 && current.dir === dir) {
    notify(category);
    return toResult(category);
  }

  const packs: PackMeta[] = [];
  const failures: Array<{ filePath: string; issues: PackIssue[] }> = [];
  for (const file of listing.items) {
    if ('error' in file) {
      failures.push({ filePath: file.path, issues: [{ code: 'json', message: `读取失败：${file.error}` }] });
      continue;
    }
    const result = spec.validate(JSON.parse(file.text), file.path);
    if (!result.ok || !result.pack) {
      failures.push({ filePath: file.path, issues: result.issues });
      continue;
    }
    packs.push(result.pack);
  }

  const merged = { dir, packs: packs as LoadedPack[], failures, signature: listing.signature };
  state.set(category, merged);
  writeCache(category, dir, packs);

  // 应用激活包
  const active = getActivePackId(category);
  if (active && spec.buildCss) {
    const pack = packs.find((item) => item.id === active);
    const css = pack ? (spec.buildCss?.(pack as never) ?? '') : '';
    applyPackCss(category, css);
  } else if (!spec.buildCss) {
    // 非 CSS 类别无需注入
  } else {
    applyPackCss(category, '');
  }

  notify(category);
  return toResult(category);
}

function toResult(category: PackCategory): PackScanResult {
  const current = state.get(category) ?? blankState();
  return {
    category,
    dir: current.dir,
    packs: current.packs.map(toMeta),
    failures: current.failures,
    scannedAt: Date.now(),
  };
}

/** 导入某类别的包文件：先报冲突，确认后再覆盖 */
export async function importPackFiles(
  category: PackCategory,
  paths: string[],
  overwrite = false,
): Promise<{ copied: string[]; conflicts: string[] }> {
  return invoke<{ copied: string[]; conflicts: string[] }>('pack_import', {
    category,
    paths,
    overwrite,
  });
}

export async function pickPackFiles(): Promise<string[]> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const selected = await open({
    multiple: true,
    title: '导入扩展包',
    filters: [{ name: 'NoteBoard 扩展包', extensions: ['json'] }],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

/** 切换激活包：重应用 CSS / 排版 */
export function setActivePack(category: PackCategory, id: string | null): void {
  setActivePackId(category, id);
  const spec = PACK_SPECS[category];
  if (spec.buildCss) {
    const pack = getPacks(category).find((item) => item.id === id);
    applyPackCss(category, pack ? (spec.buildCss?.(pack as never) ?? '') : '');
  }
  if (category === 'typography') {
    applyTypographyPack();
  }
  notify(category);
}

export function subscribePacks(category: PackCategory, listener: PackListener): () => void {
  if (!listeners.has(category)) listeners.set(category, new Set());
  listeners.get(category)!.add(listener);
  listener({ ...toResult(category), scanning: false });
  return () => listeners.get(category)?.delete(listener);
}

export function getPackScan(category: PackCategory): PackScanResult {
  return toResult(category);
}

// 文件访问：复用主题包同款通道（read_dir / read_document）

export interface PackListing {
  signature: string;
  items: Array<{ path: string; name: string; text: string } | { path: string; name: string; error: string }>;
}

async function listPackFiles(dir: string, suffix: string): Promise<PackListing> {
  const nodes = await ipc.readDir(dir, false);
  const targets = nodes.filter((node) => !node.isDir && node.name.toLowerCase().endsWith(suffix));
  const signature = targets
    .map((node) => `${node.name}:${node.size ?? 0}:${node.mtime ?? 0}`)
    .sort()
    .join('|');

  const items: PackListing['items'] = [];
  for (const node of targets) {
    try {
      const doc = await ipc.readDocument(node.path);
      const text =
        typeof doc.content === 'string'
          ? doc.content
          : new TextDecoder().decode(await ipc.readPreviewFile(node.path));
      items.push({ path: node.path, name: node.name, text });
    } catch (error) {
      items.push({
        path: node.path,
        name: node.name,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { signature, items };
}
