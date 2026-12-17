// 按标签浏览（按项目既有设计语言）：左树（缩进+连接线）+ 右命中文档 + 打开。
// 订阅 docs 数据，删除/改名后实时更新。
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Tag, FileText } from 'lucide-react';
import { useTagsStore } from './tagsStore';
import { dotFromColor, paletteFromName } from './tagColors';
import type { TagTreeNode } from './tagIndex';
import { openDocument } from '../editor-code/orchestration/openDocument';

function baseName(p: string): string { const parts = p.split(/[\\/]/); return parts[parts.length - 1] || p; }
function dirName(p: string): string { const parts = p.split(/[\\/]/); return parts.slice(0, -1).join('/'); }

export function TagBrowsePanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const docs = useTagsStore((s) => s.docs);
  const colors = useTagsStore((s) => s.colors);
  const getTree = useTagsStore((s) => s.getTagTree);
  const getDocsForTag = useTagsStore((s) => s.getDocsForTag);
  const [selected, setSelected] = useState<string | null>(null);
  const [includeChildren, setIncludeChildren] = useState(true);

  const tree = useMemo(() => getTree(), [getTree, docs, isOpen]);
  const matched = useMemo(() => (selected ? getDocsForTag(selected, includeChildren) : []), [selected, includeChildren, getDocsForTag, docs, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  useEffect(() => { if (isOpen) setSelected(null); }, [isOpen]);

  if (!isOpen) return null;

  const renderTree = (nodes: TagTreeNode[]): ReactNode => (
    <>
      {nodes.map((node) => (
        <div key={node.full}>
          <button
            type="button"
            onClick={() => setSelected(node.full)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: '6px 8px', border: 0, borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: selected === node.full ? 'var(--editor-bg)' : 'transparent' }}
          >
            <span style={{ width: 10, height: 10, borderRadius: 3, flexShrink: 0, background: dotFromColor(colors[node.full.toLowerCase()] ?? paletteFromName(node.full)) }} />
            <span style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--editor-text)' }}>{node.name}</span>
            <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', flexShrink: 0 }}>{node.total}</span>
          </button>
          {node.children.length > 0 && <div className="nb-tag-branch">{renderTree(node.children)}</div>}
        </div>
      ))}
    </>
  );

  return (
    <div
      role="dialog"
      aria-label="按标签浏览"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,16,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9100 }}
    >
      <div style={{ width: 'min(820px, 94vw)', height: 'min(620px, 84vh)', display: 'flex', flexDirection: 'column', background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><Tag size={15} color="var(--accent-strong)" /> 按标签浏览</span>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>关闭</button>
        </div>
        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          <div style={{ width: 280, flexShrink: 0, overflowY: 'auto', borderRight: '1px solid var(--editor-border)', padding: 8 }}>
            {tree.length === 0 ? <div style={{ padding: 12, fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有标签。</div> : renderTree(tree)}
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid var(--editor-border)' }}>
              <span style={{ fontSize: 12, color: 'var(--editor-text-muted)', flex: 1 }}>{selected ? `「${selected}」 · ${matched.length} 篇` : '选择左侧标签查看文档'}</span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--editor-text-secondary)' }}>
                <input type="checkbox" checked={includeChildren} onChange={(e) => setIncludeChildren(e.target.checked)} /> 含子标签
              </label>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
              {!selected ? null : matched.length === 0 ? (
                <div style={{ padding: 12, fontSize: 12, color: 'var(--editor-text-muted)' }}>没有命中文档。</div>
              ) : matched.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => { void openDocument(p); onClose(); }}
                  title={p}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: '6px 8px', border: 0, borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: 'transparent' }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--editor-bg)'; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                >
                  <FileText size={14} color="var(--editor-text-muted)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, color: 'var(--editor-text)', flexShrink: 0 }}>{baseName(p)}</span>
                  <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dirName(p)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}