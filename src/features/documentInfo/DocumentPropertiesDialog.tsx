// 文档属性：一眼看到当前文档的字数/编码/行尾/修改时间/标签/待办等只读信息
//
// 数据来源：windowStore（标签）、documentStore（元信息与内容镜像）、editor capabilities（实时统计）、
// tagsStore（标签）、docTasks（正文待办）。不写盘、不改变任何状态。

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Info, X, Copy, Plus, Trash2, Check, Pencil } from 'lucide-react';
import { useWindowStore } from '../../stores/windowStore';
import { useDocumentStore } from '../../stores/documentStore';
import { getEditorCapabilities } from '../../core/editor/editorRegistry';
import { useTagsStore } from '../tags/tagsStore';
import { styleFromColor, paletteFromName } from '../tags/tagColors';
import { extractDocTasks } from '../tasks/docTasks';
import { showToast } from '../../stores/toastStore';
import { writeDocument } from '../../core/ipc/commands';
import { reloadFromDisk } from '../external/externalChangeActions';
import { isValidPropKey, parseDocProperties, setFrontmatterProp } from '../properties/frontmatterProps';

function formatBytes(size: number): string {
  if (!size || size <= 0) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

function formatTime(ms: number): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return '—';
  }
}

const ENCODING_LABEL: Record<string, string> = { utf8: 'UTF-8', 'utf8-bom': 'UTF-8 BOM', gbk: 'GBK' };

