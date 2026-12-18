// NoteBoard 日记统计：记录"哪些天写了日记"（在写/打开日记时落账），
// 用于主页的"今日日记"连续天数、以及日记速览。
//
// 只记录本地（localStorage），不依赖具体日记文件内容，即使文件被删统计也保留。

const STORE_KEY = 'nb.journal.days';

function loadDays(): string[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d));
  } catch {
    return [];
  }
}

function saveDays(days: string[]): void {
  try {
    // 只保留最近 400 天，避免长期使用后无限增长
    const sorted = [...new Set(days)].sort();
    localStorage.setItem(STORE_KEY, JSON.stringify(sorted.slice(-400)));
  } catch {
    // 隐私模式等场景忽略
  }
}

/** 记录某天写过日记 */
export function recordJournalDay(dayKey: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return;
  const days = loadDays();
  if (days.includes(dayKey)) return;
  days.push(dayKey);
  saveDays(days);
}

export function isJournalDay(dayKey: string): boolean {
  return loadDays().includes(dayKey);
}

export function journalDays(): string[] {
  return [...loadDays()].sort();
}

export function journalDayCount(): number {
  return loadDays().length;
}

/** 从今天往前的连续日记天数（今天没写则从昨天算起） */
export function journalStreak(now = new Date()): number {
  const set = new Set(loadDays());
  const dayKey = (d: Date) => {
    const m = `${d.getMonth() + 1}`.padStart(2, '0');
    const dd = `${d.getDate()}`.padStart(2, '0');
    return `${d.getFullYear()}-${m}-${dd}`;
  };
  let streak = 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // 今天没写则从昨天开始连续
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (set.has(dayKey(d))) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

/** 最近的日记日期（倒序） */
export function recentJournalDays(limit = 7): string[] {
  return [...loadDays()].sort().reverse().slice(0, limit);
}