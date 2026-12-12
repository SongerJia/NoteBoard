// 命令面板「最近使用」记忆（仅本地，最多 6 条）
// 只记录固定动作（有 id 的命令），不记录文档/主题切换等一次性条目。

const STORE_KEY = 'nb.palette.recentCommands';
const LIMIT = 6;

export function loadRecentCommandIds(): string[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, LIMIT) : [];
  } catch {
    return [];
  }
}

export function pushRecentCommandId(id: string): void {
  const current = loadRecentCommandIds().filter((x) => x !== id);
  const next = [id, ...current].slice(0, LIMIT);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // 忽略写入失败（隐私模式等）
  }
}

export function clearRecentCommandIds(): void {
  try {
    localStorage.removeItem(STORE_KEY);
  } catch {
    // ignore
  }
}