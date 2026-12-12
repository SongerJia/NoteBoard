// 主题重设计：新增 4 套品类空缺 + 校准 9 套重叠主题（只改形态/配色，不改 id）
//
// 用法：node scripts/redesign-themes.mjs
// 生成后必须跑 test/theme-packs/examplePacks.test.ts 校验（token 完整性与对比度）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const dir = path.join(rootDir, 'examples/theme-packs');

const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.nbtheme.json`), 'utf8'));
const write = (name, pack) => {
  fs.writeFileSync(path.join(dir, `${name}.nbtheme.json`), `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  console.log(`写入 ${name}.nbtheme.json`);
};

function applyTokens(pack, overrides) {
  pack.tokens = { ...pack.tokens, ...overrides };
}
function applyStyle(pack, overrides) {
  pack.style = { ...pack.style, ...overrides };
}

// ── 1. 暖夜：夜间长读的暖色深色（当前完全没有）────────────────────────────
{
  const pack = read('mo-yu');
  pack.id = 'warm-night';
  pack.name = '暖夜';
  pack.description = '暖褐夜色配琥珀高光，夜间长读不刺眼';
  pack.scheme = 'dark';
  pack.preview = { bg: '#1a1410', accent: '#c8a06a' };

  const bg = '#1a1410';
  const surface = '#241c16';
  const border = '#3b3027';
  const text = '#f1e8dc';
  const secondary = '#cbbcab';
  const muted = '#94897c';
  const accent = '#c8a06a';

  applyTokens(pack, {
    '--editor-bg': bg,
    '--editor-surface': surface,
    '--editor-border': border,
    '--editor-border-focus': accent,
    '--editor-text': text,
    '--editor-text-secondary': secondary,
    '--editor-text-muted': muted,
    '--editor-heading': '#fbf3e8',
    '--editor-link': '#dfb98a',
    '--editor-quote-bg': '#2a211a',
    '--editor-selection': '#3a2d22',
    '--editor-code-bg': '#221a15',
    '--editor-accent': accent,
    '--accent-strong': accent,
    '--accent-strong-rgb': '200, 160, 106',
    '--code-block-bg': '#221a15',
    '--code-block-container-bg': '#1e1712',
    '--code-block-text': '#ece2d4',
    '--code-inline-bg': '#2b211a',
    '--code-inline-text': '#e8c08a',
    '--explorer-bg': '#171210',
    '--explorer-surface': surface,
    '--explorer-border': border,
    '--explorer-hover': '#2c221a',
    '--explorer-active': '#362a20',
    '--explorer-text': text,
    '--explorer-text-muted': '#9a8f83',
    '--explorer-indent-guide': '#332a22',
    '--rail-bg': bg,
    '--rail-fg': '#b6a996',
    '--rail-hover-bg': '#2c221a',
    '--statusbar-bg': '#171210',
    '--statusbar-text': secondary,
    '--titlebar-bg': '#171210',
    '--tab-bg': '#171210',
    '--tab-inactive-bg': '#171210',
    '--tab-active-bg': surface,
    '--tab-border': border,
    '--tab-hover-bg': '#2c221a',
    '--tab-active-indicator': accent,
    '--tab-dirty-dot': '#d9a05b',
    '--toolbar-hover': '#2c221a',
    '--toolbar-active': '#362a20',
    '--outline-bg': bg,
    '--outline-item-hover-bg': '#2c221a',
    '--outline-item-active-bg': '#3a2d22',
    '--outline-item-active-text': text,
    '--history-panel-bg': surface,
    '--history-item-hover-bg': '#2c221a',
    '--history-item-active-bg': '#3a2d22',
    '--history-month-text': '#9a8f83',
    '--board-panel-bg': surface,
    '--board-panel-border': border,
    '--board-canvas-bg': '#15100d',
    '--board-button-hover-bg': '#2c221a',
    '--board-button-active-bg': '#362a20',
    '--board-icon-fg': '#b6a996',
    '--board-selection-outline': accent,
    '--cm-gutter-bg': bg,
    '--cm-gutter-text': '#7f756a',
    '--cm-gutter-active-text': '#cbbcab',
    '--cm-active-line-bg': '#221a15',
    '--cm-selection-bg': '#3a2d22',
    '--cm-cursor': accent,
    '--cm-indent-guide': '#332a22',
    '--scrollbar-thumb': '#4a3b2e',
    '--scrollbar-track': '#171210',
    '--hljs-comment': '#9a8f83',
    '--hljs-keyword': '#e0a273',
    '--hljs-string': '#a9c48c',
    '--hljs-number': '#dcb56d',
    '--hljs-title': '#e9cda6',
    '--hljs-function': '#d9a6a6',
    '--hljs-attr': '#cdb78f',
    '--hljs-variable': '#d8ac7f',
    '--hljs-params': '#c0b2a0',
    '--hljs-meta': '#b3a795',
    '--hljs-selector-class': '#d9a6a6',
    '--hljs-selector-id': '#e9cda6',
    '--hljs-regexp': '#a9c48c',
    '--hljs-link': '#cdb78f',
    '--hljs-class': '#e9cda6',
    '--hljs-addition': '#8fbf72',
    '--hljs-deletion': '#d98b82',
  });

  applyStyle(pack, {
    '--radius-sm': '6px',
    '--radius-md': '9px',
    '--radius-lg': '12px',
    '--radius-xl': '16px',
    '--shadow-sm': '0 1px 3px 0 rgb(0 0 0 / .45)',
    '--shadow-md': '0 4px 10px -2px rgb(0 0 0 / .5)',
    '--shadow-lg': 'none',
    '--ui-font-family': "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    '--content-font-family': "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'SimSun', serif",
    '--format-icon-mix': '55%',
  });
  write('warm-night', pack);
}

