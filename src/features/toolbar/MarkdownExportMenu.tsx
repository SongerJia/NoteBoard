// NoteBoard Markdown 顶部操作栏「导出」下拉菜单
// PDF 使用已渲染正文，Markdown ZIP 在源码与可视化模式中均可导出；HTML 为单文件自包含导出。

import React, { useCallback, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Download, FileDown, FileCode2, FileText, Loader2 } from 'lucide-react';
import type { Tab } from '../../stores/windowStore';
import { exportHtmlForTab, exportMarkdownPdfForTab, exportNoteArchiveForTab } from '../export/markdownExportActions';
import { ToolbarButton, ToolbarDropdown, ToolbarDropdownItem } from './ToolbarComponents';

interface MarkdownExportMenuProps {
  tab: Tab;
  editor: Editor | null;
}

export function MarkdownExportMenu({ tab, editor: propEditor }: MarkdownExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  /** 单篇打包使用编辑器当前快照，无需先触发保存。 */
  const handleExportMarkdown = async () => {
    setOpen(false);
    if (exporting) return;
    setExporting(true);
    try {
      await exportNoteArchiveForTab(tab);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = useCallback(async () => {
    setOpen(false);
    if (exporting) return;
    setExporting(true);
    try {
      await exportMarkdownPdfForTab(tab, propEditor);
    } finally {
      setExporting(false);
    }
  }, [exporting, propEditor, tab]);

  const handleExportHtml = useCallback(async () => {
    setOpen(false);
    if (exporting) return;
    setExporting(true);
    try {
      await exportHtmlForTab(tab, propEditor);
    } finally {
      setExporting(false);
    }
  }, [exporting, propEditor, tab]);

  return (
    <ToolbarDropdown
      isOpen={open}
      onOpenChange={(next) => setOpen(exporting ? false : next)}
      align="right"
      trigger={
        <ToolbarButton
          icon={
            exporting ? (
              <Loader2 size={15} strokeWidth={2.2} style={{ animation: 'nb-prompt-spin 0.9s linear infinite' }} />
            ) : (
              <Download size={15} strokeWidth={2.2} />
            )
          }
          title={exporting ? '正在导出' : '导出'}
          active={open}
          disabled={exporting}
          hasDropdown
        />
      }
    >
      <ToolbarDropdownItem icon={<FileDown size={14} />} label="导出 Markdown（带附件）" onClick={() => void handleExportMarkdown()} />
      <ToolbarDropdownItem
        icon={<FileText size={14} />}
        label="导出 PDF"
        onClick={() => void handleExportPdf()}
      />
      <ToolbarDropdownItem
        icon={<FileCode2 size={14} />}
        label="导出 HTML"
        onClick={() => void handleExportHtml()}
      />
    </ToolbarDropdown>
  );
}