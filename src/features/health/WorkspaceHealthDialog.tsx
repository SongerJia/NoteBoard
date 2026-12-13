// 工作区健康检查：断链引用、重复附件、空文件、损坏 JSON、超长路径、超大文件
//
// 只读扫描；每项可定位。断链引用点击打开引用文件并尽量定位到行。

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FolderSearch, HardDrive, RefreshCw } from 'lucide-react';
import * as ipc from '../../core/ipc/commands';
import type { MissingReference, WorkspaceHealthResult } from '../../core/ipc/types';
import { useExplorerStore } from '../explorer/explorerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { showToast } from '../../stores/toastStore';
import { openDocument } from '../editor-code/orchestration/openDocument';
import { revealDocTask } from '../tasks/revealDocTask';
import { formatBytes } from '../attachments/AttachmentManagerDialog';

const REF_KIND_LABEL: Record<string, string> = {
  link: '链接',
  html: 'HTML',
  wiki: '嵌入',
  text: '文本提及',
};

function displayPath(file: string, root: string | null): string {
  const normalized = file.replace(/\\/g, '/');
  if (!root) return normalized;
  const base = root.replace(/\\/g, '/').replace(/\/$/, '') + '/';
  return normalized.startsWith(base) ? normalized.slice(base.length) : normalized;
}