// ── 2. 高对比：无障碍 / 强光环境 ───────────────────────────────────────────
{
  const pack = read('graphite');
  pack.id = 'high-contrast';
  pack.name = '高对比';
  pack.description = '纯黑纯白高反差，强光下清晰可辨（无障碍）';
  pack.scheme = 'dark';
  pack.preview = { bg: '#000000', accent: '#4ea1ff' };

  applyTokens(pack, {
    '--editor-bg': '#000000',
    '--editor-surface': '#0b0b0c',
    '--editor-border': '#585858',
    '--editor-border-focus': '#4ea1ff',
    '--editor-text': '#ffffff',
    '--editor-text-secondary': '#e8e8e8',
    '--editor-text-muted': '#b5b5b5',
    '--editor-heading': '#ffffff',
    '--editor-link': '#6fb4ff',
    '--editor-quote-bg': '#151516',
    '--editor-selection': '#1f2b3a',
    '--editor-code-bg': '#0d0d0f',
    '--editor-accent': '#4ea1ff',
    '--accent-strong': '#4ea1ff',
    '--accent-strong-rgb': '78, 161, 255',
    '--code-block-bg': '#0d0d0f',
    '--code-block-container-bg': '#0b0b0c',
    '--code-block-text': '#ffffff',
    '--code-inline-bg': '#1a1a1c',
    '--code-inline-text': '#ffffff',
    '--explorer-bg': '#000000',
    '--explorer-surface': '#0b0b0c',
    '--explorer-border': '#585858',
    '--explorer-hover': '#1a1a1a',
    '--explorer-active': '#262626',
    '--explorer-text': '#ffffff',
    '--explorer-text-muted': '#b5b5b5',
    '--explorer-indent-guide': '#2e2e2e',
    '--rail-bg': '#000000',
    '--rail-fg': '#ffffff',
    '--rail-hover-bg': '#1a1a1a',
    '--statusbar-bg': '#000000',
    '--statusbar-text': '#e8e8e8',
    '--titlebar-bg': '#000000',
    '--tab-bg': '#000000',
    '--tab-inactive-bg': '#000000',
    '--tab-active-bg': '#0b0b0c',
    '--tab-border': '#585858',
    '--tab-hover-bg': '#1a1a1a',
    '--tab-active-indicator': '#4ea1ff',
    '--tab-dirty-dot': '#4ea1ff',
    '--toolbar-hover': '#1a1a1a',
    '--toolbar-active': '#262626',
    '--outline-bg': '#000000',
    '--outline-item-hover-bg': '#1a1a1a',
    '--outline-item-active-bg': '#262626',
    '--outline-item-active-text': '#ffffff',
    '--history-panel-bg': '#0b0b0c',
    '--history-item-hover-bg': '#1a1a1a',
    '--history-item-active-bg': '#262626',
    '--history-month-text': '#b5b5b5',
    '--board-panel-bg': '#0b0b0c',
    '--board-panel-border': '#585858',
    '--board-canvas-bg': '#000000',
    '--board-button-hover-bg': '#1a1a1a',
    '--board-button-active-bg': '#262626',
    '--board-icon-fg': '#ffffff',
    '--board-selection-outline': '#4ea1ff',
    '--cm-gutter-bg': '#000000',
    '--cm-gutter-text': '#9a9a9a',
    '--cm-gutter-active-text': '#ffffff',
    '--cm-active-line-bg': '#141416',
    '--cm-selection-bg': '#1f2b3a',
    '--cm-cursor': '#4ea1ff',
    '--cm-indent-guide': '#2e2e2e',
    '--scrollbar-thumb': '#5c5c5c',
    '--scrollbar-track': '#000000',
    '--hljs-comment': '#c9c9c9',
    '--hljs-keyword': '#8ecbff',
    '--hljs-string': '#8fe6a8',
    '--hljs-number': '#ffd479',
    '--hljs-title': '#ffffff',
    '--hljs-function': '#b7c9ff',
    '--hljs-attr': '#ffd479',
    '--hljs-variable': '#ffb4a8',
    '--hljs-params': '#e8e8e8',
    '--hljs-meta': '#c9c9c9',
    '--hljs-selector-class': '#ffb4a8',
    '--hljs-selector-id': '#8ecbff',
    '--hljs-regexp': '#8fe6a8',
    '--hljs-link': '#8ecbff',
    '--hljs-class': '#ffffff',
    '--hljs-addition': '#8fe6a8',
    '--hljs-deletion': '#ff9d94',
  });

  applyStyle(pack, {
    '--radius-sm': '2px',
    '--radius-md': '2px',
    '--radius-lg': '3px',
    '--radius-xl': '4px',
    '--shadow-sm': 'none',
    '--shadow-md': 'none',
    '--shadow-lg': 'none',
    '--ui-font-family': "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    '--content-font-family': "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    '--format-icon-mix': '0%',
  });
  write('high-contrast', pack);
}

