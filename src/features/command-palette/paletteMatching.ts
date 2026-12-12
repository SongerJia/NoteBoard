// 命令面板的匹配与排序
//
// 目标：中文用户可以用「首字母（dksz）/ 全拼（dakaishezhi）/ 字面」三种方式搜命令，
// 并按匹配质量排序，而不是只做一次 includes。
//
// 说明：文档结果来自本地索引（Rust 侧按名称子串检索），这里只负责命令侧排序；
//       文档侧若要支持拼音，需要改 Rust 检索，不在本次范围。

import { pinyinOf } from './pinyinTable';

export interface MatchTarget {
  title: string;
  subtitle?: string;
  keywords: string;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
}

/** 拆出关键词词表（按空格、斜杠、竖线分隔） */
function keywordWords(keywords: string): string[] {
  return keywords
    .toLowerCase()
    .split(/[\s/|,，]+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * 计算匹配分（0 表示不匹配）。
 * 分层：字面精确 > 标题前缀 > 标题包含 > 关键词词首 > 关键词包含 > 副标题 > 拼音首字母 > 拼音全拼。
 */
export function scoreMatch(target: MatchTarget, rawQuery: string): number {
  const q = normalize(rawQuery);
  if (!q) return 0;

  // 标题/副标题按「去空白 + 小写」比较：用户输入「新建 Markdown」与标题里空格位置不同也能命中
  const title = normalize(target.title);
  const subtitle = normalize(target.subtitle ?? '');
  const words = keywordWords(target.keywords);

  if (title === q) return 100;
  if (title.startsWith(q)) return 92;
  if (title.includes(q)) return 80;
  if (words.some((w) => w === q)) return 74;
  if (words.some((w) => w.startsWith(q))) return 70;
  if (words.some((w) => w.includes(q))) return 62;
  if (subtitle.includes(q)) return 55;

  const py = pinyinOf(target.title);
  if (py.initials.startsWith(q)) return 50;
  if (py.full.startsWith(q)) return 46;
  if (py.initials.includes(q)) return 41;
  if (py.full.includes(q)) return 36;

  const pySub = pinyinOf(target.subtitle ?? '');
  if (pySub.initials.includes(q) || pySub.full.includes(q)) return 30;

  return 0;
}

export interface RankedItem<T> {
  item: T;
  score: number;
}

/** 过滤并按分数排序（同分时标题更短者优先，便于「短命令」先出现） */
export function rankByQuery<T extends MatchTarget>(items: T[], query: string): RankedItem<T>[] {
  const ranked: RankedItem<T>[] = [];
  for (const item of items) {
    const score = scoreMatch(item, query);
    if (score > 0) ranked.push({ item, score });
  }
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.title.length - b.item.title.length;
  });
  return ranked;
}