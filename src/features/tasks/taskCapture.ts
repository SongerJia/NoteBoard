// 任务自然语言录入解析：把「今天 评审发布清单 15:30 1h #工作 P1」拆成任务字段。
// 设计取舍：只做规则解析（正则 + 关键词表），不调用大模型——离线、零成本、结果确定。
// 解析失败（没有标题）时返回空标题，由调用方回退为纯标题任务，不阻塞录入。

import type { TaskPriority } from './tasksStore';

export interface ParsedTaskInput {
  title: string;
  dueDate?: string;
  startDate?: string;
  remindTime?: string;
  durationMs?: number;
  priority?: TaskPriority;
  tags: string[];
}

function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function pad2(n: number): string {
  return `${n}`.padStart(2, '0');
}

/** 把解析到的“当天时刻”转成 HH:mm；上午/下午做 12 小时制修正 */
function toTimeStr(hour: number, minute: number, period?: string): string {
  let h = hour % 24;
  if ((period === '下午' || period === '晚上' || period === 'PM') && h < 12) h += 12;
  if ((period === '上午' || period === '凌晨' || period === 'AM') && h === 12) h = 0;
  return `${pad2(h)}:${pad2(minute)}`;
}

/** 由“今天/明天/后天/大后天”得到日期字符串 */
function dayOffsetDate(now: Date, offset: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return toDateStr(d);
}

/** 由“周X/星期X/下周X”推算目标日期（未来方向） */
function weekdayDate(now: Date, target: number, nextWeek: boolean): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = today.getDay(); // 0=周日
  const diff = (target - day + 7) % 7;
  const add = nextWeek ? (diff === 0 ? 7 : diff) : diff;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + add);
  return toDateStr(d);
}

