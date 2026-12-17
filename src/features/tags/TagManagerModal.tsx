// 标签管理（按项目既有设计语言）：树形标签（缩进+连接线）+ 搜索 + 计数 + 重命名/合并/删除 + 重建索引。
// 关键：订阅 docs 数据（而非仅稳定函数引用），删除/改名/合并后才会实时重渲染。
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Tag, Trash2, RefreshCw, Search } from 'lucide-react';
import { useTagsStore } from './tagsStore';
import { dotFromColor, paletteFromName } from './tagColors';
import { extractDocTags, removeTagFromMarkdown } from './tagIndex';
import type { TagTreeNode } from './tagIndex';
import { readDir, readDocument, writeDocument } from '../../core/ipc/commands';
import { useExplorerStore } from '../explorer/explorerStore';
import { useDocumentStore } from '../../stores/documentStore';
import { reloadFromDisk } from '../external/externalChangeActions';

async function scanWorkspace(root: string): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  const walk = async (dir: string) => {
    let nodes: Awaited<ReturnType<typeof readDir>> = [];
    try { nodes = await readDir(dir, false); } catch { return; }
    for (const n of nodes) {
      if (n.isDir) { await walk(n.path); continue; }
      if (!/\.(md|markdown|mdx)$/i.test(n.name)) continue;
      try { const p = await readDocument(n.path); if (p?.content != null) out[n.path] = extractDocTags(p.content); } catch { /* skip */ }
    }
  };
  await walk(root);
  return out;
}

function flatten(nodes: TagTreeNode[]): TagTreeNode[] {
  const out: TagTreeNode[] = [];
  for (const node of nodes) { out.push(node); out.push(...flatten(node.children)); }
  return out;
}

