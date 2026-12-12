// Markdown → 单文件 HTML 导出（自包含样式，便于分享/打印）
//
// 说明：
// - 直接取可视化编辑器的 HTML（含公式/代码高亮等已渲染结构），套一层自包含样式；
// - 桌面端走保存对话框 + plugin-fs 写入；网页端回退为浏览器下载；
// - 图片若使用工作区本地路径，导出后在浏览器中可能无法加载（本轮不做内联，避免体积失控）。

import type { Editor } from '@tiptap/core';
import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import type { Tab } from '../../stores/windowStore';
import type { ExportedFile } from '../../stores/exportResultStore';

export function defaultHtmlPath(displayName: string, path: string | null): string {
  const base = (path ?? displayName).replace(/\.(md|markdown|mdx|txt)$/i, '');
  return `${base || '未命名'}.html`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 自包含样式：不依赖应用主题，浅色纸面 + 深色代码块 */
const STYLE = `
:root { color-scheme: light; }
body {
  margin: 0 auto; padding: 40px 24px 64px; max-width: 820px;
  background: #ffffff; color: #1f2328;
  font-family: -apple-system, BlinkMacSystemFont, "Noto Sans SC", "PingFang SC", "Microsoft YaHei UI", sans-serif;
  font-size: 16px; line-height: 1.75; word-break: break-word;
}
h1, h2, h3, h4, h5, h6 { line-height: 1.35; margin: 1.4em 0 .6em; font-weight: 650; }
h1 { font-size: 1.9em; padding-bottom: .3em; border-bottom: 1px solid #e5e7eb; }
h2 { font-size: 1.5em; } h3 { font-size: 1.25em; }
p { margin: .7em 0; }
a { color: #2563eb; text-decoration: underline; text-underline-offset: 3px; }
img { max-width: 100%; height: auto; border-radius: 6px; }
code { font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace; font-size: .9em; }
:not(pre) > code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
pre { background: #0f1416; color: #e6edf3; padding: 14px 16px; border-radius: 8px; overflow-x: auto; }
pre code { color: inherit; background: transparent; }
blockquote { margin: 1em 0; padding: 8px 16px; border-left: 4px solid #d0d7de; background: #f6f8fa; color: #57606a; border-radius: 0 4px 4px 0; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; }
th, td { border: 1px solid #d0d7de; padding: 8px 12px; text-align: left; vertical-align: top; }
th { background: #f6f8fa; font-weight: 600; }
hr { border: none; height: 2px; background: #e5e7eb; margin: 2em 0; }
ul, ol { padding-left: 1.6em; }
li { margin: .25em 0; }
li input[type="checkbox"] { margin-right: 6px; }
.meta { margin-bottom: 28px; color: #6b7280; font-size: 13px; }
@media print { body { padding: 0; max-width: none; } pre { white-space: pre-wrap; } }
`;

export function buildHtmlDocument(title: string, bodyHtml: string, meta?: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${meta ? `<div class="meta">${escapeHtml(meta)}</div>` : ''}
${bodyHtml}
</body>
</html>
`;
}

/** 导出当前 Markdown 文档为单文件 HTML；返回导出文件信息（网页端返回 null） */
export async function exportMarkdownHtmlForTab(
  tab: Tab,
  editor: Editor | null,
  defaultPath: string,
): Promise<ExportedFile | null> {
  if (!editor || editor.isDestroyed) return null;

  const body = editor.getHTML();
  const title = tab.displayName.replace(/\.(md|markdown|mdx|txt)$/i, '');
  const html = buildHtmlDocument(title, body, tab.path ?? undefined);

  if (!isTauri()) {
    // 网页端：浏览器下载
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = defaultPath.split(/[\\/]/).pop() || 'note.html';
    link.click();
    URL.revokeObjectURL(url);
    return null;
  }

  const targetPath = await save({
    defaultPath,
    filters: [{ name: 'HTML 文档 (*.html)', extensions: ['html'] }],
  });
  if (!targetPath) return null;

  const { writeTextFile } = await import('@tauri-apps/plugin-fs');
  await writeTextFile(targetPath, html);
  return {
    path: targetPath,
    fileName: targetPath.split(/[\\/]/).pop() || defaultPath,
  };
}