/** 解析任务标题中的自然语言，返回结构化字段；无法识别的片段保留在标题中 */
export function parseTaskInput(input: string, now = new Date()): ParsedTaskInput {
  let text = input.trim();
  const result: ParsedTaskInput = { title: '', tags: [] };

  // 1) 优先级：P0~P3 / 高/中/低 / 重要 / 高优先级 等
  const priorityPattern = /(?:P[0-3]|[高高中低]优先级|高优先级|低优先级|高|中|低|重要|紧急)/g;
  for (const match of text.matchAll(priorityPattern)) {
    const raw = match[0];
    let p: TaskPriority | undefined;
    if (/^P[0-3]$/.test(raw)) {
      const n = Number(raw.slice(1));
      p = n <= 1 ? 'high' : n === 2 ? 'normal' : 'low';
    } else if (raw === '高' || raw === '高优先级' || raw === '重要' || raw === '紧急') {
      p = 'high';
    } else if (raw === '中') {
      p = 'normal';
    } else if (raw === '低' || raw === '低优先级') {
      p = 'low';
    }
    if (p && !result.priority) result.priority = p;
  }
  text = text.replace(priorityPattern, ' ');

  // 2) 标签：#xxx（允许中文与字母数字，多个用空格分隔）
  const tagPattern = /#([^\s#]+)/g;
  for (const match of text.matchAll(tagPattern)) {
    const tag = match[1].trim();
    if (tag && !result.tags.includes(tag)) result.tags.push(tag);
  }
  text = text.replace(tagPattern, ' ');

  // 3) 时长：30分钟 / 2小时 / 1h / 半天 / 全天（不匹配单独的“天”，避免吃掉“今天”里的“天”）
  const durationPattern = /((?:半|全)天|(?:\d+(?:\.\d+)?)\s*(?:小时|分钟|h|H|天|分))/g;
  for (const match of text.matchAll(durationPattern)) {
    const raw = match[0].replace(/\s+/g, '');
    let ms: number | undefined;
    if (raw === '半天') ms = 180 * 60 * 1000;
    else if (raw === '全天') ms = 8 * 60 * 60 * 1000;
    else {
      const num = Number(raw.replace(/[^0-9.]/g, ''));
      const unit = raw.replace(/[0-9.\s]/g, '');
      if (unit === '天') ms = num * 24 * 60 * 60 * 1000;
      else if (unit === '小时' || unit === 'h' || unit === 'H') ms = num * 60 * 60 * 1000;
      else if (unit === '分钟' || unit === '分') ms = num * 60 * 1000;
    }
    if (ms && ms > 0 && !result.durationMs) result.durationMs = ms;
  }
  text = text.replace(durationPattern, ' ');

  // 4) 日期
  if (/今天|今日|现在/.test(text)) {
    result.dueDate = dayOffsetDate(now, 0);
    text = text.replace(/今天|今日|现在/g, ' ');
  } else if (/明天|明日/.test(text)) {
    result.dueDate = dayOffsetDate(now, 1);
    text = text.replace(/明天|明日/g, ' ');
  } else if (/大后天/.test(text)) {
    result.dueDate = dayOffsetDate(now, 3);
    text = text.replace(/大后天/g, ' ');
  } else if (/后天/.test(text)) {
    result.dueDate = dayOffsetDate(now, 2);
    text = text.replace(/后天/g, ' ');
  }
  const weekPattern = /(下下周|下周|周|星期)([一二三四五六日天])/g;
  for (const match of text.matchAll(weekPattern)) {
    const [raw, prefix, wd] = match;
    const targetMap: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
    const target = targetMap[wd];
    if (target === undefined) continue;
    if (prefix === '下下周') {
      const base = weekdayDate(now, target, true);
      const d = new Date(`${base}T00:00:00`);
      d.setDate(d.getDate() + 7);
      result.dueDate = toDateStr(d);
    } else if (prefix === '下周') {
      result.dueDate = weekdayDate(now, target, true);
    } else {
      result.dueDate = weekdayDate(now, target, false);
    }
    text = text.replace(raw, ' ');
  }
  // 2027-01-15 / 2027/1/15
  const isoPattern = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})[日号]?/g;
  for (const match of text.matchAll(isoPattern)) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      result.dueDate = `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }
  text = text.replace(isoPattern, ' ');
  // 1月15日 / 1月15号（不带年份，若已过期则顺延到明年）
  const cnDatePattern = /(\d{1,2})月(\d{1,2})[日号]/g;
  for (const match of text.matchAll(cnDatePattern)) {
    const m = Number(match[1]);
    const d = Number(match[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const nowY = now.getFullYear();
      const candidate = new Date(nowY, m - 1, d);
      if (candidate.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
        candidate.setFullYear(nowY + 1);
      }
      result.dueDate = toDateStr(candidate);
    }
  }
  text = text.replace(cnDatePattern, ' ');

  // 5) 时间（HH:mm 或 X点X分，支持上午/下午/晚上；“3点半”先归一成 3:30）
  text = text.replace(/(\d{1,2})点半/g, '$1:30');
  const clockPattern = /(\d{1,2})[:：](\d{2})/g;
  for (const match of text.matchAll(clockPattern)) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && !result.remindTime) {
      result.remindTime = `${pad2(h)}:${pad2(m)}`;
    }
  }
  text = text.replace(clockPattern, ' ');
  const hourPattern = /(上午|下午|晚上|凌晨)?\s*(\d{1,2})\s*点(?:\s*(\d{1,2})\s*分)?/g;
  for (const match of text.matchAll(hourPattern)) {
    const [raw, period, hourStr, minuteStr] = match;
    const h = Number(hourStr);
    const m = minuteStr ? Number(minuteStr) : 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && !result.remindTime) {
      result.remindTime = toTimeStr(h, m, period);
    }
    text = text.replace(raw, ' ');
  }

  // 6) 标题：折叠空白并去掉首尾标点
  result.title = text
    .replace(/\s+/g, ' ')
    .replace(/^[，,、。；;：:]+/, '')
    .replace(/[，,、。；;：:]+$/, '')
    .trim();
  return result;
}

/** 解析并回填当前文档关联：调用方负责传 docPath */
export interface CapturedTaskOptions {
  dueDate?: string;
  startDate?: string;
  priority?: TaskPriority;
  repeat?: import('./tasksStore').TaskRepeat;
  remindTime?: string;
  durationMs?: number;
  tags?: string[];
}

export function parseAndBuildTask(
  input: string,
  docPath: string | undefined,
  now = new Date(),
): { title: string; docPath?: string; options: CapturedTaskOptions } {
  const parsed = parseTaskInput(input, now);
  return {
    title: parsed.title,
    docPath,
    options: {
      dueDate: parsed.dueDate,
      startDate: parsed.startDate,
      priority: parsed.priority,
      remindTime: parsed.remindTime,
      durationMs: parsed.durationMs,
      tags: parsed.tags,
    },
  };
}
