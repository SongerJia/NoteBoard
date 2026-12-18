// NoteBoard 日记：<工作区>/日记/YYYY-MM-DD.md
//
// 日历/「写今日日记」共用：文件已存在则打开，不存在则用「日记模板」创建后打开。

import * as ipc from '../../core/ipc/commands';
import { useExplorerStore } from '../explorer/explorerStore';
import { joinPath } from '../explorer/pathUtils';
import { showToast } from '../../stores/toastStore';
import { loadJournalTemplate } from '../templates/templateService';
import { refreshVisibleTree } from '../explorer/usePeriodicRefresh';
import { recordJournalDay } from './journalStats';

export const JOURNAL_DIR_NAME = '日记';

export function journalDir(root: string): string {
  return joinPath(root, JOURNAL_DIR_NAME);
}

export function journalPath(root: string, dateKey: string): string {
  return joinPath(journalDir(root), `${dateKey}.md`);
}

/** 打开/创建某天的日记；返回是否成功 */
export async function openJournal(dateKey: string): Promise<boolean> {
  const root = useExplorerStore.getState().root;
  if (!root) {
    showToast('请先打开一个文件夹/工作区后再写日记', 'warning');
    return false;
  }
  const dir = journalDir(root);
  const path = journalPath(root, dateKey);
  try {
    const exists = await ipc.pathExists(path);
    if (exists.exists) {
      recordJournalDay(dateKey);
      const { openNotePath } = await import('../wikilink/wikiLinkNavigation');
      return openNotePath(path);
    }
    const dirExists = await ipc.pathExists(dir).catch(() => ({ exists: true, isDir: true }));
    if (!dirExists.exists) {
      await ipc.createDir(root, JOURNAL_DIR_NAME).catch(() => undefined);
    }
    const content = await loadJournalTemplate(dateKey);
    await ipc.createFile(dir, `${dateKey}.md`, content);
    await refreshVisibleTree().catch(() => undefined);
    recordJournalDay(dateKey);
    const { openNotePath } = await import('../wikilink/wikiLinkNavigation');
    return openNotePath(path);
  } catch (e) {
    console.error('打开/创建日记失败:', e);
    showToast('创建或打开日记失败', 'error');
    return false;
  }
}