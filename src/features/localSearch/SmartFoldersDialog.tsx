// NoteBoard 智能文件夹：把「保存的搜索（查询 + 过滤条件）」当成可一键重放的文件夹
//
// 来源：localSearch/savedSearchQueries 的保存搜索（本地搜索面板里保存的）。
// 点击一条 → 打开本地搜索结果并套用其查询与过滤条件。

import { useEffect, useState } from 'react';
import { FolderSearch, X, Trash2, Pin, Play } from 'lucide-react';
import { loadSavedSearches, removeSavedSearch, togglePinSavedSearch, type SavedSearch } from './savedSearchQueries';
import { useSmartFoldersStore } from './smartFoldersStore';
import { useLocalSearchStore } from './localSearchStore';

function summarizeFilters(f: SavedSearch['filters']): string {
  const parts: string[] = [];
  if (f.kind !== 'all') parts.push(f.kind === 'markdown' ? 'Markdown' : f.kind === 'code' ? '代码' : f.kind === 'image' ? '图片' : '其他');
  if (f.days > 0) parts.push(`近 ${f.days} 天`);
  if (f.dir) parts.push(f.dir.split(/[\\/]/).pop() || f.dir);
  return parts.join(' · ') || '无过滤条件';
}

export function SmartFoldersDialog() {
  const open = useSmartFoldersStore((s) => s.open);
  const setOpen = useSmartFoldersStore((s) => s.setOpen);
  const [saved, setSaved] = useState<SavedSearch[]>([]);

  useEffect(() => {
    if (!open) return;
    setSaved(loadSavedSearches());
  }, [open]);

  if (!open) return null;

  const apply = (item: SavedSearch) => {
    const store = useLocalSearchStore.getState();
    store.setQuery(item.query);
    store.setPendingFilters(item.filters);
    store.setOpen(true);
    setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-label="智能文件夹"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 16, 18, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9150,
      }}
    >
      <div
        style={{
          width: 'min(480px, 92vw)',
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
            <FolderSearch size={15} color="var(--accent-strong)" />
            智能文件夹
          </span>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setOpen(false)} aria-label="关闭" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, padding: 0 }}>
            <X size={14} />
          </button>
        </div>

        <div style={{ padding: '10px 16px 14px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {saved.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)', lineHeight: 1.7 }}>
              还没有智能文件夹。
              <br />
              在「本地文件搜索」里设好查询与过滤条件后点「保存」，就会出现在这里，可一键重放。
            </div>
          ) : (
            saved.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--editor-border)',
                  background: 'var(--editor-bg)',
                }}
              >
                <button
                  type="button"
                  onClick={() => apply(item)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    border: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                    textAlign: 'left',
                    padding: 0,
                  }}
                >
                  <span style={{ fontSize: 13, color: 'var(--editor-text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Play size={10} />
                    {item.query || '（空查询）'}
                    {item.pinned && <Pin size={10} color="var(--accent-strong)" />}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{summarizeFilters(item.filters)}</span>
                </button>
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  aria-label={item.pinned ? '取消固定' : '固定为智能文件夹'}
                  title={item.pinned ? '取消固定' : '固定为智能文件夹'}
                  onClick={() => setSaved(togglePinSavedSearch(item.id))}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, padding: 0 }}
                >
                  <Pin size={11} />
                </button>
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  aria-label="删除智能文件夹"
                  title="删除（只删文件夹定义，不删命中的笔记）"
                  onClick={() => setSaved(removeSavedSearch(item.id))}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, padding: 0 }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))
          )}
          <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', marginTop: 4 }}>
            删除智能文件夹不会删除任何笔记，只删掉这条保存的搜索。
          </div>
        </div>
      </div>
    </div>
  );
}