// ── 3. 终端：全站等宽 + 青绿高光，面向代码/结构化文本用户 ────────────────
{
  const pack = read('graphite');
  pack.id = 'terminal';
  pack.name = '终端';
  pack.description = '全站等宽字体与青绿高光，代码与结构化文本优先';
  pack.scheme = 'dark';
  pack.preview = { bg: '#0b0e10', accent: '#35e6b0' };

  applyTokens(pack, {
    '--editor-bg': '#0b0e10',
    '--editor-surface': '#10161a',
    '--editor-border': '#243038',
    '--editor-border-focus': '#35e6b0',
    '--editor-text': '#d9e6eb',
    '--editor-text-secondary': '#a8bcc4',
    '--editor-text-muted': '#7d8f97',
    '--editor-heading': '#e9f6f9',
    '--editor-link': '#6ef0c0',
    '--editor-quote-bg': '#122024',
    '--editor-selection': '#16323a',
    '--editor-code-bg': '#0d1416',
    '--editor-accent': '#35e6b0',
    '--accent-strong': '#35e6b0',
    '--accent-strong-rgb': '53, 230, 176',
    '--code-block-bg': '#0d1416',
    '--code-block-container-bg': '#0b1114',
    '--code-block-text': '#d9e6eb',
    '--code-inline-bg': '#122024',
    '--code-inline-text': '#6ef0c0',
    '--explorer-bg': '#090c0e',
    '--explorer-surface': '#10161a',
    '--explorer-border': '#243038',
    '--explorer-hover': '#141e24',
    '--explorer-active': '#1b2931',
    '--explorer-text': '#d9e6eb',
    '--explorer-text-muted': '#82949c',
    '--explorer-indent-guide': '#1d272e',
    '--rail-bg': '#0b0e10',
    '--rail-fg': '#a8bcc4',
    '--rail-hover-bg': '#141e24',
    '--statusbar-bg': '#090c0e',
    '--statusbar-text': '#a8bcc4',
    '--titlebar-bg': '#090c0e',
    '--tab-bg': '#090c0e',
    '--tab-inactive-bg': '#090c0e',
    '--tab-active-bg': '#10161a',
    '--tab-border': '#243038',
    '--tab-hover-bg': '#141e24',
    '--tab-active-indicator': '#35e6b0',
    '--tab-dirty-dot': '#35e6b0',
    '--toolbar-hover': '#141e24',
    '--toolbar-active': '#1b2931',
    '--outline-bg': '#0b0e10',
    '--outline-item-hover-bg': '#141e24',
    '--outline-item-active-bg': '#1b2931',
    '--outline-item-active-text': '#d9e6eb',
    '--history-panel-bg': '#10161a',
    '--history-item-hover-bg': '#141e24',
    '--history-item-active-bg': '#1b2931',
    '--history-month-text': '#82949c',
    '--board-panel-bg': '#10161a',
    '--board-panel-border': '#243038',
    '--board-canvas-bg': '#090c0e',
    '--board-button-hover-bg': '#141e24',
    '--board-button-active-bg': '#1b2931',
    '--board-icon-fg': '#a8bcc4',
    '--board-selection-outline': '#35e6b0',
    '--cm-gutter-bg': '#0b0e10',
    '--cm-gutter-text': '#6d7f87',
    '--cm-gutter-active-text': '#a8bcc4',
    '--cm-active-line-bg': '#10161a',
    '--cm-selection-bg': '#16323a',
    '--cm-cursor': '#35e6b0',
    '--cm-indent-guide': '#1d272e',
    '--scrollbar-thumb': '#2b3a42',
    '--scrollbar-track': '#090c0e',
    '--hljs-comment': '#7d8f97',
    '--hljs-keyword': '#6ee7b7',
    '--hljs-string': '#9be6c4',
    '--hljs-number': '#f0d47a',
    '--hljs-title': '#7fd8f0',
    '--hljs-function': '#86e3d0',
    '--hljs-attr': '#f0d47a',
    '--hljs-variable': '#8fb8ff',
    '--hljs-params': '#a8bcc4',
    '--hljs-meta': '#82949c',
    '--hljs-selector-class': '#8fb8ff',
    '--hljs-selector-id': '#7fd8f0',
    '--hljs-regexp': '#9be6c4',
    '--hljs-link': '#7fd8f0',
    '--hljs-class': '#86e3d0',
    '--hljs-addition': '#6ee7b7',
    '--hljs-deletion': '#ff9d94',
  });

  const mono = "'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'Courier New', monospace";
  applyStyle(pack, {
    '--radius-sm': '0px',
    '--radius-md': '0px',
    '--radius-lg': '0px',
    '--radius-xl': '0px',
    '--shadow-sm': 'none',
    '--shadow-md': 'none',
    '--shadow-lg': 'none',
    '--ui-font-family': mono,
    '--content-font-family': mono,
    '--format-icon-mix': '0%',
  });
  write('terminal', pack);
}

