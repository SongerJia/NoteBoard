// 搜索过滤与已存查询

import { beforeEach, describe, expect, it } from 'vitest';
import {
  directoryOptions,
  filterContentResult,
  filterNameResult,
  hitMatchesFilters,
  kindOfPath,
} from '../../src/features/localSearch/searchFilters';
import { loadSavedSearches, removeSavedSearch, saveSearch } from '../../src/features/localSearch/savedSearchQueries';
import type { LocalSearchContentResult, LocalSearchNameResult } from '../../src/core/ipc/types';

const now = new Date(2026, 11, 12).getTime();

const nameHit = (over: Partial<{ path: string; dir: string; mtime: number; isDir: boolean }>) => ({
  path: 'C:/w/a.md',
  name: 'a.md',
  nameParts: [],
  dir: 'C:/w',
  isDir: false,
  size: 1,
  mtime: now,
  ...over,
});

const contentHit = (over: Partial<{ path: string; dir: string; mtime: number }>) => ({
  path: 'C:/w/a.md',
  name: 'a.md',
  dir: 'C:/w',
  size: 1,
  mtime: now,
  snippets: [],
  matches: 1,
  ...over,
});

beforeEach(() => localStorage.clear());

describe('kindOfPath', () => {
  it('按扩展名分类', () => {
    expect(kindOfPath('a.md')).toBe('markdown');
    expect(kindOfPath('a.mdx')).toBe('markdown');
    expect(kindOfPath('a.ts')).toBe('code');
    expect(kindOfPath('a.txt')).toBe('code');
    expect(kindOfPath('a.png')).toBe('image');
    expect(kindOfPath('a.excalidraw')).toBe('other');
    expect(kindOfPath('C:/w/dir', true)).toBe('other');
  });
});

describe('hitMatchesFilters', () => {
  it('类型过滤', () => {
    const filters = { kind: 'markdown' as const, days: 0 as const, dir: null };
    expect(hitMatchesFilters(nameHit({}), filters)).toBe(true);
    expect(hitMatchesFilters(nameHit({ path: 'C:/w/a.png' }), filters)).toBe(false);
  });

  it('时间过滤', () => {
    const filters = { kind: 'all' as const, days: 7 as const, dir: null };
    expect(hitMatchesFilters(nameHit({ mtime: now - 3 * 86_400_000 }), filters, now)).toBe(true);
    expect(hitMatchesFilters(nameHit({ mtime: now - 30 * 86_400_000 }), filters, now)).toBe(false);
  });

  it('目录子树过滤（兼容反斜杠与大小写）', () => {
    const filters = { kind: 'all' as const, days: 0 as const, dir: 'C:/w/notes' };
    expect(hitMatchesFilters(nameHit({ path: 'C:/w/notes/x.md' }), filters)).toBe(true);
    expect(hitMatchesFilters(nameHit({ path: 'C:\\W\\NOTES\\x.md' }), filters)).toBe(true);
    expect(hitMatchesFilters(nameHit({ path: 'C:/w/notes2/x.md' }), filters)).toBe(false);
  });
});

describe('结果过滤', () => {
  it('名称结果过滤后重算 total', () => {
    const result: LocalSearchNameResult = {
      hits: [nameHit({}), nameHit({ path: 'C:/w/b.png' }), nameHit({ path: 'C:/w/c.md' })],
      total: 3,
    };
    const filtered = filterNameResult(result, { kind: 'markdown', days: 0, dir: null })!;
    expect(filtered.hits).toHaveLength(2);
    expect(filtered.total).toBe(2);
  });

  it('内容结果过滤保留 truncated 标记', () => {
    console.log('DEBUG kind', kindOfPath('C:/w/b.png'), hitMatchesFilters({ path: 'C:/w/b.png', mtime: now }, { kind: 'markdown', days: 0, dir: null }));
    const result: LocalSearchContentResult = { hits: [contentHit({}), contentHit({ path: 'C:/w/b.png' })], truncated: true };
    const filtered = filterContentResult(result, { kind: 'markdown', days: 0, dir: null })!;
    expect(filtered.hits).toHaveLength(1);
    expect(filtered.truncated).toBe(true);
  });

  it('目录候选按出现频次排序', () => {
    const names: LocalSearchNameResult = {
      hits: [nameHit({ dir: 'C:/a' }), nameHit({ dir: 'C:/b' }), nameHit({ dir: 'C:/b' })],
      total: 3,
    };
    expect(directoryOptions(names, null)[0]).toBe('C:/b');
  });
});

describe('已存查询', () => {
  it('保存去重并最多 20 条（智能文件夹扩展上限）', () => {
    const filters = { kind: 'all' as const, days: 0 as const, dir: null };
    for (let i = 0; i < 21; i++) saveSearch(`关键词${i}`, filters);
    saveSearch('关键词20', filters); // 重复保存应去重
    const saved = loadSavedSearches();
    expect(saved).toHaveLength(20);
    expect(saved[0].query).toBe('关键词20');
  });

  it('删除指定已存查询', () => {
    const filters = { kind: 'all' as const, days: 0 as const, dir: null };
    const saved = saveSearch('待删除', filters);
    removeSavedSearch(saved[0].id);
    expect(loadSavedSearches()).toHaveLength(0);
  });
});