export function TagManagerModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  // 订阅 docs（数据变化时重渲染），再据此派生树
  const docs = useTagsStore((s) => s.docs);
  const colors = useTagsStore((s) => s.colors);
  const getTree = useTagsStore((s) => s.getTagTree);
  const renameTag = useTagsStore((s) => s.renameTag);
  const mergeTags = useTagsStore((s) => s.mergeTags);
  const purgeTag = useTagsStore((s) => s.purgeTag);
  const setDocsIndex = useTagsStore((s) => s.setDocsIndex);
  const setDocTags = useTagsStore((s) => s.setDocTags);
  const setManagerOpen = useTagsStore((s) => s.setManagerOpen);
  const setBrowseOpen = useTagsStore((s) => s.setBrowseOpen);

  const [scanning, setScanning] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [selectedDocs, setSelectedDocs] = useState<Record<string, boolean>>({});

  const tree = useMemo(() => getTree(), [getTree, docs, isOpen]);
  const allNames = useMemo(() => flatten(tree).map((n) => n.full), [tree]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  useEffect(() => { if (isOpen) { setEditing(null); setQuery(''); } }, [isOpen]);

  if (!isOpen) return null;

  const onRefresh = async () => {
    const root = useExplorerStore.getState().root;
    if (!root) return;
    setScanning(true);
    try { setDocsIndex(await scanWorkspace(root)); } finally { setScanning(false); }
  };
  const commitRename = (from: string) => {
    const to = editValue.trim();
    setEditing(null);
    if (to && to !== from) renameTag(from, to);
  };

  const openDelete = (name: string) => {
    const docs = useTagsStore.getState().getDocsForTag(name);
    const sel: Record<string, boolean> = {};
    for (const p of docs) sel[p] = true;
    setSelectedDocs(sel);
    setPendingDelete(name);
  };
  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const name = pendingDelete;
    const paths = Object.keys(selectedDocs).filter((p) => selectedDocs[p]);
    for (const path of paths) {
      try {
        const payload = await readDocument(path);
        if (payload?.content != null) {
          const result = removeTagFromMarkdown(payload.content, name);
          if (result.changed) await writeDocument(path, result.content, payload.encoding, payload.eol);
          // 同步已打开的编辑器：从磁盘重新加载，让内核（TipTap）/镜像/基线/历史/标签全部对齐清理结果
          if (useDocumentStore.getState().documents.has(path)) {
            await reloadFromDisk(path, { silent: true });
          }
          setDocTags(path, extractDocTags(result.content));
        }
      } catch (e) {
        console.error('清理标签失败:', path, e);
      }
    }
    // 若已无文档引用该标签，则彻底移除（颜色槽随之释放，重建会换新色）
    if (useTagsStore.getState().getDocsForTag(name).length === 0) purgeTag(name);
    setPendingDelete(null);
    setSelectedDocs({});
  };

  const renderRow = (node: TagTreeNode, depth: number) => {
    const editingThis = editing === node.full;
    return (
      <div key={node.full} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', borderRadius: 'var(--radius-sm)', background: 'var(--editor-bg)' }}>
        <span style={{ width: 12, height: 12, borderRadius: 3, flexShrink: 0, background: dotFromColor(colors[node.full.toLowerCase()] ?? paletteFromName(node.full)) }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {editingThis ? (
            <input
              autoFocus
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={() => commitRename(node.full)}
              onKeyDown={(e) => { if (e.key === 'Enter') commitRename(node.full); else if (e.key === 'Escape') setEditing(null); }}
              style={{ width: '100%', border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 8px', fontSize: 13, background: 'var(--editor-surface)', color: 'var(--editor-text)' }}
            />
          ) : (
            <span
              onDoubleClick={() => { setEditing(node.full); setEditValue(node.full); }}
              title="双击重命名"
              style={{ fontSize: 13, color: 'var(--editor-text)', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'text' }}
            >
              {node.name}
              <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{node.total}</span>
            </span>
          )}
        </div>
        {allNames.length > 1 && !editingThis && (
          <select
            aria-label={`把「${node.full}」合并到其他标签`}
            title="合并：把该标签的文档归于目标标签后删除自身"
            defaultValue=""
            onChange={(e) => { const t = e.target.value; if (t) mergeTags(node.full, t); e.currentTarget.value = ''; }}
            style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '3px 6px', fontSize: 11, background: 'var(--editor-surface)', color: 'var(--editor-text-muted)' }}
          >
            <option value="">合并到…</option>
            {allNames.filter((n) => n !== node.full).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
        <button type="button" className="nb-btn nb-btn-soft" onClick={() => openDelete(node.full)} title="删除标签：选择涉及文档并清理引用" style={{ fontSize: 11 }}><Trash2 size={11} /></button>
      </div>
    );
  };

  const renderTree = (nodes: TagTreeNode[]): ReactNode => (
    <>
      {nodes.map((node) => (
        <div key={node.full} style={{ marginBottom: 6 }}>
          {renderRow(node, 0)}
          {node.children.length > 0 && <div className="nb-tag-branch">{renderTree(node.children)}</div>}
        </div>
      ))}
    </>
  );

  const q = query.trim().toLowerCase();
  const flatFiltered = q ? flatten(tree).filter((n) => n.full.toLowerCase().includes(q)) : [];

  return (
    <div
      role="dialog"
      aria-label="标签管理"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,16,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9100 }}
    >
      <div style={{ width: 'min(620px, 92vw)', maxHeight: '82vh', display: 'flex', flexDirection: 'column', background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Tag size={15} color="var(--accent-strong)" /> 标签管理
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="nb-btn nb-btn-soft" onClick={onRefresh} disabled={scanning} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <RefreshCw size={13} /> {scanning ? '扫描中…' : '重建索引'}
            </button>
            <button type="button" className="nb-btn nb-btn-soft" onClick={() => { setManagerOpen(false); setBrowseOpen(true); }} style={{ fontSize: 12 }}>浏览文档</button>
            <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>关闭</button>
          </div>
        </div>

        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--editor-bg)', border: '1px solid var(--editor-border)', borderRadius: 6, padding: '4px 8px' }}>
            <Search size={13} color="var(--editor-text-muted)" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索标签…" style={{ flex: 1, border: 0, outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--editor-text)' }} />
          </div>
        </div>

        <div style={{ padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
          {tree.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有标签。在文档里写 <code>#标签</code>（支持 <code>#父/子</code>）或 frontmatter <code>tags:</code>，再点“重建索引”。</div>
          ) : q ? (
            flatFiltered.length === 0
              ? <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有匹配的标签。</div>
              : flatFiltered.map((node) => renderRow(node, 0))
          ) : renderTree(tree)}
        </div>
      </div>

      {pendingDelete && (
        <div
          onMouseDown={(e) => { if (e.target === e.currentTarget) { setPendingDelete(null); setSelectedDocs({}); } }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,16,18,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9600 }}
        >
          <div style={{ width: 'min(460px, 92vw)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--editor-border)', fontWeight: 600, fontSize: 14 }}>删除标签「{pendingDelete}」</div>
            <div style={{ padding: '10px 16px 6px', fontSize: 12, color: 'var(--editor-text-muted)' }}>
              勾选要清理的文档：会移除这些文档正文里的 <code>#{pendingDelete}</code> 与 frontmatter 中的该标签；未勾选的保留。
            </div>
            <div style={{ padding: '6px 16px', overflowY: 'auto', flex: 1 }}>
              {Object.keys(selectedDocs).length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有文档按此标签归属。</div>
              ) : Object.keys(selectedDocs).map((p) => (
                <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 12, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!selectedDocs[p]} onChange={(e) => setSelectedDocs((prev) => ({ ...prev, [p]: e.target.checked }))} />
                  <span title={p} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.split(/[\\/]/).pop()}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '10px 16px', borderTop: '1px solid var(--editor-border)' }}>
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => { setPendingDelete(null); setSelectedDocs({}); }} style={{ fontSize: 12 }}>取消</button>
              <button type="button" className="nb-btn nb-btn-primary" onClick={confirmDelete} style={{ fontSize: 12 }}>清理选中</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}