export function DocumentPropertiesDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const activeKey = useWindowStore((s) => s.activeKey);
  const activeTab = useWindowStore((s) => (activeKey ? s.getTab(activeKey) : null));
  const doc = useDocumentStore((s) => (activeKey ? s.getDocument(activeKey) : undefined));
  const docs = useTagsStore((s) => s.docs);
  const tagColors = useTagsStore((s) => s.colors);

  // 命令面板/其他入口打开时焦点可能不在弹窗内，补全局 Esc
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

  const stats = useMemo(() => {
    if (!activeTab) return null;
    const caps = getEditorCapabilities(activeTab.key);
    const live = caps?.getContentStats?.();
    if (live) return live;
    const content = doc?.content ?? '';
    return { charCount: content.replace(/\s/g, '').length, lineCount: content.split('\n').length };
  }, [activeTab, doc?.content]);

  const docTaskCounts = useMemo(() => {
    if (!doc?.content || activeTab?.kind !== 'markdown') return null;
    const items = extractDocTasks(doc.content);
    return { open: items.filter((item) => !item.done).length, done: items.filter((item) => item.done).length };
  }, [doc?.content, activeTab?.kind]);

  const tagList = useMemo(() => {
    if (!activeTab?.path) return [];
    return docs[activeTab.path] ?? [];
  }, [activeTab?.path, docs]);

  // ── frontmatter 属性（可编辑） ──
  const props = useMemo(() => parseDocProperties(doc?.content ?? ''), [doc?.content]);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');

  /**
   * 写回 frontmatter 改动：先 flush 当前编辑内容取权威文本 → 写盘 → reloadFromDisk 同步内核。
   */
  const applyPropChange = async (key: string, value: string | null) => {
    if (!activeTab?.path) {
      showToast('文档尚未保存，无法写入属性', 'warning');
      return;
    }
    try {
      const caps = getEditorCapabilities(activeTab.key);
      const captured = caps ? await caps.flush('save') : null;
      const base = captured?.content ?? useDocumentStore.getState().getDocument(activeTab.key)?.content ?? '';
      const next = setFrontmatterProp(base, key, value);
      if (next === base) return;
      await writeDocument(activeTab.path, next, doc?.encoding ?? 'utf8', doc?.eol ?? 'lf');
      await reloadFromDisk(activeTab.path, { silent: true });
      showToast(value === null ? `已删除属性「${key}」` : `已保存属性「${key}」`, 'success');
    } catch (e) {
      console.error('保存 frontmatter 属性失败:', e);
      showToast('保存属性失败', 'error');
    }
  };

  const startEditProp = (key: string, value: string) => {
    setEditingKey(key);
    setEditValue(value);
  };
  const commitEditProp = async () => {
    if (editingKey === null) return;
    const key = editingKey;
    setEditingKey(null);
    await applyPropChange(key, editValue);
  };
  const commitNewProp = async () => {
    const k = newKey.trim();
    if (!isValidPropKey(k)) {
      showToast('属性名不能为空，且不能包含 : # 或换行', 'warning');
      return;
    }
    setAdding(false);
    const v = newValue;
    setNewKey('');
    setNewValue('');
    await applyPropChange(k, v);
  };

  if (!isOpen) return null;

  if (!activeTab) {
    return (
      <div
        role="dialog"
        aria-label="文档属性"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 16, 18, 0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9100,
        }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div style={{ background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', borderRadius: 8, padding: '18px 20px', fontSize: 13, color: 'var(--editor-text)' }}>
          没有打开的文档
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ marginLeft: 12, fontSize: 12 }}>
            关闭
          </button>
        </div>
      </div>
    );
  }

  const rows: Array<{ label: string; value: ReactNode; mono?: boolean }> = [
    { label: '文件名', value: activeTab.displayName },
    { label: '路径', value: activeTab.path ?? '未命名（未保存）', mono: true },
    { label: '类型', value: `${activeTab.kind}${doc?.language ? ` · ${doc.language}` : ''}` },
    {
      label: '视图模式',
      value: activeTab.kind === 'markdown' ? (activeTab.viewMode === 'source' ? '源码' : '可视化') : '—',
    },
    {
      label: '统计',
      value: stats ? `${stats.charCount.toLocaleString()} 字 · ${stats.lineCount.toLocaleString()} 行` : '—',
    },
    { label: '编码', value: doc ? ENCODING_LABEL[doc.encoding] ?? doc.encoding : '—' },
    { label: '行尾符', value: doc?.eol === 'crlf' ? 'CRLF' : doc?.eol === 'lf' ? 'LF' : '—' },
    { label: '文件大小', value: doc ? formatBytes(doc.size) : '—' },
    { label: '修改时间', value: formatTime(doc?.mtime ?? 0) },
    { label: '状态', value: `${doc?.readonly ? '只读 · ' : ''}${doc?.isDirty ? '未保存' : '已保存'}` },
  ];

  return (
    <div
      role="dialog"
      aria-label="文档属性"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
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
          width: 'min(560px, 92vw)',
          maxHeight: '76vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--editor-surface)',
          border: '1px solid var(--editor-border)',
          borderRadius: 'var(--radius-md)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Info size={15} color="var(--accent-strong)" />
            文档属性
          </span>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
            关闭
          </button>
        </div>

        <div style={{ padding: '10px 16px 14px', display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
          {rows.map((row) => (
            <div key={row.label} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '4px 0', borderBottom: '1px dashed var(--editor-border)' }}>
              <span style={{ width: 76, flexShrink: 0, fontSize: 12, color: 'var(--editor-text-muted)' }}>{row.label}</span>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 12,
                  color: 'var(--editor-text)',
                  wordBreak: 'break-all',
                  fontFamily: row.mono ? 'var(--font-mono, ui-monospace)' : undefined,
                  userSelect: 'text',
                }}
              >
                {row.value}
              </span>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '4px 0', borderBottom: '1px dashed var(--editor-border)' }}>
            <span style={{ width: 76, flexShrink: 0, fontSize: 12, color: 'var(--editor-text-muted)' }}>标签</span>
            <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {tagList.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>未打标签</span>
              ) : (
                tagList.map((name) => (
                  <span
                    key={name}
                    style={{ ...styleFromColor(tagColors[name.toLowerCase()] ?? paletteFromName(name)), display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, padding: '1px 8px', borderRadius: 999, border: '1px solid' }}
                  >
                    {name}
                  </span>
                ))
              )}
            </div>
          </div>

          {/* frontmatter 属性（可编辑）：键值展示 + 行内编辑 + 删除 + 新增 */}
          {activeTab.kind === 'markdown' && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '4px 0', borderBottom: '1px dashed var(--editor-border)' }}>
              <span style={{ width: 76, flexShrink: 0, fontSize: 12, color: 'var(--editor-text-muted)' }}>属性</span>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {props.length === 0 && !adding && (
                  <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>暂无 frontmatter 属性</span>
                )}
                {props.map((prop) => (
                  <div key={prop.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <span style={{ color: 'var(--editor-text-muted)', flexShrink: 0 }}>{prop.key}</span>
                    {editingKey === prop.key ? (
                      <>
                        <input
                          autoFocus
                          aria-label={`编辑属性 ${prop.key}`}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitEditProp();
                            else if (e.key === 'Escape') setEditingKey(null);
                          }}
                          style={{ flex: 1, minWidth: 0, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '2px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                        />
                        <button type="button" className="nb-btn nb-btn-soft" aria-label="保存属性" onClick={() => void commitEditProp()} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0 }}><Check size={11} /></button>
                        <button type="button" className="nb-btn nb-btn-soft" aria-label="取消编辑属性" onClick={() => setEditingKey(null)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0 }}><X size={11} /></button>
                      </>
                    ) : (
                      <>
                        <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-all', color: 'var(--editor-text)', userSelect: 'text' }}>{prop.value}</span>
                        <button type="button" className="nb-btn nb-btn-soft" aria-label={`编辑属性 ${prop.key}`} title="编辑" onClick={() => startEditProp(prop.key, prop.value)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0 }}><Pencil size={11} /></button>
                        <button type="button" className="nb-btn nb-btn-soft" aria-label={`删除属性 ${prop.key}`} title="删除属性" onClick={() => void applyPropChange(prop.key, null)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0 }}><Trash2 size={11} /></button>
                      </>
                    )}
                  </div>
                ))}
                {adding ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      autoFocus
                      aria-label="新属性名"
                      placeholder="属性名"
                      value={newKey}
                      onChange={(e) => setNewKey(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void commitNewProp(); else if (e.key === 'Escape') setAdding(false); }}
                      style={{ width: 90, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '2px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                    />
                    <input
                      aria-label="新属性值"
                      placeholder="值"
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void commitNewProp(); else if (e.key === 'Escape') setAdding(false); }}
                      style={{ flex: 1, minWidth: 0, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '2px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                    />
                    <button type="button" className="nb-btn nb-btn-soft" aria-label="保存新属性" onClick={() => void commitNewProp()} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0 }}><Check size={11} /></button>
                    <button type="button" className="nb-btn nb-btn-soft" aria-label="取消新增属性" onClick={() => setAdding(false)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0 }}><X size={11} /></button>
                  </div>
                ) : (
                  <button type="button" className="nb-btn nb-btn-soft" onClick={() => setAdding(true)} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, padding: '2px 8px' }}>
                    <Plus size={11} />
                    添加属性
                  </button>
                )}
              </div>
            </div>
          )}

          {docTaskCounts && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '4px 0' }}>
              <span style={{ width: 76, flexShrink: 0, fontSize: 12, color: 'var(--editor-text-muted)' }}>正文待办</span>
              <span style={{ flex: 1, fontSize: 12, color: 'var(--editor-text)' }}>
                未完成 {docTaskCounts.open} 项 · 已完成 {docTaskCounts.done} 项
              </span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 8 }}>
            <button
              type="button"
              className="nb-btn nb-btn-soft"
              onClick={() => {
                if (!activeTab.path) return;
                void navigator.clipboard.writeText(activeTab.path).then(
                  () => showToast('已复制路径', 'success'),
                  () => showToast('复制失败', 'warning'),
                );
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Copy size={12} />
              复制路径
            </button>
            <button type="button" className="nb-btn nb-btn-secondary" onClick={onClose} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
              <X size={12} />
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}