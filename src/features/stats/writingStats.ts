// 写作统计：按天累计「净新增的非空白字符」，用于欢迎页的今日字数与连续天数
//
// 口径：
// - 只在保存成功后记录；增量 = 本次写入内容 - 上次已保存内容（按非空白字符计）；
// - 只累加正增量（删除不计入），避免"删了又写"虚高；
// - 本地保存最近 400 天，超出裁剪。

const STORE_KEY = 'nb.stats.daily';
const MAX_DAYS = 400;

type DailyMap = Record<string, { chars: number }>;

function dayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function load(): DailyMap {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as DailyMap) : {};
  } catch {
    return {};
  }
}

function save(map: DailyMap): void {
  try {
    const keys = Object.keys(map).sort();
    if (keys.length > MAX_DAYS) {
      const trimmed: DailyMap = {};
      for (const key of keys.slice(keys.length - MAX_DAYS)) trimmed[key] = map[key];
      localStorage.setItem(STORE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(map));
  } catch {
    // 忽略写入失败（隐私模式等）
  }
}

/** 记录一次保存带来的净新增字数（<=0 忽略） */
export function recordWriting(chars: number, now = new Date()): void {
  if (!Number.isFinite(chars) || chars <= 0) return;
  const map = load();
  const key = dayKey(now);
  const current = map[key]?.chars ?? 0;
  map[key] = { chars: current + Math.round(chars) };
  save(map);
}

/** 今日净新增非空白字数 */
export function getTodayChars(now = new Date()): number {
  return load()[dayKey(now)]?.chars ?? 0;
}

/** 连续写作天数：从今天（或昨天）向前数，遇到空白日停止 */
export function getStreakDays(now = new Date()): number {
  const map = load();
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // 今天还没写时允许从昨天开始算，避免早上打开显示中断
  if ((map[dayKey(cursor)]?.chars ?? 0) <= 0) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  for (let i = 0; i < MAX_DAYS; i++) {
    if ((map[dayKey(cursor)]?.chars ?? 0) <= 0) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** 非空白字符数（与状态栏字数口径一致） */
export function countNonSpaceChars(text: string): number {
  return text.replace(/\s/g, '').length;
}