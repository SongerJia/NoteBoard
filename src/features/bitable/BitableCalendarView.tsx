// NoteBoard 多维表格 · 日历视图：按日期字段把记录摆到月历上，点击记录打开详情

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BitableColumn, BitableRow, CalendarViewConfig } from './bitableTypes';
import { buildMonthGrid, isSameMonth, monthTitle, toDateKey } from '../calendar/calendarCore';

/** 新建日历视图时的默认配置：优先日期字段与标题字段 */
export function createCalendarConfig(columns: BitableColumn[]): CalendarViewConfig {
  const dateCol =
    columns.find((c) => c.type === 'date' || c.type === 'dateTime') ?? columns.find((c) => c.type === 'date');
  const titleCol = columns.find((c) => c.type === 'text' || c.type === 'longText');
  return { dateColumnId: dateCol?.id, titleColumnId: titleCol?.id };
}

function rowDateOf(row: BitableRow, col: BitableColumn | undefined): string {
  if (!col) return '';
  const raw = row[col.id];
  if (typeof raw !== 'string' || !raw) return '';
  return raw.slice(0, 10);
}

export function BitableCalendarView({
  columns,
  rows,
  config,
  onUpdateConfig,
  onOpenRecord,
  onAddRowWithDate,
  onUpdateRow,
}: {
  columns: BitableColumn[];
  rows: BitableRow[];
  config?: CalendarViewConfig;
  onUpdateConfig?: (partial: Partial<CalendarViewConfig>) => void;
  onOpenRecord: (rowId: string) => void;
  /** 在某一天直接新建记录（日期列预填该天） */
  onAddRowWithDate?: (dateKey: string, dateColumnId: string) => void;
  /** 拖拽记录改期：把记录的日期字段改为该天 */
  onUpdateRow?: (rowId: string, columnId: string, value: unknown) => void;
}) {
  const dateCol = useMemo(
    () =>
      columns.find((c) => c.id === config?.dateColumnId) ??
      columns.find((c) => c.type === 'date' || c.type === 'dateTime'),
    [columns, config?.dateColumnId],
  );
  const titleCol = useMemo(
    () =>
      columns.find((c) => c.id === config?.titleColumnId) ??
      columns.find((c) => c.type === 'text' || c.type === 'longText'),
    [columns, config?.titleColumnId],
  );
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month0: d.getMonth() };
  });
  // 拖拽改期：当前拖拽悬停的日期（用于高亮落点）
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);

  const grid = useMemo(() => buildMonthGrid(cursor.year, cursor.month0), [cursor]);
  const todayKey = toDateKey(new Date());

  const byDay = useMemo(() => {
    const map = new Map<string, BitableRow[]>();
    for (const row of rows) {
      const day = rowDateOf(row, dateCol);
      if (!day) continue;
      const list = map.get(day);
      if (list) list.push(row);
      else map.set(day, [row]);
    }
    return map;
  }, [rows, dateCol]);

  // 未排期：没有日期值的记录（不进日期格子，单独列在月历下方，避免「新增一行后看不到」）
  const unscheduled = useMemo(() => rows.filter((row) => !rowDateOf(row, dateCol)), [rows, dateCol]);

  const goMonth = (delta: number) =>
    setCursor((c) => {
      const d = new Date(c.year, c.month0 + delta, 1);
      return { year: d.getFullYear(), month0: d.getMonth() };
    });

  if (!dateCol) {
    return (
      <div style={{ padding: 16, fontSize: 12, color: 'var(--editor-text-muted, #64748b)' }}>
        日历视图需要一个「日期」或「日期时间」字段。请先添加该字段，或在此选择日期列。
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* 头部：月份切换 + 日期列选择 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--editor-border, #e2e8f0)', flexWrap: 'wrap' }}>
        <button type="button" className="nb-bitable-btn-secondary" onClick={() => goMonth(-1)} aria-label="上个月">
          <ChevronLeft size={13} />
        </button>
        <span style={{ fontSize: 13, fontWeight: 600, minWidth: 88, textAlign: 'center' }}>
          {monthTitle(cursor.year, cursor.month0)}
        </span>
        <button type="button" className="nb-bitable-btn-secondary" onClick={() => goMonth(1)} aria-label="下个月">
          <ChevronRight size={13} />
        </button>
        <button
          type="button"
          className="nb-bitable-btn-secondary"
          onClick={() => {
            const d = new Date();
            setCursor({ year: d.getFullYear(), month0: d.getMonth() });
          }}
        >
          今天
        </button>
        <span style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)', marginLeft: 'auto' }}>日期列：</span>
        <select
          value={dateCol.id}
          onChange={(e) => onUpdateConfig?.({ dateColumnId: e.target.value })}
          aria-label="日期列"
          style={{ fontSize: 12, border: '1px solid var(--editor-border, #cbd5e1)', borderRadius: 4, padding: '2px 6px', background: 'var(--editor-bg, #fff)', color: 'var(--editor-text, #1e293b)' }}
        >
          {columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* 月历网格 */}
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 12px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 4 }}>
          {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
            <div key={w} style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)', textAlign: 'center' }}>
              {w}
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {grid.map((day) => {
            const key = toDateKey(day);
            const inMonth = isSameMonth(day, cursor.year, cursor.month0);
            const isToday = key === todayKey;
            const dayRows = byDay.get(key) ?? [];
            return (
              <div
                key={key}
                onDragOver={(e) => {
                  if (!onUpdateRow) return;
                  e.preventDefault();
                  setDragOverDay(key);
                }}
                onDragLeave={() => setDragOverDay((d) => (d === key ? null : d))}
                onDrop={(e) => {
                  if (!onUpdateRow) return;
                  e.preventDefault();
                  const rowId = e.dataTransfer?.getData('text/plain');
                  setDragOverDay(null);
                  if (!rowId) return;
                  onUpdateRow(rowId, dateCol.id, key);
                }}
                style={{
                  minHeight: 82,
                  borderRadius: 6,
                  border: dragOverDay === key ? '2px dashed var(--accent-strong)' : isToday ? '1px solid var(--editor-accent, #3b82f6)' : '1px solid var(--editor-border, #e2e8f0)',
                  background: dragOverDay === key ? 'var(--editor-accent-bg, #eff6ff)' : 'var(--editor-bg, #fff)',
                  padding: '3px 4px',
                  opacity: inMonth ? 1 : 0.55,
                  overflow: 'hidden',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: isToday ? 700 : 400, color: 'var(--editor-text-muted, #64748b)' }}>
                    {day.getDate()}
                  </span>
                  {onAddRowWithDate && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddRowWithDate(key, dateCol.id);
                      }}
                      title={`在 ${key} 新建记录`}
                      aria-label={`在 ${key} 新建记录`}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--editor-text-muted, #64748b)',
                        cursor: 'pointer',
                        fontSize: 14,
                        lineHeight: 1,
                        padding: '0 2px',
                      }}
                    >
                      +
                    </button>
                  )}
                </div>
                {dayRows.slice(0, 3).map((r) => {
                  const title = titleCol ? String(r[titleCol.id] ?? '') : r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      draggable={Boolean(onUpdateRow)}
                      onDragStart={(e) => {
                        if (onUpdateRow) e.dataTransfer?.setData('text/plain', r.id);
                      }}
                      onClick={() => onOpenRecord(r.id)}
                      title={title}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        border: 'none',
                        background: 'var(--editor-accent-bg, #eff6ff)',
                        color: 'var(--editor-accent, #3b82f6)',
                        borderRadius: 3,
                        fontSize: 11,
                        padding: '1px 4px',
                        marginTop: 2,
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {title || '（无标题）'}
                    </button>
                  );
                })}
                {dayRows.length > 3 && (
                  <div style={{ fontSize: 10, color: 'var(--editor-text-muted, #64748b)', marginTop: 2 }}>
                    +{dayRows.length - 3}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 未排期记录：没填日期（含刚「新增一行」的空记录）不落在格子里，在这里能看到并点开 */}
        {unscheduled.length > 0 && (
          <div style={{ marginTop: 12, borderTop: '1px dashed var(--editor-border, #e2e8f0)', paddingTop: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)', marginBottom: 4 }}>
              未排期（{unscheduled.length}）— 还没填「{dateCol.name}」的记录
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {unscheduled.slice(0, 80).map((r) => {
                const title = titleCol ? String(r[titleCol.id] ?? '') : r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onOpenRecord(r.id)}
                    title={title}
                    style={{
                      border: '1px solid var(--editor-border, #e2e8f0)',
                      background: 'var(--editor-bg, #fff)',
                      color: 'var(--editor-text, #1e293b)',
                      borderRadius: 4,
                      fontSize: 11,
                      padding: '1px 6px',
                      cursor: 'pointer',
                    }}
                  >
                    {title || '（无标题）'}
                  </button>
                );
              })}
              {unscheduled.length > 80 && (
                <span style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)' }}>…还有 {unscheduled.length - 80} 条</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}