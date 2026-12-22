// NoteBoard 「从模板新建」弹窗：列出 <工作区>/模板/ 下的 *.md 模板，选中即以变量渲染后新建文档

import { useEffect, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { useExplorerStore } from '../explorer/explorerStore';
import { useTemplatePickerStore } from './templatePickerStore';
import { listTemplates, newNoteFromTemplate, TEMPLATE_DIR_NAME, type TemplateEntry } from './templateService';

export function TemplatePickerDialog() {
  const open = useTemplatePickerStore((s) => s.open);
  const setOpen = useTemplatePickerStore((s) => s.setOpen);
  const root = useExplorerStore((s) => s.root);
  const [templates, setTemplates] = useState<TemplateEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void listTemplates(root).then((list) => {
      if (cancelled) return;
      setTemplates(list);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, root]);

  // 焦点可能停留在弹窗外，补 window 级 Esc 监听（与任务中心一致）
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const choose = async (tpl: TemplateEntry) => {
    const ok = await newNoteFromTemplate(tpl);
    if (ok) setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-label="从模板新建"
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
          width: 'min(460px, 92vw)',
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
            <FileText size={15} color="var(--accent-strong)" />
            从模板新建笔记
          </span>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setOpen(false)} aria-label="关闭" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, padding: 0 }}>
            <X size={14} />
          </button>
        </div>

        <div style={{ padding: '10px 16px 14px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {loading ? (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>读取模板中…</div>
          ) : templates.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)', lineHeight: 1.7 }}>
              还没有模板。在当前工作区新建一个「<strong>{TEMPLATE_DIR_NAME}</strong>」文件夹，
              把任意 <code>.md</code> 放进去就是模板（可用 {'{{date}}'} / {'{{time}}'} / {'{{title}}'} 变量）。
              <br />
              新建「{TEMPLATE_DIR_NAME}/{'日记模板.md'}」后，「写日记」也会自动套用它。
            </div>
          ) : (
            templates.map((tpl) => (
              <button
                key={tpl.path}
                type="button"
                className="nb-btn nb-btn-soft"
                onClick={() => void choose(tpl)}
                style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', fontSize: 13 }}
              >
                <FileText size={13} />
                {tpl.stem}
              </button>
            ))
          )}
          <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', marginTop: 4 }}>
            模板目录：工作区根目录 / {TEMPLATE_DIR_NAME}（支持 {'{{date}}'} {'{{time}}'} {'{{datetime}}'} {'{{title}}'} {'{{clipboard}}'}）
          </div>
        </div>
      </div>
    </div>
  );
}