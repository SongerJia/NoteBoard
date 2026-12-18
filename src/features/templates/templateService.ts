// NoteBoard 模板服务：<工作区>/模板/ 下的 .md 文件即模板
//
// 模板文件可用 {{date}} {{time}} {{datetime}} {{title}} {{clipboard}} 变量（见 templateCore）。

import * as ipc from '../../core/ipc/commands';
import { useExplorerStore } from '../explorer/explorerStore';
import { joinPath } from '../explorer/pathUtils';
import { showToast } from '../../stores/toastStore';
import { renderTemplate } from './templateCore';

export const TEMPLATE_DIR_NAME = '模板';
export const JOURNAL_TEMPLATE_STEM = '日记模板';

export interface TemplateEntry {
  name: string;
  stem: string;
  path: string;
}

/** 列出当前工作区的模板（<root>/模板/*.md）；目录不存在返回空 */
export async function listTemplates(root: string | null): Promise<TemplateEntry[]> {
  if (!root) return [];
  try {
    const children = await ipc.readDir(joinPath(root, TEMPLATE_DIR_NAME), false);
    return children
      .filter((c) => !c.isDir && /\.(md|markdown)$/i.test(c.name))
      .map((c) => ({ name: c.name, stem: c.name.replace(/\.(md|markdown)$/i, ''), path: c.path }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** 读取模板内容并按上下文渲染变量 */
export async function loadRenderedTemplate(path: string, ctx: { title?: string; date?: Date } = {}): Promise<string> {
  const payload = await ipc.readDocument(path);
  return renderTemplate(payload.content ?? '', ctx);
}

/** 取日记模板（模板目录下「日记模板.md」；没有则返回默认空日记标题） */
export async function loadJournalTemplate(dateKey: string): Promise<string> {
  const root = useExplorerStore.getState().root;
  const templates = await listTemplates(root);
  const journal = templates.find((t) => t.stem === JOURNAL_TEMPLATE_STEM);
  if (journal) {
    try {
      return await loadRenderedTemplate(journal.path, { title: dateKey });
    } catch {
      // 模板损坏时退回默认
    }
  }
  return `# ${dateKey}\n\n`;
}

/** 读取模板 → 渲染 → 用 newMarkdownWithTemplate 打开为新的未保存 Markdown 文档 */
export async function newNoteFromTemplate(template: TemplateEntry): Promise<boolean> {
  try {
    const content = await loadRenderedTemplate(template.path, { title: template.stem });
    const { newMarkdownWithTemplate } = await import('../welcome/welcomeActions');
    newMarkdownWithTemplate(content);
    showToast(`已用模板「${template.stem}」新建笔记`, 'success');
    return true;
  } catch (e) {
    console.error('从模板新建失败:', e);
    showToast('读取模板失败', 'error');
    return false;
  }
}