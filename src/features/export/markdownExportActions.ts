// 当前文档导出的可复用动作（工具栏下拉与命令面板共用）
//
// PDF 依赖可视化编辑器已渲染的正文；Markdown 包走归档导出链路（含附件）。

import type { Editor } from '@tiptap/core';
import type { Tab } from '../../stores/windowStore';
import { getMdTipTapEditor } from '../editor-md/editorInstances';
import { defaultPdfPath, exportMarkdownPdf } from './markdownPdfExport';
import { exportNoteArchive } from '../noteTransfer/noteArchiveExportFlow';
import { defaultHtmlPath, exportMarkdownHtmlForTab } from './markdownHtmlExport';
import { useExplorerStore } from '../explorer/explorerStore';
import { showToast } from '../../stores/toastStore';
import { showExportError, showExportSuccess } from '../../stores/exportResultStore';

/** 导出当前 Markdown 文档为带附件的 Markdown 包 */
export async function exportNoteArchiveForTab(tab: Tab): Promise<void> {
  await exportNoteArchive({
    kind: 'note',
    key: tab.key,
    path: tab.path,
    displayName: tab.displayName,
    workspace: useExplorerStore.getState().root,
  });
}

/** 导出当前 Markdown 文档为单文件 HTML（仅可视化模式可用） */
export async function exportHtmlForTab(tab: Tab, editorOverride?: Editor | null): Promise<boolean> {
  const editor = editorOverride ?? getMdTipTapEditor(tab.key) ?? null;
  if (!editor || editor.isDestroyed || tab.viewMode === 'source') {
    showToast('请切换到可视化模式后导出 HTML', 'info');
    return false;
  }
  try {
    const saved = await exportMarkdownHtmlForTab(tab, editor, defaultHtmlPath(tab.displayName, tab.path));
    if (saved) showExportSuccess(saved, '已导出 HTML');
    return Boolean(saved);
  } catch (error) {
    showExportError(error, '导出 HTML 失败');
    return false;
  }
}

/** 导出当前 Markdown 文档为 PDF（仅可视化模式可用） */
export async function exportMarkdownPdfForTab(tab: Tab, editorOverride?: Editor | null): Promise<boolean> {
  const editor = editorOverride ?? getMdTipTapEditor(tab.key) ?? null;
  if (tab.viewMode === 'source' || !editor || editor.isDestroyed) {
    showToast('请切换到可视化模式后导出 PDF', 'info');
    return false;
  }
  try {
    const saved = await exportMarkdownPdf(editor, { defaultPath: defaultPdfPath(tab.displayName, tab.path) });
    if (saved) showExportSuccess(saved, '已导出 PDF');
    return Boolean(saved);
  } catch (error) {
    showExportError(error, '导出 PDF 失败');
    return false;
  }
}