// ── 4. 蓝白·现代：浅色里唯一无衬线的办公气质 ────────────────────────────
{
  const pack = read('xuan');
  pack.id = 'azure';
  pack.name = '蓝白';
  pack.description = '纯白纸面配克莱因蓝，无衬线排版，现代办公感';
  pack.scheme = 'light';
  pack.preview = { bg: '#ffffff', accent: '#2563eb' };

  applyTokens(pack, {
    '--editor-bg': '#ffffff',
    '--editor-surface': '#f7f9fc',
    '--editor-border': '#e2e8f0',
    '--editor-border-focus': '#2563eb',
    '--editor-text': '#1a2230',
    '--editor-text-secondary': '#46566b',
    '--editor-text-muted': '#7f8ea3',
    '--editor-heading': '#0b1220',
    '--editor-link': '#1d4ed8',
    '--editor-quote-bg': '#eef3f9',
    '--editor-selection': '#dbe8fb',
    '--editor-code-bg': '#f6f8fb',
    '--editor-accent': '#2563eb',
    '--accent-strong': '#2563eb',
    '--accent-strong-rgb': '37, 99, 235',
    '--code-block-bg': '#f6f8fb',
    '--code-block-container-bg': '#eef2f8',
    '--code-block-text': '#1a2230',
    '--code-inline-bg': '#eaf1fe',
    '--code-inline-text': '#1d4ed8',
    '--explorer-bg': '#f7f9fc',
    '--explorer-surface': '#ffffff',
    '--explorer-border': '#e2e8f0',
    '--explorer-hover': '#eef3f9',
    '--explorer-active': '#e2ecfa',
    '--explorer-text': '#1a2230',
    '--explorer-text-muted': '#7f8ea3',
    '--explorer-indent-guide': '#e8eef6',
    '--rail-bg': '#ffffff',
    '--rail-fg': '#46566b',
    '--rail-hover-bg': '#eef3f9',
    '--statusbar-bg': '#f7f9fc',
    '--statusbar-text': '#46566b',
    '--titlebar-bg': '#ffffff',
    '--tab-bg': '#f7f9fc',
    '--tab-inactive-bg': '#f7f9fc',
    '--tab-active-bg': '#ffffff',
    '--tab-border': '#e2e8f0',
    '--tab-hover-bg': '#eef3f9',
    '--tab-active-indicator': '#2563eb',
    '--tab-dirty-dot': '#2563eb',
    '--toolbar-hover': '#eef3f9',
    '--toolbar-active': '#e2ecfa',
    '--outline-bg': '#ffffff',
    '--outline-item-hover-bg': '#eef3f9',
    '--outline-item-active-bg': '#e2ecfa',
    '--outline-item-active-text': '#1d4ed8',
    '--history-panel-bg': '#ffffff',
    '--history-item-hover-bg': '#eef3f9',
    '--history-item-active-bg': '#e2ecfa',
    '--history-month-text': '#5b6b80',
    '--board-panel-bg': '#ffffff',
    '--board-panel-border': '#e2e8f0',
    '--board-canvas-bg': '#ffffff',
    '--board-button-hover-bg': '#eef3f9',
    '--board-button-active-bg': '#e2ecfa',
    '--board-icon-fg': '#46566b',
    '--board-selection-outline': '#3b82f6',
    '--cm-gutter-bg': '#ffffff',
    '--cm-gutter-text': '#6b7a8d',
    '--cm-gutter-active-text': '#46566b',
    '--cm-active-line-bg': '#f3f7fd',
    '--cm-selection-bg': '#dbe8fb',
    '--cm-cursor': '#1a2230',
    '--cm-indent-guide': '#e8eef6',
    '--scrollbar-thumb': '#ccd6e3',
    '--scrollbar-track': '#f7f9fc',
    '--hljs-comment': '#5b6b80',
    '--hljs-keyword': '#b91c6b',
    '--hljs-string': '#0f766e',
    '--hljs-number': '#b45309',
    '--hljs-title': '#1d4ed8',
    '--hljs-function': '#6d28d9',
    '--hljs-attr': '#b45309',
    '--hljs-variable': '#b91c6b',
    '--hljs-params': '#46566b',
    '--hljs-meta': '#5b6b80',
    '--hljs-selector-class': '#6d28d9',
    '--hljs-selector-id': '#1d4ed8',
    '--hljs-regexp': '#0f766e',
    '--hljs-link': '#1d4ed8',
    '--hljs-class': '#1d4ed8',
    '--hljs-addition': '#15803d',
    '--hljs-deletion': '#b91c1c',
  });

  applyStyle(pack, {
    '--radius-sm': '8px',
    '--radius-md': '12px',
    '--radius-lg': '16px',
    '--radius-xl': '20px',
    '--shadow-sm': '0 1px 2px 0 rgb(15 23 42 / .06)',
    '--shadow-md': '0 6px 16px -4px rgb(15 23 42 / .14)',
    '--shadow-lg': '0 16px 32px -8px rgb(15 23 42 / .18)',
    '--ui-font-family': "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    '--content-font-family': "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    '--format-icon-mix': '30%',
  });
  write('azure', pack);
}

