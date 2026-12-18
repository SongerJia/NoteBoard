// 已保存的搜索（查询 + 过滤条件），本地持久化，最多 5 条

import type { SearchFilters } from './searchFilters';

const STORE_KEY = 'nb.search.savedQueries';
const LIMIT = 20;

export interface SavedSearch {
  id: string;
  query: string;
  filters: SearchFilters;
  savedAt: number;
  /** 设为智能文件夹（固定展示） */
  pinned?: boolean;
}

export function loadSavedSearches(): SavedSearch[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SavedSearch => Boolean(item && typeof item.query === 'string' && item.filters))
      .slice(0, LIMIT);
  } catch {
    return [];
  }
}

export function saveSearch(query: string, filters: SearchFilters): SavedSearch[] {
  const text = query.trim();
  const next = loadSavedSearches().filter((item) => item.query !== text);
  if (text) {
    next.unshift({
      id: `s-${Date.now().toString(36)}`,
      query: text,
      filters,
      savedAt: Date.now(),
    });
  }
  const trimmed = next.slice(0, LIMIT);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(trimmed));
  } catch {
    // 隐私模式等场景忽略
  }
  return trimmed;
}

export function removeSavedSearch(id: string): SavedSearch[] {
  const next = loadSavedSearches().filter((item) => item.id !== id);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/** 切换某条保存的搜索的「智能文件夹」固定状态 */
export function togglePinSavedSearch(id: string): SavedSearch[] {
  const next = loadSavedSearches().map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item));
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}