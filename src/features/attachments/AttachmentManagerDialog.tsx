// 附件占用与清理：扫描图片大小，区分「已引用 / 孤儿」，并查看引用位置
//
// 说明：孤儿判定为「保守」口径——链接目标、HTML src、wiki 嵌入、文本中出现的图片文件名都算引用，
// 宁可少报也不误删；删除仍会二次确认并进回收站。
// 引用位置来自 Rust 按行扫描，最多每条附件 10 处；点击可打开引用文件并尝试定位。

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderSearch,
  History,
  HardDrive,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import * as ipc from '../../core/ipc/commands';
import type { AttachmentItem, AttachmentReference, AttachmentScanResult } from '../../core/ipc/types';
import { useExplorerStore } from '../explorer/explorerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { confirmDanger } from '../explorer/confirmDanger';
import { showToast } from '../../stores/toastStore';
import { openDocument } from '../editor-code/orchestration/openDocument';
import { revealDocTask } from '../tasks/revealDocTask';
import {
  listAttachmentVersions,
  restoreAttachmentVersion,
  snapshotAttachment,
  type AttachmentVersion,
} from './attachmentVersions';

type Filter = 'all' | 'referenced' | 'orphan' | 'missing';
// 引用位置过滤：全部 / 只看结构化链接 / 只看文本提及
type RefKindFilter = 'all' | 'link' | 'text';

const REF_KIND_LABEL: Record<string, string> = {
  link: '链接',
  html: 'HTML',
  wiki: '嵌入',
  text: '文本提及',
};