// ── 5. 校准重叠主题（只改形态 token 与说明，颜色基本不动）────────────────
{
  // 青瓷：柔雾绿 + 大圆角 + 柔阴影
  const celadon = read('celadon');
  celadon.description = '冷调青瓷釉色 · 柔雾绿灰 · 大圆角';
  applyStyle(celadon, { '--radius-sm': '10px', '--radius-md': '14px', '--radius-lg': '18px', '--radius-xl': '22px' });
  write('celadon', celadon);

  // 竹青：清亮绿 + 直角硬边 + 图标不混色（与青瓷区分）
  const zhu = read('zhu-qing');
  zhu.description = '清亮竹青 · 直角硬边 · 图标不混色';
  applyStyle(zhu, {
    '--radius-sm': '1px',
    '--radius-md': '2px',
    '--radius-lg': '3px',
    '--radius-xl': '4px',
    '--shadow-sm': 'none',
    '--shadow-md': 'none',
    '--shadow-lg': 'none',
    '--format-icon-mix': '0%',
  });
  applyTokens(zhu, { '--editor-border': '#c9d6cf', '--editor-border-focus': '#3c6154' });
  write('zhu-qing', zhu);

  // 松烟：暖中性灰（与墨玉的冷绿区分）
  const pine = read('pine-smoke');
  pine.description = '暖灰松烟 · 低饱和琥珀，与墨玉的冷绿区分';
  applyTokens(pine, {
    '--editor-bg': '#191817',
    '--editor-surface': '#211f1d',
    '--editor-border': '#33302c',
    '--editor-border-focus': '#a08a62',
    '--editor-text': '#ece9e3',
    '--editor-text-secondary': '#c3bdb4',
    '--editor-text-muted': '#8f8a82',
    '--editor-heading': '#f6f3ec',
    '--editor-link': '#c9ad7c',
    '--editor-quote-bg': '#26231f',
    '--editor-selection': '#302c26',
    '--editor-code-bg': '#201d1a',
    '--editor-accent': '#a08a62',
    '--accent-strong': '#a08a62',
    '--accent-strong-rgb': '160, 138, 98',
    '--code-block-bg': '#201d1a',
    '--code-block-container-bg': '#1c1a17',
    '--code-block-text': '#e6e1d8',
    '--code-inline-bg': '#26231f',
    '--code-inline-text': '#cbb083',
    '--explorer-bg': '#161514',
    '--explorer-surface': '#211f1d',
    '--explorer-border': '#33302c',
    '--explorer-hover': '#26231f',
    '--explorer-active': '#302c26',
    '--explorer-text': '#ece9e3',
    '--explorer-text-muted': '#938d85',
    '--statusbar-bg': '#161514',
    '--statusbar-text': '#c3bdb4',
    '--titlebar-bg': '#161514',
    '--tab-bg': '#161514',
    '--tab-inactive-bg': '#161514',
    '--tab-active-bg': '#211f1d',
    '--tab-border': '#33302c',
    '--tab-hover-bg': '#26231f',
    '--tab-active-indicator': '#a08a62',
    '--toolbar-hover': '#26231f',
    '--toolbar-active': '#302c26',
    '--outline-bg': '#191817',
    '--outline-item-hover-bg': '#26231f',
    '--outline-item-active-bg': '#302c26',
    '--history-panel-bg': '#211f1d',
    '--history-item-hover-bg': '#26231f',
    '--history-item-active-bg': '#302c26',
    '--cm-gutter-bg': '#191817',
    '--cm-gutter-text': '#a49d93',
    '--cm-active-line-bg': '#221f1b',
    '--cm-selection-bg': '#302c26',
    '--cm-cursor': '#a08a62',
    '--scrollbar-thumb': '#3d3934',
    '--scrollbar-track': '#161514',
  });
  write('pine-smoke', pine);

  // 墨玉：提高主色饱和，避免与松烟接近
  const moyu = read('mo-yu');
  moyu.description = '近墨底色配玉青高光，夜间长读不刺眼';
  applyTokens(moyu, { '--accent-strong': '#5fb8a0', '--accent-strong-rgb': '95, 184, 160' });
  write('mo-yu', moyu);

  // 石墨：极致中性 + 直角（与黛青的蓝调大圆角区分）
  const graphite = read('graphite');
  graphite.description = '中性石墨灰配钢青，直角硬边';
  applyStyle(graphite, {
    '--radius-sm': '1px',
    '--radius-md': '2px',
    '--radius-lg': '3px',
    '--radius-xl': '4px',
    '--format-icon-mix': '0%',
  });
  write('graphite', graphite);

  // 黛青：蓝调 + 大圆角柔面（与石墨区分）
  const daiblue = read('dai-blue');
  daiblue.description = '深蓝黛青配雾面高光，大圆角柔和轮廓';
  applyStyle(daiblue, {
    '--radius-sm': '14px',
    '--radius-md': '18px',
    '--radius-lg': '22px',
    '--radius-xl': '24px',
    '--shadow-sm': '0 1px 3px 0 rgb(0 0 0 / .4)',
    '--shadow-md': '0 6px 14px -4px rgb(0 0 0 / .45)',
  });
  write('dai-blue', daiblue);

  // 宣纸：纸感直角 + 零阴影（印刷气质）
  const xuan = read('xuan');
  xuan.description = '暖白纸面、朱砂印色，直角纸感、零阴影';
  applyStyle(xuan, { '--radius-sm': '2px', '--radius-md': '3px', '--radius-lg': '4px', '--radius-xl': '6px' });
  write('xuan', xuan);

  // 赤陶：暖陶圆角 + 柔阴影（与宣纸区分）
  const terra = read('terra');
  terra.description = '暖橙砖红与米白纸面，圆角柔阴影';
  applyStyle(terra, {
    '--radius-sm': '10px',
    '--radius-md': '14px',
    '--radius-lg': '18px',
    '--radius-xl': '22px',
    '--shadow-sm': '0 1px 2px 0 rgb(120 53 24 / .08)',
    '--shadow-md': '0 4px 10px -2px rgb(120 53 24 / .12)',
  });
  write('terra', terra);

  // 月白：提高主色饱和，避免像"编辑排版的彩色版"
  const moon = read('moon-white');
  moon.description = '冷白月白配雾蓝高光，干净利落';
  applyTokens(moon, { '--accent-strong': '#5a7f9e', '--accent-strong-rgb': '90, 127, 158' });
  moon.preview = { bg: moon.preview.bg, accent: '#5a7f9e' };
  write('moon-white', moon);
}


