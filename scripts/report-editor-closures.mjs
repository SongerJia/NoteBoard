// 按类型的首屏/首次打开闭包统计（R4-04 遗留项验收工具）
//
// 用途：回答「壳已经达标，但双击一份普通 Markdown 到底还要执行多少 JS」。
// 口径：
//   - 数据源为 dist/.vite/manifest.json（vite build manifest），静态跟随 `imports`，
//     `dynamicImports` 不计入（它们是下次点击才会加载的分包）。
//   - 同时统计 CSS：首屏壳的 CSS 与各类型分包自带 CSS 分开报。
//   - 字节为 minified；gzip 仅作参考不在此处统计（见 dist 内 .gz 副本）。
//
// 用法：
//   node scripts/report-editor-closures.mjs          # 控制台报告
//   node scripts/report-editor-closures.mjs --json   # 额外输出 JSON 到 test-results/performance/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const distDir = path.join(rootDir, 'dist');
const manifestPath = path.join(distDir, '.vite', 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  console.error('未找到 dist/.vite/manifest.json，请先运行 pnpm build');
  process.exit(2);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

/** 目标：名称 → manifest 键（懒加载入口）*/
const TARGETS = [
  { label: '首屏壳（HTML 入口）', key: 'index.html' },
  { label: '首次 Markdown（可视化）', key: 'src/features/editor-md/TipTapEditor.tsx' },
  { label: '首次纯文本 / 代码', key: 'src/features/editor-code/CodeEditor.tsx' },
  { label: '首次画板（Excalidraw）', key: 'src/features/board/BoardEditor.tsx' },
  { label: '首次多维表格', key: 'src/features/bitable/BitableEditor.tsx' },
  { label: '首次思维导图', key: 'src/features/mindmap/MindmapEditor.tsx' },
  { label: '首次 Drawio', key: 'src/features/drawio/DrawioEditor.tsx' },
];

const sizeOf = (rel) => {
  const file = path.join(distDir, rel);
  return fs.existsSync(file) ? fs.statSync(file).size : 0;
};
const KiB = (bytes) => Math.round(bytes / 102.4) / 10;

/** 递归收集静态闭包（file → bytes），返回 { files:Set, bytes, css:Set, cssBytes }
 *  🔴 注意：入口 chunk 会被懒加载分包静态引用（共享应用模块都在入口 chunk 里），
 *     因此「该分包闭包」天然包含首屏壳的一部分；统计时按并集去重，不能用相加。
 */
function collect(key, seen = new Set(), acc = { bytes: 0, cssBytes: 0, files: [], css: [], keys: new Set() }) {
  if (!key || seen.has(key)) return acc;
  seen.add(key);
  acc.keys.add(key);
  const entry = manifest[key];
  if (!entry) return acc;
  if (entry.file) {
    acc.bytes += sizeOf(entry.file);
    acc.files.push(entry.file);
  }
  for (const css of entry.css ?? []) {
    if (acc.css.includes(css)) continue;
    acc.cssBytes += sizeOf(css);
    acc.css.push(css);
  }
  for (const imp of entry.imports ?? []) collect(imp, seen, acc);
  return acc;
}

const shell = collect('index.html');
const shellBytes = shell.bytes;

const rows = [];
for (const target of TARGETS) {
  if (!manifest[target.key]) {
    rows.push({ label: target.label, missing: true });
    continue;
  }
  // 用「壳 ∪ 目标」的并集去重，避免入口 chunk / vendor-react 被重复计入
  const unionSeen = new Set();
  const union = { bytes: 0, cssBytes: 0, files: [], css: [], keys: new Set() };
  collect('index.html', unionSeen, union);
  collect(target.key, unionSeen, union);
  const own = collect(target.key);
  rows.push({
    label: target.label,
    files: union.files.length,
    jsKiB: KiB(target.key === 'index.html' ? union.bytes : union.bytes - shellBytes),
    cssKiB: KiB(target.key === 'index.html' ? union.cssBytes : union.cssBytes - shell.cssBytes),
    cumulativeKiB: KiB(union.bytes),
    ownKiB: KiB(own.bytes),
  });
}

console.log('按类型闭包统计（minified，静态 import 闭包；不含 dynamicImports）\n');
console.log('| 目标 | 首次打开新增 JS | 首次打开新增 CSS | 壳∪目标累计 JS | 该分包原始闭包 |');
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const row of rows) {
  if (row.missing) {
    console.log(`| ${row.label} | 未找到对应分包 | - | - | - |`);
    continue;
  }
  console.log(`| ${row.label} | ${row.jsKiB} KiB | ${row.cssKiB} KiB | ${row.cumulativeKiB} KiB | ${row.ownKiB} KiB |`);
}

console.log('\n说明：');
console.log('- 「叠加首屏壳后」= 首屏壳闭包 + 该类型分包闭包，代表双击该类文件时理论需要已加载的 JS 总量；');
console.log('- 分包之间可能共享依赖（manifest 已按 chunk 去重统计，共享 chunk 只在其所属闭包中计一次）；');
console.log('- 这是静态闭包，不等于执行耗时；真实 T0→可编辑以 Release 安装版测量为准。');

if (process.argv.includes('--json')) {
  const outDir = path.join(rootDir, 'test-results', 'performance');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'editor-closures.json');
  fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2), 'utf8');
  console.log(`\nJSON 已写入 ${path.relative(rootDir, outPath)}`);
}