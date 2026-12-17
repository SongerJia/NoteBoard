// 文件标签（按项目既有设计语言）：展示当前标签 + 增删。单个或批量。
import { useEffect, useMemo, useState } from 'react';
import { Tag, X, Plus } from 'lucide-react';
import { useTagsStore } from './tagsStore';
import { styleFromColor, paletteFromName } from './tagColors';

export function FileTagDialog({ isOpen, path, fileName, paths, onClose }: {
  isOpen: boolean;
  path?: string;
  fileName?: string;
  paths?: string[];
  onClose: () => void;
}) {
  const docs = useTagsStore((s) => s.docs);
  const tagColors = useTagsStore((s) => s.colors);
  const setDocTags = useTagsStore((s) => s.setDocTags);
  const [input, setInput] = useState('');

  const targets = useMemo(() => (paths && paths.length ? paths : path ? [path] : []), [paths, path]);
  const currentTags = useMemo(() => {
    if (targets.length === 1) return docs[targets[0]] ?? [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of targets) for (const n of docs[t] ?? []) { const k = n.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(n); } }
    return out;
  }, [docs, targets]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  useEffect(() => { if (isOpen) setInput(''); }, [isOpen]);

  if (!isOpen) return null;

  const addTag = () => {
    const name = input.trim().replace(/^#+/, '');
    if (!name) return;
    for (const t of targets) {
      const names = docs[t] ?? [];
      if (!names.some((n) => n.toLowerCase() === name.toLowerCase())) setDocTags(t, [...names, name]);
    }
    setInput('');
  };
  const removeTag = (name: string) => {
    for (const t of targets) {
      const names = docs[t] ?? [];
      setDocTags(t, names.filter((n) => n.toLowerCase() !== name.toLowerCase()));
    }
  };
  const title = targets.length > 1 ? `批量标签（${targets.length} 个文件）` : (fileName || '文件标签');

  return (
    <div
      role="dialog"
      aria-label="文件标签"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,16,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000 }}
    >
      <div style={{ width: 'min(460px, 92vw)', display: 'flex', flexDirection: 'column', background: 'var(--editor-surface)', border: '1px solid var(--editor-border)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <Tag size={15} color="var(--accent-strong)" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
          </span>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} aria-label="关闭" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', padding: '3px 6px' }}><X size={13} /></button>
        </div>

        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minHeight: 24 }}>
            {currentTags.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>暂无标签</span>
            ) : currentTags.map((name) => (
              <span key={name} style={{ ...styleFromColor(tagColors[name.toLowerCase()] ?? paletteFromName(name)), display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid', borderRadius: 999, padding: '2px 8px', fontSize: 12 }}>
                {name}
                <button type="button" onClick={() => removeTag(name)} aria-label={`移除 ${name}`} style={{ border: 0, background: 'transparent', cursor: 'pointer', fontSize: 12, lineHeight: 1, color: 'inherit', padding: 0 }}>×</button>
              </span>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }}
              placeholder="输入标签名，如 技术/Java（回车添加）"
              style={{ flex: 1, padding: '6px 8px', fontSize: 13, border: '1px solid var(--editor-border)', borderRadius: 4, background: 'var(--editor-surface)', color: 'var(--editor-text)' }}
            />
            <button type="button" className="nb-btn nb-btn-secondary" onClick={addTag} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}><Plus size={13} />添加</button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '10px 16px', borderTop: '1px solid var(--editor-border)' }}>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>完成</button>
        </div>
      </div>
    </div>
  );
}