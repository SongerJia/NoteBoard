// 搜索历史（本地持久化，最多 5 条）

import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSearchHistory,
  loadSearchHistory,
  pushSearchHistory,
} from '../../src/features/localSearch/searchHistory';

beforeEach(() => {
  localStorage.clear();
});

describe('searchHistory', () => {
  it('最新查询在最前，重复项去重', () => {
    pushSearchHistory('周报');
    pushSearchHistory('会议');
    pushSearchHistory('周报');
    expect(loadSearchHistory()).toEqual(['周报', '会议']);
  });

  it('最多保留 5 条', () => {
    ['a', 'b', 'c', 'd', 'e', 'f'].forEach((q) => pushSearchHistory(q));
    expect(loadSearchHistory()).toEqual(['f', 'e', 'd', 'c', 'b']);
  });

  it('空白查询不入库', () => {
    pushSearchHistory('   ');
    expect(loadSearchHistory()).toEqual([]);
  });

  it('可以清空', () => {
    pushSearchHistory('x');
    clearSearchHistory();
    expect(loadSearchHistory()).toEqual([]);
  });

  it('损坏数据不抛错', () => {
    localStorage.setItem('nb.search.recentQueries', '{oops');
    expect(loadSearchHistory()).toEqual([]);
  });
});