export function formatBytes(size: number): string {
  if (!size) return '0 B';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(2)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 展示用相对路径；不在工作区内时保留绝对路径 */
function displayPath(file: string, root: string | null): string {
  const normalized = file.replace(/\\/g, '/');
  if (!root) return normalized;
  const base = root.replace(/\\/g, '/').replace(/\/$/, '') + '/';
  return normalized.startsWith(base) ? normalized.slice(base.length) : normalized;
}

export function AttachmentManagerDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const root = useExplorerStore((s) => s.root);
  const imageStorageMode = useSettingsStore((s) => s.settings.file.imageStorageMode);
  const imageGlobalRoot = useSettingsStore((s) => s.settings.file.imageGlobalRoot);

  const [result, setResult] = useState<AttachmentScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [refKindFilter, setRefKindFilter] = useState<RefKindFilter>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // 附件版本：当前展开版本列表的附件路径与版本记录
  const [versionPath, setVersionPath] = useState<string | null>(null);
  const [versions, setVersions] = useState<AttachmentVersion[]>([]);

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
    setFilter('all');
    setRefKindFilter('all');
    setExpanded(new Set());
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

  const openReference = useCallback(async (name: string, reference: AttachmentReference) => {
    const outcome = await openDocument(reference.file);
    if (outcome === 'failed') {
      showToast(`无法打开引用文件：${reference.file}`, 'error', 5000);
      return;
    }
    // 编辑器可能还在懒加载；与任务定位一致，失败后补一次重试
    const revealed = revealDocTask(reference.file, reference.line, name);
    if (!revealed) {
      window.setTimeout(() => revealDocTask(reference.file, reference.line, name), 320);
      showToast(`已打开第 ${reference.line} 行附近的引用文件`, 'info', 2500);
    }
  }, []);

  const toggleExpanded = useCallback((path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  // 附件版本：展开/收起某附件的版本列表
  const toggleVersions = useCallback((path: string) => {
    setVersionPath((current) => {
      if (current === path) return null;
      setVersions(listAttachmentVersions(path));
      return path;
    });
  }, []);
  const handleSnapshotAttachment = async (path: string) => {
    try {
      await snapshotAttachment(path);
      setVersions(listAttachmentVersions(path));
      showToast('已存档当前版本', 'success');
    } catch (e) {
      showToast('存档失败：' + (e instanceof Error ? e.message : String(e)), 'error');
    }
  };
  const handleRestoreAttachment = async (path: string, versionId: string) => {
    const ok = await restoreAttachmentVersion(path, versionId);
    if (ok) {
      setVersions(listAttachmentVersions(path));
      showToast('已恢复该版本（恢复前当前版本已自动另存）', 'success');
    } else {
      showToast('恢复版本失败', 'error');
    }
  };

  if (!isOpen) return null;

  const allItems = result?.items ?? [];
  const orphanItems = result?.orphans ?? [];
  const missingItems = result?.missing ?? [];
  const visibleItems =
    filter === 'orphan'
      ? orphanItems
      : filter === 'referenced'
        ? allItems.filter((item) => item.referenced)
        : allItems;
  const truncated = (filter === 'all' || filter === 'referenced') && (result?.total_count ?? 0) > allItems.length;

  const summaryCard = (label: string, value: string, hint?: string) => (
    <div
      style={{
        flex: '1 1 130px',
        minWidth: 130,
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

  const filterButton = (value: Filter, label: string, count: number) => {
    const active = filter === value;
    return (
      <button
        key={value}
        type="button"
        className={active ? 'nb-btn nb-btn-primary' : 'nb-btn nb-btn-soft'}
        onClick={() => setFilter(value)}
        style={{ fontSize: 11, padding: '3px 10px' }}
      >
        {label} {count}
      </button>
    );
  };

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
          width: 'min(760px, 94vw)',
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
                {summaryCard('已引用', `${result.referenced_count} 个`, formatBytes(result.referenced_size))}
                {summaryCard('孤儿占用', formatBytes(result.orphan_size), `${result.orphan_count} 个未被引用`)}
                {summaryCard('缺失引用', `${result.missing_count} 处`, '引用了但文件不存在')}
                {summaryCard('已扫描引用文件', `${result.scanned_markdown} 个`, 'Markdown / 表格 / 网页等')}
              </div>

              {result.scanned_markdown === 0 && (
                <div style={{ fontSize: 11, color: 'var(--warning-600, #92400e)' }}>
                  工作区里没有可读取的引用文件（Markdown / 表格 / 网页等），孤儿判定可能不准，请先确认目录是否正确。
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {filterButton('all', '全部', result.total_count)}
                {filterButton('referenced', '已引用', result.referenced_count)}
                {filterButton('orphan', '孤儿', result.orphan_count)}
                {filterButton('missing', '缺失引用', result.missing_count)}
                <span style={{ flex: 1 }} />
                {filter === 'orphan' && (
                  <button
                    type="button"
                    className="nb-btn nb-btn-soft"
                    disabled={deleting || orphanItems.length === 0}
                    onClick={() => void deleteItems(orphanItems)}
                    style={{ fontSize: 11, color: 'var(--danger-600, #dc2626)' }}
                  >
                    清理全部孤儿
                  </button>
                )}
              </div>

              {filter === 'missing' ? (
                missingItems.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有发现缺失引用。</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 340, overflowY: 'auto' }}>
                    {missingItems.map((missing) => (
                      <button
                        key={`${missing.file}:${missing.line}:${missing.name}:${missing.kind}`}
                        type="button"
                        onClick={() => void openReference(missing.name, missing)}
                        title={missing.file}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 8px',
                          borderRadius: 4,
                          background: 'var(--editor-bg)',
                          border: '1px solid var(--editor-border)',
                          textAlign: 'left',
                          cursor: 'pointer',
                          fontSize: 12,
                          color: 'var(--editor-text-secondary)',
                        }}
                      >
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {missing.name}
                        </span>
                        <span style={{ flexShrink: 0, fontSize: 10, color: 'var(--editor-text-muted)' }}>
                          {REF_KIND_LABEL[missing.kind] ?? missing.kind}
                        </span>
                        <span style={{ flexShrink: 0, fontSize: 11, color: 'var(--editor-text-muted)' }}>
                          {displayPath(missing.file, root)} · 第 {missing.line} 行
                        </span>
                      </button>
                    ))}
                    {result.missing_count > missingItems.length && (
                      <div style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>
                        仅展示前 {missingItems.length} 处，共 {result.missing_count} 处
                      </div>
                    )}
                  </div>
                )
              ) : visibleItems.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>
                  {filter === 'orphan' ? '没有发现孤儿附件。' : filter === 'referenced' ? '没有发现已引用的附件。' : '没有找到图片附件。'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 340, overflowY: 'auto' }}>
                  {visibleItems.map((item) => {
                    const expandedItem = expanded.has(item.path);
                    const shownRefs = item.references.filter((reference) =>
                      refKindFilter === 'link' ? reference.kind !== 'text' : refKindFilter === 'text' ? reference.kind === 'text' : true,
                    );
                    return (
                      <div
                        key={item.path}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          borderRadius: 4,
                          background: 'var(--editor-bg)',
                          border: '1px solid var(--editor-border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px' }}>
                          <span
                            title={item.path}
                            style={{ flex: 1, minWidth: 0, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {item.name}
                          </span>
                          <span
                            style={{
                              flexShrink: 0,
                              fontSize: 10,
                              padding: '1px 6px',
                              borderRadius: 999,
                              color: item.referenced ? 'var(--accent-strong)' : 'var(--warning-600, #92400e)',
                              border: `1px solid ${item.referenced ? 'var(--accent-strong)' : 'var(--warning-600, #92400e)'}`,
                            }}
                          >
                            {item.referenced ? `已引用 ${item.reference_count}（链接 ${item.link_reference_count}）` : '孤儿'}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', flexShrink: 0 }}>{formatBytes(item.size)}</span>
                          {item.referenced && (
                            <button
                              type="button"
                              className="nb-btn nb-btn-soft"
                              onClick={() => toggleExpanded(item.path)}
                              aria-label={`查看 ${item.name} 的引用位置`}
                              style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 2 }}
                            >
                              {expandedItem ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                              引用位置
                            </button>
                          )}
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
                          <button
                            type="button"
                            className="nb-btn nb-btn-soft"
                            onClick={() => toggleVersions(item.path)}
                            aria-label={`查看 ${item.name} 的版本`}
                            title="附件版本：可存档当前版本并恢复旧版本"
                            style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                          >
                            <History size={11} />
                            版本
                          </button>
                          {!item.referenced && (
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
                          )}
                        </div>
                        {expandedItem && (
                          <div
                            style={{
                              borderTop: '1px dashed var(--editor-border)',
                              padding: '4px 8px 6px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginBottom: 2 }}>
                              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>引用方式</span>
                              {(['all', 'link', 'text'] as RefKindFilter[]).map((mode) => (
                                <button
                                  key={mode}
                                  type="button"
                                  className={refKindFilter === mode ? 'nb-btn nb-btn-primary' : 'nb-btn nb-btn-soft'}
                                  onClick={() => setRefKindFilter(mode)}
                                  style={{ fontSize: 10, padding: '1px 6px' }}
                                >
                                  {mode === 'all' ? '全部' : mode === 'link' ? '仅链接' : '仅文本'}
                                </button>
                              ))}
                              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>
                                {item.reference_count} 处
                                {item.reference_count !== item.link_reference_count ? `（文本提及 ${item.reference_count - item.link_reference_count}）` : ''}
                              </span>
                            </div>
                            {shownRefs.length === 0 ? (
                              <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>
                                {refKindFilter === 'all' ? '引用次数较多，位置列表已省略。' : '当前筛选下没有引用位置。'}
                              </div>
                            ) : (
                              shownRefs.map((reference) => (
                                <button
                                  key={`${reference.file}:${reference.line}:${reference.kind}`}
                                  type="button"
                                  onClick={() => void openReference(item.name, reference)}
                                  title={reference.file}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '2px 0',
                                    border: 'none',
                                    background: 'transparent',
                                    textAlign: 'left',
                                    cursor: 'pointer',
                                    fontSize: 11,
                                    color: 'var(--editor-text-secondary)',
                                  }}
                                >
                                  <span style={{ flexShrink: 0, color: 'var(--editor-text-muted)' }}>
                                    {REF_KIND_LABEL[reference.kind] ?? reference.kind}
                                  </span>
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {displayPath(reference.file, root)}
                                  </span>
                                  <span style={{ flexShrink: 0, color: 'var(--editor-text-muted)' }}>第 {reference.line} 行</span>
                                </button>
                              ))
                            )}
                            {item.reference_count > item.references.length && item.references.length > 0 && (
                              <div style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>
                                仅展示前 {item.references.length} 处，共 {item.reference_count} 处
                              </div>
                            )}
                          </div>
                        )}
                        {versionPath === item.path && (
                          <div
                            style={{
                              borderTop: '1px dashed var(--editor-border)',
                              padding: '4px 8px 6px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>版本（{versions.length}）</span>
                              <button
                                type="button"
                                className="nb-btn nb-btn-soft"
                                onClick={() => void handleSnapshotAttachment(item.path)}
                                style={{ fontSize: 11 }}
                              >
                                存档当前版本
                              </button>
                              <button type="button" className="nb-btn nb-btn-soft" onClick={() => setVersionPath(null)} style={{ fontSize: 11 }}>
                                收起
                              </button>
                            </div>
                            {versions.length === 0 ? (
                              <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>还没有存档版本</div>
                            ) : (
                              [...versions].reverse().map((v) => (
                                <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                                  <span style={{ color: 'var(--editor-text-muted)' }}>{new Date(v.at).toLocaleString()}</span>
                                  <span style={{ color: 'var(--editor-text-muted)' }}>{formatBytes(v.size)}</span>
                                  <button
                                    type="button"
                                    className="nb-btn nb-btn-soft"
                                    onClick={() => void handleRestoreAttachment(item.path, v.id)}
                                    style={{ fontSize: 11, marginLeft: 'auto' }}
                                  >
                                    恢复
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {truncated && (
                <div style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>
                  附件较多，列表仅显示最大的 {allItems.length} 个（共 {result.total_count} 个）。
                </div>
              )}

              <div style={{ fontSize: 10, color: 'var(--editor-text-muted)', lineHeight: 1.5 }}>
                判定口径：Markdown 链接、HTML img、wiki 嵌入，以及正文/表格长文本/网页/绘图里出现的图片文件名都算被引用；引用位置每条附件最多展示 10 处。「缺失引用」只统计链接 / HTML / 嵌入，正文里的文本提及时不计入。删除会进回收站，可从回收站恢复。
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
