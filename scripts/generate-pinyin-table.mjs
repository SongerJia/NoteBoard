// 生成命令面板用的紧凑拼音表（GB2312 一级汉字 3755 个，覆盖日常中文）
//
// 为什么不用 pinyin-pro 运行时：它带完整字典约 530 KiB，而命令面板只需要
// 「常用字 → 无音调拼音」。这里在开发期生成一张约 30 KiB 的静态表，
// 运行时零依赖、可随面板分包懒加载。
//
// 用法：pnpm exec node scripts/generate-pinyin-table.mjs
// 依赖：pinyin-pro（devDependency，仅生成期使用）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinyin } from 'pinyin-pro';
import { TextDecoder } from 'node:util';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const outFile = path.join(rootDir, 'src/features/command-palette/pinyinTable.ts');

const decoder = new TextDecoder('gbk');
const pairs = [];
const seen = new Set();

// GB2312 一级汉字（高频常用字）：首字节 0xB0-0xD7，次字节 0xA1-0xFE
for (let hi = 0xb0; hi <= 0xd7; hi++) {
  for (let lo = 0xa1; lo <= 0xfe; lo++) {
    const ch = decoder.decode(Uint8Array.from([hi, lo]));
    if (!ch || ch.length !== 1) continue;
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x4e00 || code > 0x9fff) continue;
    if (seen.has(ch)) continue;
    const py = pinyin(ch, { toneType: 'none', type: 'array' })[0] ?? '';
    const clean = py.toLowerCase().replace(/[^a-z]/g, '');
    if (!clean) continue;
    seen.add(ch);
    pairs.push(`${ch}${clean}`);
  }
}

const table = pairs.join(' ');

const content = `// 由 scripts/generate-pinyin-table.mjs 生成，请勿手改。
// 数据来源：GB2312 一级汉字（${pairs.length} 个）→ 无音调拼音；用于命令面板的首字母/全拼匹配。

const RAW = '${table}';

/** 字符 → 无音调拼音 */
const CHAR_PINYIN = new Map<string, string>();
for (const pair of RAW.split(' ')) {
  if (pair.length > 1) CHAR_PINYIN.set(pair[0], pair.slice(1));
}

const cache = new Map<string, { full: string; initials: string }>();

/**
 * 计算文本的全拼与首字母串（非中文原样保留并按词首取字母）。
 * 例：「打开设置」→ full: daokaishezhi, initials: dksz
 */
export function pinyinOf(text: string): { full: string; initials: string } {
  const cached = cache.get(text);
  if (cached) return cached;
  let full = '';
  let initials = '';
  for (const ch of text) {
    const py = CHAR_PINYIN.get(ch);
    if (py) {
      full += py;
      initials += py[0] ?? '';
      continue;
    }
    const lower = ch.toLowerCase();
    if (/[a-z0-9]/.test(lower)) {
      full += lower;
      // 英文/数字只在词首计入首字母：遇到前一个字符也属于该词时跳过
      if (!/[a-z0-9]/.test(full[full.length - 2] ?? '')) initials += lower;
    }
  }
  const result = { full, initials };
  cache.set(text, result);
  return result;
}
`;

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, content, 'utf8');
console.log(`生成 ${pairs.length} 个汉字拼音，写入 ${path.relative(rootDir, outFile)}（${(content.length / 1024).toFixed(1)} KiB）`);