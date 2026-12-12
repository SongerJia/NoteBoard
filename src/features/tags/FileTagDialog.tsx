// 给单个文件打标签的弹窗（资源管理器右键「标签…」）
//
// 设计意图：标签归属原本只能从「标签管理」里对已打开文档操作，主流程割裂。
// 这里让用户在任何文件上右键就能直接勾选/取消标签，并提供新建入口。

import { useEffect, useMemo, useState } from 'react';
import { Tag, Plus, Check, X } from 'lucide-react';
import { useTagsStore } from './tagsStore';

const DEFAULT_COLORS = ['#3b82f6', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

export function FileTagDialog({ isOpen, path, fileName, onClose }: {
  isOpen: boolean;
  path: string;
  fileName: string;
  onClose: () => void;
}) {
  const tags = useTagsStore((s) => s.tags);
  const docTags = useTagsStore((s) => s.docTags);
  const setDocTags = useTagsStore((s) => s.setDocTags);
  const addTag = useTagsStore((s) => s.addTag);

  const [newName, setNewName] = useState('');
  const current = useMemo(() => docTags[path] ?? [], [docTags, path]);

  // 命令面板等入口打开弹窗时焦点可能不在弹窗内，补全局 Esc 关闭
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

  if (!isOpen) return null;

  const toggle = (tagId: string) => {
    const next = current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId];
    setDocTags(path, next);
  };

  return (
    <div
      role="dialog"
      aria-label={`编辑标签：${fileName}`}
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
          width: 'min(440px, 92vw)',
          maxHeight: '70vh',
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
          <Tag size={15} color="var(--accent-strong)" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {fileName}
            </div>
            <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>勾选即可立即生效</div>
          </div>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} aria-label="关闭" style={{ fontSize: 12 }}>
            <X size={13} />
          </button>
        </div>

        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          {tags.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有标签，在下面新建一个。</div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {tags.map((tag) => {
              const checked = current.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggle(tag.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12,
                    padding: '3px 10px',
                    borderRadius: 999,
                    border: `1px solid ${tag.color}`,
                    background: checked ? tag.color : 'transparent',
                    color: checked ? '#fff' : 'var(--editor-text)',
                    cursor: 'pointer',
                  }}
                >
                  {checked && <Check size={11} />}
                  {tag.name}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !newName.trim()) return;
                const tag = addTag(newName, DEFAULT_COLORS[tags.length % DEFAULT_COLORS.length]);
                setDocTags(path, [...current, tag.id]);
                setNewName('');
              }}
              placeholder="新建标签…"
              style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '5px 8px', fontSize: 13, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            />
            <button
              type="button"
              className="nb-btn nb-btn-secondary"
              onClick={() => {
                if (!newName.trim()) return;
                const tag = addTag(newName, DEFAULT_COLORS[tags.length % DEFAULT_COLORS.length]);
                setDocTags(path, [...current, tag.id]);
                setNewName('');
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Plus size={13} />
              新建并勾选
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}