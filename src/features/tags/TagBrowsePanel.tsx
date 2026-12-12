// 按标签浏览：选中标签 → 列出该标签下的所有文档，点击即打开，可行内移除标签
// 数据源复用 tagsStore 的 docTags（文档路径 → 标签ID），无需扫描文件系统

import { useEffect, useMemo, useState } from 'react';
import { Tag as TagIcon, X, FileText } from 'lucide-react';
import { useTagsStore, type Tag } from './tagsStore';
import { useWindowStore } from '../../stores/windowStore';
import { openDocument } from '../editor-code/orchestration/openDocument';

/** 虚拟标签：列出已知但没有标签的文档 */
const UNTAGGED_ID = '__untagged__';

function splitNameDir(path: string): { name: string; dir: string } {
  const normalized = path.replace(/[\\/]/g, '/');
  const index = normalized.lastIndexOf('/');
  return {
    name: index >= 0 ? normalized.slice(index + 1) : normalized,
    dir: index >= 0 ? normalized.slice(0, index) : '',
  };
}

export function TagBrowsePanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tags = useTagsStore((s) => s.tags);
  const docTags = useTagsStore((s) => s.docTags);
  const setDocTags = useTagsStore((s) => s.setDocTags);
  const tabs = useWindowStore((s) => s.tabs);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [showDirs, setShowDirs] = useState(true);

  // 每个标签下的文档列表（仅含该标签），按文档名排序
  const docsByTag = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [path, tagIds] of Object.entries(docTags)) {
      for (const tagId of tagIds) {
        const list = map.get(tagId);
        if (list) list.push(path);
        else map.set(tagId, [path]);
      }
    }
    for (const list of map.values()) list.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    return map;
  }, [docTags]);

  const countByTag = useMemo(() => {
    const map = new Map<string, number>();
    for (const [tagId, list] of docsByTag) map.set(tagId, list.length);
    return map;
  }, [docsByTag]);

  // 「未打标签」：已知文档（本地标签记录 + 当前打开的标签页）里没有任何标签的
  const untaggedDocs = useMemo(() => {
    const known = new Set<string>(Object.keys(docTags));
    for (const tab of tabs) {
      if (tab.path) known.add(tab.path);
    }
    const list = [...known].filter((path) => (docTags[path]?.length ?? 0) === 0);
    list.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    return list;
  }, [docTags, tabs]);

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

  // 选中的标签不存在时（如刚被删除）回退到第一个有文档的标签
  const activeTagId =
    selectedTagId === UNTAGGED_ID
      ? UNTAGGED_ID
      : selectedTagId && countByTag.has(selectedTagId)
        ? selectedTagId
        : (countByTag.size > 0 ? [...countByTag.keys()][0] : null);
  const activeTag: Tag | undefined = activeTagId === UNTAGGED_ID
    ? { id: UNTAGGED_ID, name: '未打标签', color: 'var(--editor-text-muted)' }
    : tags.find((t) => t.id === activeTagId);
  const activeDocs = activeTagId === UNTAGGED_ID
    ? untaggedDocs
    : activeTagId
      ? docsByTag.get(activeTagId) ?? []
      : [];

  return (
    <div
      role="dialog"
      aria-label="按标签浏览"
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
        {/* 标题栏 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <TagIcon size={15} color="var(--accent-strong)" />
            按标签浏览
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {showDirs && activeTag && (
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => setShowDirs(false)} style={{ fontSize: 11 }}>
                仅显示名称
              </button>
            )}
            {!showDirs && (
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => setShowDirs(true)} style={{ fontSize: 11 }}>
                显示目录
              </button>
            )}
            <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
              关闭
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {/* 左侧：标签列表 */}
          <div
            style={{
              width: 200,
              flexShrink: 0,
              borderRight: '1px solid var(--editor-border)',
              overflowY: 'auto',
              padding: '8px',
            }}
          >
            {tags.length === 0 && (
              <div style={{ padding: '12px 8px', fontSize: 12, color: 'var(--editor-text-muted)' }}>
                还没有标签，先在「管理标签」中创建。
              </div>
            )}
            {tags.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTagId(UNTAGGED_ID)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '7px 8px',
                  borderRadius: 'var(--radius-sm)',
                  border: activeTagId === UNTAGGED_ID ? '1px dashed var(--editor-text-muted)' : '1px solid transparent',
                  background: activeTagId === UNTAGGED_ID ? 'var(--toolbar-hover)' : 'transparent',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span style={{ width: 10, height: 10, borderRadius: 3, border: '1px dashed var(--editor-text-muted)', flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  未打标签
                </span>
                <span style={{ fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}>{untaggedDocs.length}</span>
              </button>
            )}
            {tags.map((tag) => {
              const count = countByTag.get(tag.id) ?? 0;
              const active = tag.id === activeTagId;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => setSelectedTagId(tag.id)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 8px',
                    borderRadius: 'var(--radius-sm)',
                    border: active ? `1px solid ${tag.color}` : '1px solid transparent',
                    background: active ? `color-mix(in srgb, ${tag.color} 12%, transparent)` : 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.background = 'var(--toolbar-hover)';
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: tag.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {tag.name}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}>{count}</span>
                </button>
              );
            })}
          </div>

          {/* 右侧：当前标签下的文档列表 */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {!activeTag ? (
              <div style={{ padding: '32px 16px', fontSize: 12, color: 'var(--editor-text-muted)', textAlign: 'center' }}>
                {tags.length === 0 ? '创建标签后即可按标签浏览文档' : '还没有文档被打上标签'}
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 14px', borderBottom: '1px solid var(--editor-border)', flexShrink: 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: activeTag.color }} />
                    {activeTag.name}
                    <span style={{ fontWeight: 400, color: 'var(--editor-text-muted)' }}>· {activeDocs.length} 篇</span>
                  </span>
                </div>
                <div style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
                  {activeDocs.length === 0 ? (
                    <div style={{ padding: '16px 8px', fontSize: 12, color: 'var(--editor-text-muted)' }}>
                      该标签下还没有文档。打开文档后在「管理标签」里给它打上标签。
                    </div>
                  ) : (
                    activeDocs.map((path) => {
                      const { name, dir } = splitNameDir(path);
                      const docTagIds = docTags[path] ?? [];
                      return (
                        <div
                          key={path}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '7px 10px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--editor-border)',
                            background: 'var(--editor-bg)',
                            marginBottom: 4,
                          }}
                        >
                          <FileText size={14} color="var(--editor-text-muted)" style={{ flexShrink: 0 }} />
                          <button
                            type="button"
                            onClick={() => void openDocument(path)}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              textAlign: 'left',
                              border: 'none',
                              background: 'transparent',
                              cursor: 'pointer',
                              color: 'var(--editor-text)',
                              fontSize: 12,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 1,
                            }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                            {showDirs && dir && (
                              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {dir}
                              </span>
                            )}
                          </button>
{/* 行内移除当前标签（「未打标签」视图无标签可移除） */}
                          {activeTagId !== UNTAGGED_ID && (
                          <button
                            type="button"
                            onClick={() => {
                              setDocTags(path, docTagIds.filter((id) => id !== activeTagId));
                            }}
                            aria-label={`从「${activeTag.name}」移除 ${name}`}
                            title={`从「${activeTag.name}」移除`}
                            style={{
                              border: `1px solid ${activeTag.color}`,
                              background: 'transparent',
                              color: activeTag.color,
                              borderRadius: 999,
                              padding: '2px 8px',
                              fontSize: 11,
                              cursor: 'pointer',
                              flexShrink: 0,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <X size={10} />
                            {activeTag.name}
                          </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                {activeDocs.length > 0 && (
                  <div
                    style={{
                      padding: '7px 14px',
                      borderTop: '1px solid var(--editor-border)',
                      fontSize: 11,
                      color: 'var(--editor-text-muted)',
                      flexShrink: 0,
                    }}
                  >
                    点击文档名打开
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