export function WorkspaceHealthDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const root = useExplorerStore((s) => s.root);
  const imageStorageMode = useSettingsStore((s) => s.settings.file.imageStorageMode);
  const imageGlobalRoot = useSettingsStore((s) => s.settings.file.imageGlobalRoot);

  const [result, setResult] = useState<WorkspaceHealthResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const extraDirs = useMemo(() => {
    if (imageStorageMode === 'global' && imageGlobalRoot) return [imageGlobalRoot];
    return [];
  }, [imageStorageMode, imageGlobalRoot]);

  const runScan = useCallback(async () => {
    if (!root) {
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const scanned = await ipc.scanWorkspaceHealth(root, extraDirs);
      setResult(scanned);
    } catch (scanError) {
      console.error('健康检查失败:', scanError);
      setError(scanError instanceof Error ? scanError.message : String(scanError));
    } finally {
      setLoading(false);
    }
  }, [root, extraDirs]);

  useEffect(() => {
    if (!isOpen) return;
    void runScan();
  }, [isOpen, runScan]);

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

  const openMissing = useCallback(async (missing: MissingReference) => {
    const outcome = await openDocument(missing.file);
    if (outcome === 'failed') {
      showToast(`无法打开引用文件：${missing.file}`, 'error', 5000);
      return;
    }
    const revealed = revealDocTask(missing.file, missing.line, missing.name);
    if (!revealed) {
      window.setTimeout(() => revealDocTask(missing.file, missing.line, missing.name), 320);
      showToast(`已打开第 ${missing.line} 行附近的引用文件`, 'info', 2500);
    }
  }, []);

  if (!isOpen) return null;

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

  const section = (title: string, count: number, children: React.ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>
        {title}（{count}）
      </div>
      {children}
    </div>
  );

  const fileRow = (path: string, detail: string, onOpen?: () => void) => (
    <div
      key={path}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '4px 8px',
        borderRadius: 4,
        background: 'var(--editor-bg)',
        border: '1px solid var(--editor-border)',
        fontSize: 11,
      }}
    >
      <span
        title={path}
        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              font: 'inherit',
              color: 'var(--editor-text-secondary)',
              cursor: 'pointer',
              textAlign: 'left',
              maxWidth: '100%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {displayPath(path, root)}
          </button>
        ) : (
          displayPath(path, root)
        )}
      </span>
      <span style={{ flexShrink: 0, color: 'var(--editor-text-muted)' }}>{detail}</span>
      <button
        type="button"
        className="nb-btn nb-btn-soft"
        onClick={() => void ipc.revealInExplorer(path)}
        style={{ fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 2 }}
      >
        <FolderSearch size={10} />
        定位
      </button>
    </div>
  );

  const hasIssues =
    result &&
    (result.missing_count > 0 ||
      result.duplicate_group_count > 0 ||
      result.empty_count > 0 ||
      result.broken_json_count > 0 ||
      result.long_path_count > 0 ||
      result.large_count > 0);

  return (
    <div
      role="dialog"
      aria-label="工作区健康检查"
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
          width: 'min(780px, 94vw)',
          maxHeight: '84vh',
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
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text)' }}>工作区健康检查</div>
            <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {root ?? '尚未打开文件夹'}
            </div>
          </div>
          <button
            type="button"
            className="nb-btn nb-btn-soft"
            onClick={() => void runScan()}
            disabled={loading || !root}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
          >
            <RefreshCw size={12} />
            {loading ? '扫描中…' : '重新扫描'}
          </button>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
            关闭
          </button>
        </div>

        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
          {!root && <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>请先在左侧打开一个文件夹，再执行健康检查。</div>}

          {root && error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--danger-600, #dc2626)' }}>
              <AlertTriangle size={13} />
              扫描失败：{error}
            </div>
          )}

          {root && result && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {summaryCard('文件总数', `${result.total_files}`, '不含忽略目录')}
                {summaryCard('断链引用', `${result.missing_count} 处`, '引用了但文件不存在')}
                {summaryCard('重复文件', `${result.duplicate_group_count} 组`, `可释放 ${formatBytes(result.duplicate_wasted)}`)}
                {summaryCard('其他问题', `${result.empty_count + result.broken_json_count + result.long_path_count + result.large_count}`, '空文件 / 损坏 / 超长 / 超大')}
              </div>

              {!hasIssues && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--accent-strong)' }}>
                  <CheckCircle2 size={14} />
                  没有发现明显问题。
                </div>
              )}

              {result.missing_count > 0 &&
                section(
                  '断链引用',
                  result.missing_count,
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 180, overflowY: 'auto' }}>
                    {result.missing.map((missing) => (
                      <div key={`${missing.file}:${missing.line}:${missing.name}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderRadius: 4, background: 'var(--editor-bg)', border: '1px solid var(--editor-border)', fontSize: 11 }}>
                        <button
                          type="button"
                          onClick={() => void openMissing(missing)}
                          title={missing.file}
                          style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', padding: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer', color: 'var(--editor-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {displayPath(missing.file, root)} · 第 {missing.line} 行
                        </button>
                        <span style={{ flexShrink: 0, color: 'var(--editor-text-muted)' }}>
                          {missing.name}（{REF_KIND_LABEL[missing.kind] ?? missing.kind}）
                        </span>
                      </div>
                    ))}
                    {result.missing_count > result.missing.length && (
                      <div style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>仅展示前 {result.missing.length} 处</div>
                    )}
                  </div>,
                )}

              {result.duplicate_group_count > 0 &&
                section(
                  '重复文件',
                  result.duplicate_group_count,
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                    {result.duplicate_groups.map((group) => (
                      <div key={group.hash} style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 8px', background: 'var(--editor-bg)' }}>
                        <div style={{ fontSize: 10, color: 'var(--editor-text-muted)', marginBottom: 2 }}>
                          {group.files.length} 份 · 每份 {formatBytes(group.size)} · 可释放 {formatBytes(group.size * (group.files.length - 1))}
                        </div>
                        {group.files.map((file) => (
                          <div key={file} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                            <span title={file} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {displayPath(file, root)}
                            </span>
                            <button type="button" className="nb-btn nb-btn-soft" onClick={() => void ipc.revealInExplorer(file)} style={{ fontSize: 10 }}>
                              定位
                            </button>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>,
                )}

              {result.empty_count > 0 &&
                section('空文件', result.empty_count, <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 160, overflowY: 'auto' }}>{result.empty_files.map((file) => fileRow(file, '0 B'))}</div>)}

              {result.broken_json_count > 0 &&
                section(
                  '损坏的 JSON / 表格',
                  result.broken_json_count,
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 160, overflowY: 'auto' }}>
                    {result.broken_json.map((item) => fileRow(item.path, item.error))}
                  </div>,
                )}

              {result.long_path_count > 0 &&
                section(
                  '超长路径（>240 字符）',
                  result.long_path_count,
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 160, overflowY: 'auto' }}>
                    {result.long_paths.map((item) => fileRow(item.path, `${item.chars} 字符`))}
                  </div>,
                )}

              {result.large_count > 0 &&
                section(
                  '超大文件（>100 MB）',
                  result.large_count,
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 160, overflowY: 'auto' }}>
                    {result.large_files.map((item) => fileRow(item.path, formatBytes(item.size)))}
                  </div>,
                )}

              <div style={{ fontSize: 10, color: 'var(--editor-text-muted)', lineHeight: 1.5 }}>
                只读扫描，不会修改或删除任何文件；断链引用只统计链接 / HTML / 嵌入，正文文本提及不计入。列表均有上限，超出时只显示前部分。
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}