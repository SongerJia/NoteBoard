// 标签管理弹窗：标签增删改 + 给已打开文档打标签

import { useEffect, useState } from 'react';
import { Tag, Plus, Trash2, Check } from 'lucide-react';
import { useTagsStore } from './tagsStore';
import { useWindowStore } from '../../stores/windowStore';

const SWATCHES = ['#3b82f6', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#6b7280'];

export function TagManagerModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tags = useTagsStore((s) => s.tags);
  const docTags = useTagsStore((s) => s.docTags);
  const addTag = useTagsStore((s) => s.addTag);
  const updateTag = useTagsStore((s) => s.updateTag);
  const removeTag = useTagsStore((s) => s.removeTag);
  const mergeTags = useTagsStore((s) => s.mergeTags);
  const setDocTags = useTagsStore((s) => s.setDocTags);

  const tabs = useWindowStore((s) => s.tabs);
  const activeKey = useWindowStore((s) => s.activeKey);

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(SWATCHES[0]);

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

  const openDocs = tabs.filter((tab) => tab.path);

  return (
    <div
      role="dialog"
      aria-label="标签管理"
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
          maxHeight: '80vh',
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
            <Tag size={15} color="var(--accent-strong)" />
            标签管理
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="nb-btn nb-btn-soft"
              onClick={() => {
                useTagsStore.getState().setManagerOpen(false);
                useTagsStore.getState().setBrowseOpen(true);
              }}
              style={{ fontSize: 12 }}
            >
              浏览文档
            </button>
            <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
              关闭
            </button>
          </div>
        </div>

        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          {tags.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有标签，下面创建一个。</div>
          )}

          {tags.map((tag) => (
            <div
              key={tag.id}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', borderRadius: 'var(--radius-sm)', background: 'var(--editor-bg)' }}
            >
              <span style={{ width: 12, height: 12, borderRadius: 3, background: tag.color, flexShrink: 0 }} />
              <input
                value={tag.name}
                title="直接修改即可重命名"
                onChange={(e) => updateTag(tag.id, { name: e.target.value })}
                style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 8px', fontSize: 13, background: 'var(--editor-surface)', color: 'var(--editor-text)' }}
              />
              {tags.length > 1 && (
                <select
                  aria-label={`把「${tag.name}」合并到其他标签`}
                  title="合并：把该标签的文档归属转移到目标标签后删除自身"
                  defaultValue=""
                  onChange={(e) => {
                    const target = e.target.value;
                    if (target) mergeTags(tag.id, target);
                    e.currentTarget.value = '';
                  }}
                  style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '3px 6px', fontSize: 11, background: 'var(--editor-surface)', color: 'var(--editor-text-muted)' }}
                >
                  <option value="">合并到…</option>
                  {tags
                    .filter((other) => other.id !== tag.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.name}
                      </option>
                    ))}
                </select>
              )}
              <button
                type="button"
                className="nb-btn nb-btn-soft"
                onClick={() => removeTag(tag.id)}
                style={{ fontSize: 11 }}
                title="删除标签（文档上的该标签会一并移除）"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="新标签名称"
              style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '5px 8px', fontSize: 13, background: 'var(--editor-surface)', color: 'var(--editor-text)' }}
            />
            <div style={{ display: 'flex', gap: 4 }}>
              {SWATCHES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 4,
                    border: newColor === color ? '2px solid var(--accent-strong)' : '2px solid transparent',
                    background: color,
                    cursor: 'pointer',
                  }}
                  aria-label={`选择颜色 ${color}`}
                />
              ))}
            </div>
            <button
              type="button"
              className="nb-btn nb-btn-secondary"
              onClick={() => {
                if (!newName.trim()) return;
                addTag(newName, newColor);
                setNewName('');
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Plus size={13} />
              添加
            </button>
          </div>

          {openDocs.length > 0 && (
            <>
              <div style={{ marginTop: 6, fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>文档标签</div>
              {openDocs.map((tab) => {
                const path = tab.path!;
                const current = docTags[path] ?? [];
                return (
                  <div
                    key={tab.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--editor-bg)',
                      border: tab.key === activeKey ? '1px solid var(--accent-strong)' : '1px solid var(--editor-border)',
                    }}
                  >
                    <span style={{ fontSize: 12, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.displayName}</span>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {tags.map((tag) => {
                        const checked = current.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => {
                              const next = checked ? current.filter((id) => id !== tag.id) : [...current, tag.id];
                              setDocTags(path, next);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              padding: '2px 8px',
                              borderRadius: 999,
                              border: `1px solid ${tag.color}`,
                              background: checked ? tag.color : 'transparent',
                              color: checked ? '#fff' : 'var(--editor-text)',
                              cursor: 'pointer',
                            }}
                          >
                            {checked && <Check size={10} />}
                            {tag.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
