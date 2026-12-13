// 给文件打标签的弹窗：支持单个文件（资源管理器右键）与批量（多选后点「标签…」）
//
// 批量语义：勾选 = 应用到全部选中文件；若全部已带该标签则整体移除。
// 标签归属仍是本地元数据（docTags），只读/共享文件也可标注。

import { useEffect, useMemo, useState } from 'react';
import { Tag, Plus, Check, X } from 'lucide-react';
import { useTagsStore } from './tagsStore';

const DEFAULT_COLORS = ['#3b82f6', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

export function FileTagDialog({ isOpen, path, fileName, paths, onClose }: {
  isOpen: boolean;
  /** 单文件模式：文件路径与显示名 */
  path?: string;
  fileName?: string;
  /** 批量模式：多个文件路径（优先于 path） */
  paths?: string[];
  onClose: () => void;
}) {
  const tags = useTagsStore((s) => s.tags);
  const docTags = useTagsStore((s) => s.docTags);
  const setDocTags = useTagsStore((s) => s.setDocTags);
  const addTag = useTagsStore((s) => s.addTag);

  const [newName, setNewName] = useState('');

  const targetPaths = useMemo(() => {
    if (paths && paths.length > 0) return paths;
    return path ? [path] : [];
  }, [paths, path]);
  const isBulk = targetPaths.length > 1;
  const title = isBulk ? `${targetPaths.length} 个文件` : (fileName ?? targetPaths[0] ?? '');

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

  const allHave = (tagId: string) => targetPaths.length > 0 && targetPaths.every((p) => (docTags[p] ?? []).includes(tagId));
  const someHave = (tagId: string) => targetPaths.some((p) => (docTags[p] ?? []).includes(tagId));

  const applyToAll = (tagId: string, add: boolean) => {
    for (const target of targetPaths) {
      const current = docTags[target] ?? [];
      const next = add
        ? Array.from(new Set([...current, tagId]))
        : current.filter((id) => id !== tagId);
      setDocTags(target, next);
    }
  };

  const toggle = (tagId: string) => {
    // 全部已带 → 整体移除；否则整体补上
    applyToAll(tagId, !allHave(tagId));
  };

  const createAndApply = () => {
    const name = newName.trim();
    if (!name) return;
    const tag = addTag(name, DEFAULT_COLORS[tags.length % DEFAULT_COLORS.length]);
    applyToAll(tag.id, true);
    setNewName('');
  };

  return (
    <div
      role="dialog"
      aria-label={`编辑标签：${title}`}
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
              {title}
            </div>
            <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>
              {isBulk ? '勾选将应用到全部选中文件' : '勾选即可立即生效'}
            </div>
          </div>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} aria-label="关闭" style={{ fontSize: 12 }}>
            <X size={13} />
          </button>
        </div>

        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          {targetPaths.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有可操作的文件</div>
          )}

          {tags.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有标签，在下面新建一个。</div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {tags.map((tag) => {
              const checked = allHave(tag.id);
              const partial = !checked && someHave(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggle(tag.id)}
                  title={checked ? '全部已带：点击移除' : partial ? '部分已带：点击补齐' : '点击添加到全部'}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12,
                    padding: '3px 10px',
                    borderRadius: 999,
                    border: `1px ${partial ? 'dashed' : 'solid'} ${tag.color}`,
                    background: checked ? tag.color : 'transparent',
                    color: checked ? '#fff' : 'var(--editor-text)',
                    cursor: 'pointer',
                  }}
                >
                  {checked ? <Check size={11} /> : partial ? <span style={{ width: 5, height: 5, borderRadius: '50%', background: tag.color }} /> : null}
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
                if (e.key === 'Enter') createAndApply();
              }}
              placeholder="新建标签…"
              style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '5px 8px', fontSize: 13, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            />
            <button
              type="button"
              className="nb-btn nb-btn-secondary"
              onClick={createAndApply}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Plus size={13} />
              {isBulk ? '新建并应用到全部' : '新建并勾选'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}