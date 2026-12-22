// NoteBoard 日历面板：月历聚合「任务到期 + 日记」
//
// 数据源：useTasksStore（按 dueDate 归到当天）与 noteIndex 里主名为 YYYY-MM-DD 的 Markdown 日记。
// 点击某天 → 下方列出当天任务（可勾选）与日记；没有日记时提供「写这天日记」。

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X, Check, NotebookPen } from 'lucide-react';
import { useTasksStore } from '../tasks/tasksStore';
import { useExplorerStore } from '../explorer/explorerStore';
import { loadNoteIndex } from '../wikilink/noteIndex';
import { buildMonthGrid, toDateKey, isSameMonth, monthTitle, isJournalStem } from './calendarCore';
import { openJournal } from './journal';
import { openNotePath } from '../wikilink/wikiLinkNavigation';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export function CalendarPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const root = useExplorerStore((s) => s.root);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month0: d.getMonth() };
  });
  const [selected, setSelected] = useState(() => toDateKey(new Date()));
  const [journalNotes, setJournalNotes] = useState<Array<{ path: string; stem: string }>>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      if (!root) {
        setJournalNotes([]);
        return;
      }
      try {
        const snap = await loadNoteIndex(root);
        if (cancelled) return;
        setJournalNotes(
          snap.entries.filter((e) => e.isMarkdown && isJournalStem(e.stem)).map((e) => ({ path: e.path, stem: e.stem })),
        );
      } catch {
        // 索引不可用时只展示任务
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, root]);

  // 焦点可能停留在弹窗外的入口按钮上，补一个 window 级 Esc 监听（与任务中心一致）
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const grid = useMemo(() => buildMonthGrid(cursor.year, cursor.month0), [cursor]);
  const todayKey = toDateKey(new Date());

  const taskCountByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (!t.done && t.dueDate) map.set(t.dueDate, (map.get(t.dueDate) ?? 0) + 1);
    }
    return map;
  }, [tasks]);

  const journalByStem = useMemo(() => {
    const map = new Map<string, { path: string; stem: string }>();
    for (const n of journalNotes) map.set(n.stem, n);
    return map;
  }, [journalNotes]);

  const selectedTasks = useMemo(() => tasks.filter((t) => t.dueDate === selected), [tasks, selected]);
  const selectedJournal = journalByStem.get(selected);

  if (!isOpen) return null;

  const goMonth = (delta: number) => {
    setCursor((c) => {
      const d = new Date(c.year, c.month0 + delta, 1);
      return { year: d.getFullYear(), month0: d.getMonth() };
    });
  };
  const goToday = () => {
    const d = new Date();
    setCursor({ year: d.getFullYear(), month0: d.getMonth() });
    setSelected(toDateKey(d));
  };
  const writeJournal = async () => {
    const ok = await openJournal(selected);
    if (ok) onClose();
  };
  const openExistingJournal = async () => {
    if (!selectedJournal) return;
    const ok = await openNotePath(selectedJournal.path);
    if (ok) onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="日历"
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
          maxHeight: '84vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--editor-surface)',
          border: '1px solid var(--editor-border)',
          borderRadius: 'var(--radius-md)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        {/* 头部 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--editor-border)' }}>
          <span style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <CalendarDays size={15} color="var(--accent-strong)" />
            日历
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="nb-btn nb-btn-soft" onClick={() => goMonth(-1)} aria-label="上个月" style={{ fontSize: 12 }}>
              <ChevronLeft size={13} />
            </button>
            <span style={{ fontSize: 13, fontWeight: 600, minWidth: 88, textAlign: 'center' }}>{monthTitle(cursor.year, cursor.month0)}</span>
            <button type="button" className="nb-btn nb-btn-soft" onClick={() => goMonth(1)} aria-label="下个月" style={{ fontSize: 12 }}>
              <ChevronRight size={13} />
            </button>
            <button type="button" className="nb-btn nb-btn-soft" onClick={goToday} style={{ fontSize: 12 }}>
              今天
            </button>
            <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
              关闭
            </button>
          </div>
        </div>

        {/* 月历 */}
        <div style={{ padding: '12px 16px', overflowY: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 4 }}>
            {WEEKDAYS.map((w) => (
              <div key={w} style={{ fontSize: 11, color: 'var(--editor-text-muted)', textAlign: 'center', padding: '2px 0' }}>
                {w}
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
            {grid.map((day) => {
              const key = toDateKey(day);
              const inMonth = isSameMonth(day, cursor.year, cursor.month0);
              const isToday = key === todayKey;
              const isSel = key === selected;
              const count = taskCountByDay.get(key) ?? 0;
              const hasJournal = journalByStem.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelected(key)}
                  aria-label={`${key}${count ? `，${count} 项任务` : ''}${hasJournal ? '，有日记' : ''}`}
                  style={{
                    position: 'relative',
                    height: 56,
                    borderRadius: 6,
                    border: isSel ? '1.5px solid var(--accent-strong)' : '1px solid var(--editor-border)',
                    background: isSel ? 'var(--toolbar-active)' : isToday ? 'var(--alert-caution-bg)' : 'var(--editor-bg)',
                    color: inMonth ? 'var(--editor-text)' : 'var(--editor-text-muted)',
                    cursor: 'pointer',
                    padding: '4px 6px',
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxSizing: 'border-box',
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: isToday ? 700 : 400 }}>{day.getDate()}</span>
                  <span style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 10, color: 'var(--editor-text-secondary)' }}>
                    {count > 0 && <span>● {count}</span>}
                    {hasJournal && <span>日记</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 选中日的明细 */}
          <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px dashed var(--editor-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>{selected}</span>
              <button
                type="button"
                className="nb-btn nb-btn-soft"
                onClick={() => void writeJournal()}
                style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <NotebookPen size={11} />
                {selectedJournal ? '打开日记' : '写这天日记'}
              </button>
            </div>
            {selectedTasks.length === 0 && !selectedJournal && (
              <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>这一天没有任务与日记</div>
            )}
            {selectedTasks.map((task) => (
              <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px', borderRadius: 4, background: 'var(--editor-bg)', marginBottom: 4 }}>
                <button
                  type="button"
                  onClick={() => toggleTask(task.id)}
                  aria-label={task.done ? '标记为未完成' : '标记为已完成'}
                  style={{
                    width: 15,
                    height: 15,
                    borderRadius: 4,
                    border: `1px solid ${task.done ? 'var(--success-500)' : 'var(--editor-border)'}`,
                    background: task.done ? 'var(--success-500)' : 'transparent',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                    flexShrink: 0,
                  }}
                >
                  {task.done && <Check size={10} color="#fff" />}
                </button>
                <span style={{ fontSize: 12, color: 'var(--editor-text)', textDecoration: task.done ? 'line-through' : undefined, flex: 1, minWidth: 0 }}>
                  {task.title}
                </span>
                {task.remindTime && (
                  <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>{task.remindTime}</span>
                )}
              </div>
            ))}
            {selectedJournal && (
              <div style={{ fontSize: 12, color: 'var(--editor-text-secondary)', marginTop: 4 }}>
                <button type="button" className="nb-btn nb-btn-soft" onClick={() => void openExistingJournal()} style={{ fontSize: 11 }}>
                  打开日记：{selectedJournal.stem}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}