// ── 6. 版式细节（代码块/引用/表格/链接/分割线）：只给气质明确的主题加 ──
const LAYOUT_EXTRAS = {
  terminal: {
    '--code-block-radius': '0px',
    '--code-block-border-width': '1px',
    '--code-block-border-color': '#243038',
    '--code-block-header-bg': '#0d1416',
    '--inline-code-radius': '0px',
    '--blockquote-bar-width': '2px',
    '--blockquote-bar-color': '#35e6b0',
    '--table-header-bg': '#0d1416',
    '--link-decoration': 'underline',
    '--hr-color': '#243038',
  },
  'high-contrast': {
    '--code-block-radius': '0px',
    '--code-block-border-width': '2px',
    '--code-block-border-color': '#8a8a8a',
    '--code-block-header-bg': '#0b0b0c',
    '--inline-code-radius': '0px',
    '--blockquote-bar-width': '4px',
    '--blockquote-bar-color': '#4ea1ff',
    '--table-header-bg': '#161618',
    '--link-decoration': 'underline',
    '--hr-color': '#8a8a8a',
  },
  editorial: {
    '--code-block-radius': '0px',
    '--code-block-border-width': '1px',
    '--code-block-border-color': '#d9d9d9',
    '--code-block-header-bg': '#ffffff',
    '--inline-code-radius': '0px',
    '--blockquote-bar-width': '1px',
    '--blockquote-bar-color': '#111111',
    '--table-header-bg': '#ffffff',
    '--link-decoration': 'underline',
    '--hr-color': '#111111',
  },
  'warm-night': {
    '--code-block-radius': '8px',
    '--code-block-border-width': '1px',
    '--code-block-border-color': '#3b3027',
    '--code-block-header-bg': '#241c16',
    '--inline-code-radius': '4px',
    '--blockquote-bar-width': '3px',
    '--blockquote-bar-color': '#c8a06a',
    '--table-header-bg': '#241c16',
    '--link-decoration': 'underline',
    '--hr-color': '#3b3027',
  },
  azure: {
    '--code-block-radius': '10px',
    '--code-block-border-width': '1px',
    '--code-block-border-color': '#e2e8f0',
    '--code-block-header-bg': '#eef2f8',
    '--inline-code-radius': '6px',
    '--blockquote-bar-width': '3px',
    '--blockquote-bar-color': '#2563eb',
    '--table-header-bg': '#eef3f9',
    '--link-decoration': 'none',
    '--hr-color': '#e2e8f0',
  },
  'zhu-qing': {
    '--code-block-radius': '2px',
    '--code-block-border-width': '1px',
    '--code-block-border-color': '#c9d6cf',
    '--code-block-header-bg': '#f2f7f4',
    '--inline-code-radius': '2px',
    '--blockquote-bar-width': '2px',
    '--blockquote-bar-color': '#3c6154',
    '--table-header-bg': '#f2f7f4',
    '--link-decoration': 'underline',
    '--hr-color': '#c9d6cf',
  },
};

for (const [id, style] of Object.entries(LAYOUT_EXTRAS)) {
  const pack = read(id);
  applyStyle(pack, style);
  // 顶栏底色归「高亮包」所有（code-block-bg）；主题不重复控制，避免切高亮包时不一致
  delete pack.style['--code-block-header-bg'];
  write(id, pack);
}
console.log('完成：4 套新增 + 9 套校准 + 6 套版式细节');
