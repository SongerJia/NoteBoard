// NoteBoard 多维表格 CSV/TSV 导入
//
// 规则：首行作表头；逐列按内容推断类型（数字 / 日期 / 复选 / 文本）；
// 表头同名则复用已有列（沿用其字段类型），不同则新建列；
// 每行数据用 coerceCellValue 按列类型转换（select 会自动建选项）。
// 所有转换都走已有多维表格的值处理函数，保证导入后的值与手工输入一致。

import {
  DEFAULT_DATE_TIME_CONFIG,
  type BitableColumn,
  type BitableDocument,
  type BitableFieldType,
  type BitableRow,
} from './bitableTypes';
import { coerceCellValue, createId, createRow } from './bitableUtils';

export interface CsvImportResult {
  doc: BitableDocument;
  addedColumns: number;
  addedRows: number;
  warnings: string[];
}

/** 探测分隔符：取第一行里出现最多的 , \t ; */
export function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '';
  const counts: Record<string, number> = { ',': 0, '\t': 0, ';': 0 };
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') { inQuotes = !inQuotes; continue; }
    if (inQuotes) continue;
    if (ch in counts) counts[ch] += 1;
  }
  let best = ',';
  for (const d of [',', '\t', ';']) if (counts[d] > counts[best]) best = d;
  return best;
}

/** 解析 CSV/TSV 文本（支持引号包裹、双引号转义、引号内换行） */
export function parseDelimited(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const d = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') { inQuotes = true; continue; }
    if (ch === d) { row.push(cell); cell = ''; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
      continue;
    }
    cell += ch;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

/** 推断列类型：数字 → 日期 → 复选 → 文本 */
export function inferColumnType(values: string[]): BitableFieldType {
  const vals = values.map((v) => v.trim()).filter((v) => v !== '');
  if (vals.length === 0) return 'text';
  if (vals.every((v) => /^[-+]?\d+(\.\d+)?%?$/.test(v))) return 'number';
  if (vals.every((v) => /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(v))) return 'date';
  if (vals.every((v) => ['true', 'false', 'yes', 'no', '是', '否', '✓', '✔', 'x'].includes(v.toLowerCase()))) return 'checkbox';
  return 'text';
}

function uniqueColumnName(base: string, used: Set<string>): string {
  let name = base;
  let n = 2;
  while (used.has(name)) { name = `${base} ${n}`; n += 1; }
  used.add(name);
  return name;
}

/** 把 CSV 文本导入/追加到已有多维表格文档 */
export function importCsvIntoDocument(doc: BitableDocument, csvText: string): CsvImportResult {
  const warnings: string[] = [];
  const table = parseDelimited(csvText).filter((r) => r.some((c) => c.trim() !== ''));
  if (table.length === 0) {
    return { doc, addedColumns: 0, addedRows: 0, warnings: ['CSV 没有内容'] };
  }
  const headers = table[0].map((h) => h.trim());
  const dataRows = table.slice(1);
  if (dataRows.length === 0) warnings.push('只有表头，没有数据行');

  const columns: BitableColumn[] = [...doc.columns];
  const usedNames = new Set(columns.map((c) => c.name));
  const headerCols: BitableColumn[] = (() => {
    const seen = new Set<string>();
    return headers.map((h, idx) => {
      const baseName = h || `列 ${idx + 1}`;
      // 首次出现：原名命中已有列则复用（沿用其字段类型）
      if (!seen.has(baseName)) {
        seen.add(baseName);
        const existing = columns.find((c) => c.name === baseName);
        if (existing) return existing;
      }
      const name = uniqueColumnName(baseName, usedNames);
      const values = dataRows.map((r) => r[idx] ?? '');
      const type = inferColumnType(values);
      const col: BitableColumn = {
        id: createId('col'),
        key: createId('k'),
        name,
        type,
        width: type === 'text' ? 160 : 140,
      };
      if (type === 'date') col.dateTime = { ...DEFAULT_DATE_TIME_CONFIG };
      columns.push(col);
      return col;
    });
  })();

  const newRows: BitableRow[] = dataRows.map((raw) => {
    const row = createRow(columns);
    for (let c = 0; c < headers.length; c++) {
      const col = headerCols[c];
      // 同一列如已被前面处理过且因 select 扩展发生变化，取最新的
      const liveCol = columns.find((x) => x.id === col.id) ?? col;
      const { value, column } = coerceCellValue(liveCol, raw[c] ?? '');
      if (column) {
        const i = columns.findIndex((x) => x.id === col.id);
        if (i >= 0) columns[i] = column;
      }
      if (value !== null && value !== undefined) row[col.id] = value;
    }
    return row;
  });

  const addedColumns = columns.length - doc.columns.length;
  return {
    doc: { ...doc, columns, rows: [...doc.rows, ...newRows] },
    addedColumns,
    addedRows: newRows.length,
    warnings,
  };
}