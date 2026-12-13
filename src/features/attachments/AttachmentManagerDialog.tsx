// 附件占用与清理：扫描图片大小、找出未被引用的孤儿附件，删除走回收站
//
// 说明：孤儿判定为「保守」口径——链接目标、HTML src、wiki 嵌入、文本中出现的图片文件名都算引用，
// 宁可少报也不误删；删除仍会二次确认并进回收站。

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FolderSearch, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import * as ipc from '../../core/ipc/commands';
import type { AttachmentItem, AttachmentScanResult } from '../../core/ipc/types';
import { useExplorerStore } from '../explorer/explorerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { confirmDanger } from '../explorer/confirmDanger';
import { showToast } from '../../stores/toastStore';

export function formatBytes(size: number): string {
  if (!size) return '0 B';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(2)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function AttachmentManagerDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const root = useExplorerStore((s) => s.root);
  const imageStorageMode = useSettingsStore((s) => s.settings.file.imageStorageMode);
  const imageGlobalRoot = useSettingsStore((s) => s.settings.file.imageGlobalRoot);

  const [result, setResult] = useState<AttachmentScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const extraDirs = useMemo(() => {
    if (imageStorageMode === 'global' && imageGlobalRoot) return [imageGlobalRoot];
    return [];
  }, [imageStorageMode, imageGlobalRoot]);

  const runScan = useCallback(async () => {
    if (!root) {
      setResult(null);
      return;
    }
    setScanning(true);
    setError(null);
    try {
      const scanned = await ipc.scanAttachments(root, extraDirs);
      setResult(scanned);
    } catch (scanError) {
      console.error('附件扫描失败:', scanError);
      setError(scanError instanceof Error ? scanError.message : String(scanError));
    } finally {
      setScanning(false);
    }
  }, [root, extraDirs]);

  // 打开时自动扫描；根目录或图片目录设置变化时重扫
  useEffect(() => {
    if (!isOpen) return;
    void runScan();
  }, [isOpen, runScan]);

  // 焦点可能在弹窗外的入口（命令面板）打开，补全局 Esc
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const deleteItems = useCallback(
    async (items: AttachmentItem[]) => {
      if (items.length === 0) return;
      const ok = await confirmDanger(
        items.length === 1
          ? `将把「${items[0].name}」移到回收站，确定继续？`
          : `将把 ${items.length} 个孤儿附件移到回收站，确定继续？`,
      );
      if (!ok) return;
      setDeleting(true);
      let failed = 0;
      for (const item of items) {
        try {
          await ipc.moveToTrash(item.path);
        } catch (deleteError) {
          failed += 1;
          console.error('删除附件失败:', item.path, deleteError);
        }
      }
      setDeleting(false);
      showToast(
        failed > 0 ? `已删除 ${items.length - failed} 个，${failed} 个失败` : `已删除 ${items.length} 个附件`,
        failed > 0 ? 'warning' : 'success',
      );
      void runScan();
    },
    [runScan],
  );

  if (!isOpen) return null;

  const orphanItems = result?.orphans ?? [];
  const topItems = result?.top.slice(0, 12) ?? [];

  const summaryCard = (label: string, value: string, hint?: string) => (
    <div
      style={{
        flex: '1 1 140px',
        minWidth: 140,
        padding: '10px 12px',
        borderRadius: 'var(--radius-sm)',
        border: '1px solid var(--editor-border)',
        background: 'var(--editor-bg)',
      }}
    >
      <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--editor-text)' }}>{value}</div>
      {hint && <div style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>{hint}</div>}
    </div>
  );

  return (
    <div
      role="dialog"
      aria-label="附件占用与清理"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 16, 18, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9100,
      }}
    >
      <div
        style={{
          width: 'min(720px, 94vw)',
          maxHeight: '82vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--editor-surface)',
          border: '1px solid var(--editor-border)',
          borderRadius: 'var(--radius-md)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <HardDrive size={15} color="var(--accent-strong)" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text)' }}>附件占用与清理</div>
            <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {root ?? '尚未打开文件夹'}
              {extraDirs.length > 0 ? ` · 含统一图片目录 ${extraDirs[0]}` : ''}
            </div>
          </div>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => void runScan()} disabled={scanning || !root} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <RefreshCw size={12} />
            {scanning ? '扫描中…' : '重新扫描'}
          </button>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
            关闭
          </button>
        </div>

        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
          {!root && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>请先在左侧打开一个文件夹，再扫描附件占用。</div>
          )}

          {root && error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--danger-600, #dc2626)' }}>
              <AlertTriangle size={13} />
              扫描失败：{error}
            </div>
          )}

          {root && result && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {summaryCard('图片总占用', formatBytes(result.total_size), `${result.total_count} 个文件`)}
                {summaryCard('孤儿占用', formatBytes(result.orphan_size), `${result.orphan_count} 个未被引用`)}
              {summaryCard('已扫描引用文件', `${result.scanned_markdown} 个`, 'Markdown / 表格 / 网页等')}
              </div>

              {result.scanned_markdown === 0 && (
                <div style={{ fontSize: 11, color: 'var(--warning-600, #92400e)' }}>
                  工作区里没有可读取的引用文件（Markdown / 表格 / 网页等），孤儿判定可能不准，请先确认目录是否正确。
                </div>
              )}

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>
                    孤儿附件（{result.orphan_count}）
                  </span>
                  <button
                    type="button"
                    className="nb-btn nb-btn-soft"
                    disabled={deleting || orphanItems.length === 0}
                    onClick={() => void deleteItems(orphanItems)}
                    style={{ fontSize: 11, color: 'var(--danger-600, #dc2626)' }}
                  >
                    清理全部孤儿
                  </button>
                </div>
                {orphanItems.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有发现孤儿附件。</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto' }}>
                    {orphanItems.map((item) => (
                      <div
                        key={item.path}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 4,
                          background: 'var(--editor-bg)',
                          border: '1px solid var(--editor-border)',
                        }}
                      >
                        <span title={item.path} style={{ flex: 1, minWidth: 0, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.name}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', flexShrink: 0 }}>{formatBytes(item.size)}</span>
                        <button
                          type="button"
                          className="nb-btn nb-btn-soft"
                          disabled={deleting}
                          onClick={() => void deleteItems([item])}
                          aria-label={`删除 ${item.name}`}
                          style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                        >
                          <Trash2 size={11} />
                          删除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)', marginBottom: 6 }}>
                  最大的附件
                </div>
                {topItems.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有找到图片附件。</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {topItems.map((item) => (
                      <div key={item.path} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', fontSize: 12 }}>
                        <span title={item.path} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.name}
                        </span>
                        <span style={{ color: 'var(--editor-text-muted)', flexShrink: 0 }}>{formatBytes(item.size)}</span>
                        <button
                          type="button"
                          className="nb-btn nb-btn-soft"
                          onClick={() => void ipc.revealInExplorer(item.path)}
                          aria-label={`在资源管理器中显示 ${item.name}`}
                          style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                        >
                          <FolderSearch size={11} />
                          定位
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ fontSize: 10, color: 'var(--editor-text-muted)', lineHeight: 1.5 }}>
                判定口径：Markdown 链接、HTML img、wiki 嵌入，以及正文/表格长文本/网页/绘图里出现的图片文件名都算被引用；删除会进回收站，可从回收站恢复。
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
