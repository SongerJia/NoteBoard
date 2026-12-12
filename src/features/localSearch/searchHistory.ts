// 全局搜索的最近查询（本地持久化，最多 5 条）
//
// 只在「打开结果」时记录，避免输入过程中每次防抖查询都写历史。

const STORE_KEY = 'nb.search.recentQueries';
const LIMIT = 5;

export function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()).slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

export function pushSearchHistory(query: string): void {
  const text = query.trim();
  if (!text) return;
  const next = [text, ...loadSearchHistory().filter((item) => item !== text)].slice(0, LIMIT);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // 隐私模式等场景忽略
  }
}

export function clearSearchHistory(): void {
  try {
    localStorage.removeItem(STORE_KEY);
  } catch {
    // ignore
  }
}