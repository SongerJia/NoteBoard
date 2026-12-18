// NoteBoard 多维表格 · 画廊视图：卡片网格展示记录（标题 + 若干字段值），点击打开详情

import { useMemo } from 'react';
import type { BitableColumn, BitableRow, GalleryViewConfig } from './bitableTypes';
import { formatCellValue } from './bitableUtils';

/** 新建画廊视图时的默认配置：优先单行/多行文本作标题 */
export function createGalleryConfig(columns: BitableColumn[]): GalleryViewConfig {
  const titleCol = columns.find((c) => c.type === 'text' || c.type === 'longText') ?? columns[0];
  return { titleColumnId: titleCol?.id };
}

export function BitableGalleryView({
  columns,
  rows,
  config,
  onUpdateConfig,
  onOpenRecord,
}: {
  columns: BitableColumn[];
  rows: BitableRow[];
  config?: GalleryViewConfig;
  onUpdateConfig?: (partial: Partial<GalleryViewConfig>) => void;
  onOpenRecord: (rowId: string) => void;
}) {
  const titleCol = useMemo(
    () =>
      columns.find((c) => c.id === config?.titleColumnId) ??
      columns.find((c) => c.type === 'text' || c.type === 'longText') ??
      columns[0],
    [columns, config?.titleColumnId],
  );
  // 封面列：优先选 URL 列（若有）——仅显示文本，不在此加载网络图片
  const coverCol = useMemo(() => columns.find((c) => c.id === config?.coverColumnId), [columns, config?.coverColumnId]);
  // 卡片上额外展示的字段（排除标题列，最多 4 个）
  const extraCols = useMemo(() => columns.filter((c) => c.id !== titleCol?.id).slice(0, 4), [columns, titleCol?.id]);

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)' }}>标题列：</span>
        <select
          aria-label="标题列"
          value={titleCol?.id ?? ''}
          onChange={(e) => onUpdateConfig?.({ titleColumnId: e.target.value })}
          style={{ fontSize: 12, border: '1px solid var(--editor-border, #cbd5e1)', borderRadius: 4, padding: '2px 6px', background: 'var(--editor-bg, #fff)', color: 'var(--editor-text, #1e293b)' }}
        >
          {columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--editor-text-muted, #64748b)' }}>暂无记录</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
          {rows.map((row) => {
            const title = titleCol ? String(row[titleCol.id] ?? '') : '';
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => onOpenRecord(row.id)}
                style={{
                  textAlign: 'left',
                  border: '1px solid var(--editor-border, #e2e8f0)',
                  borderRadius: 8,
                  background: 'var(--editor-bg, #fff)',
                  padding: 12,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  minHeight: 96,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text, #1e293b)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {title || '（无标题）'}
                </div>
                {coverCol && row[coverCol.id] ? (
                  <div style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {String(row[coverCol.id])}
                  </div>
                ) : null}
                {extraCols.map((c) => {
                  const v = formatCellValue(c, row[c.id]);
                  if (!v) return null;
                  return (
                    <div key={c.id} style={{ fontSize: 11, color: 'var(--editor-text-muted, #64748b)', display: 'flex', gap: 4 }}>
                      <span style={{ flexShrink: 0 }}>{c.name}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</span>
                    </div>
                  );
                })}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}