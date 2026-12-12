// 快捷键速查浮层（F1 打开）
//
// 数据来自 core/shortcuts 的运行时注册表，因此与实际生效的绑定一致（无需手工维护清单）。
// 按作用域分组展示，支持按关键字过滤。

import { useEffect, useMemo, useState } from 'react';
import { Keyboard, X, Search } from 'lucide-react';
import { formatShortcut, getShortcutList } from '../../core/shortcuts';

const SCOPE_LABEL: Record<string, string> = {
  global: '全局',
  editor: '编辑器',
  explorer: '资源管理器',
  outline: '大纲',
};

export function ShortcutCheatSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');

  // 打开时刷新查询；关闭时清理
  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  // 焦点可能在浮层外，补全局 Esc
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

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = getShortcutList().filter((item) => {
      if (!q) return true;
      return item.description.toLowerCase().includes(q) || item.key.toLowerCase().includes(q);
    });
    const map = new Map<string, typeof list>();
    for (const item of list) {
      const bucket = map.get(item.scope) ?? [];
      bucket.push(item);
      map.set(item.scope, bucket);
    }
    // 固定展示顺序
    return ['global', 'editor', 'explorer', 'outline']
      .map((scope) => ({ scope, items: map.get(scope) ?? [] }))
      .filter((group) => group.items.length > 0);
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="快捷键速查"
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
          width: 'min(620px, 92vw)',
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
            <Keyboard size={15} color="var(--accent-strong)" />
            快捷键速查
          </span>
          <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
            关闭
          </button>
        </div>

        <div style={{ padding: '10px 16px 4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 8px' }}>
            <Search size={13} color="var(--editor-text-muted)" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索快捷键或功能…"
              autoFocus
              style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--editor-text)' }}
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery('')}
                style={{ border: 'none', background: 'transparent', color: 'var(--editor-text-muted)', cursor: 'pointer', display: 'flex' }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        <div style={{ padding: '6px 16px 16px', overflowY: 'auto' }}>
          {groups.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)', padding: '12px 0' }}>没有匹配的快捷键</div>
          )}
          {groups.map((group) => (
            <div key={group.scope} style={{ marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-strong)', marginBottom: 6 }}>
                {SCOPE_LABEL[group.scope] ?? group.scope}
              </div>
              {group.items
                .slice()
                .sort((a, b) => a.key.localeCompare(b.key))
                .map((item) => (
                  <div
                    key={`${item.scope}-${item.key}-${item.description}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '6px 4px',
                      borderBottom: '1px dashed var(--editor-border)',
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--editor-text)' }}>{item.description}</span>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 4,
                        border: '1px solid var(--editor-border)',
                        color: 'var(--editor-text-muted)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatShortcut(item.key)}
                    </span>
                  </div>
                ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}