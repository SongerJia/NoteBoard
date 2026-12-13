// 搜索结果过滤：类型 / 最近修改 / 目录（子树）
//
// 说明：过滤在客户端对已返回结果进行（服务端按上限截断），用于快速收敛当前结果；
// 不改变索引与查询打分。

import type {
  LocalSearchContentResult,
  LocalSearchNameResult,
  LocalSearchNameHit,
  LocalSearchContentHit,
} from '../../core/ipc/types';

export type SearchKindFilter = 'all' | 'markdown' | 'code' | 'image' | 'other';
export type SearchDaysFilter = 0 | 7 | 30 | 365;

export interface SearchFilters {
  kind: SearchKindFilter;
  days: SearchDaysFilter;
  /** 目录子树过滤；null 表示不过滤 */
  dir: string | null;
}

export const EMPTY_FILTERS: SearchFilters = { kind: 'all', days: 0, dir: null };

const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdx']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico', 'tif', 'tiff']);
const CODE_EXTS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'rs', 'go', 'java', 'c', 'h', 'cpp', 'hpp', 'cs',
  'php', 'rb', 'swift', 'kt', 'kts', 'sh', 'bash', 'zsh', 'ps1', 'sql', 'json', 'yaml', 'yml',
  'toml', 'xml', 'html', 'css', 'scss', 'less', 'ini', 'conf', 'log', 'txt',
]);

function extOf(path: string): string {
  const name = path.replace(/\\/g, '/').split('/').pop() ?? '';
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index + 1).toLowerCase() : '';
}

export function kindOfPath(path: string, isDir = false): SearchKindFilter {
  if (isDir) return 'other';
  const ext = extOf(path);
  if (MARKDOWN_EXTS.has(ext)) return 'markdown';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (CODE_EXTS.has(ext)) return 'code';
  return 'other';
}

function normalizeDir(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function inDir(path: string, dir: string | null): boolean {
  if (!dir) return true;
  const target = normalizeDir(dir);
  const normalized = normalizeDir(path);
  return normalized === target || normalized.startsWith(`${target}/`);
}

export function hitMatchesFilters(
  hit: { path: string; mtime: number; isDir?: boolean },
  filters: SearchFilters,
  now = Date.now(),
): boolean {
  if (filters.kind !== 'all' && kindOfPath(hit.path, hit.isDir) !== filters.kind) return false;
  if (filters.days > 0 && now - hit.mtime > filters.days * 86_400_000) return false;
  if (!inDir(hit.path, filters.dir)) return false;
  return true;
}

export function filterNameResult(result: LocalSearchNameResult | null, filters: SearchFilters): LocalSearchNameResult | null {
  if (!result) return result;
  if (filters.kind === 'all' && filters.days === 0 && !filters.dir) return result;
  const hits = result.hits.filter((hit: LocalSearchNameHit) => hitMatchesFilters(hit, filters));
  return { hits, total: hits.length };
}

export function filterContentResult(
  result: LocalSearchContentResult | null,
  filters: SearchFilters,
): LocalSearchContentResult | null {
  if (!result) return result;
  if (filters.kind === 'all' && filters.days === 0 && !filters.dir) return result;
  const hits = result.hits.filter((hit: LocalSearchContentHit) => hitMatchesFilters(hit, filters));
  return { hits, truncated: result.truncated };
}

/** 目录下拉候选：取结果里出现频次最高的目录（最多 20 个） */
export function directoryOptions(
  names: LocalSearchNameResult | null,
  contents: LocalSearchContentResult | null,
): string[] {
  const counter = new Map<string, number>();
  const add = (dir: string) => {
    if (!dir) return;
    counter.set(dir, (counter.get(dir) ?? 0) + 1);
  };
  for (const hit of names?.hits ?? []) add(hit.dir);
  for (const hit of contents?.hits ?? []) add(hit.dir);
  return [...counter.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([dir]) => dir);
}