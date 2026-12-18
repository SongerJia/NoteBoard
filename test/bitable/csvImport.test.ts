import { describe, expect, it } from 'vitest';
import { detectDelimiter, inferColumnType, importCsvIntoDocument, parseDelimited } from '../../src/features/bitable/bitableCsvImport';
import { createDefaultBitableDocument } from '../../src/features/bitable/bitableConverter';

describe('CSV 解析', () => {
  it('逗号 / 引号 / 转义 / 换行', () => {
    const rows = parseDelimited('name,note\n"张三","带,逗号"\n"李四","他说 ""你好"""');
    expect(rows[0]).toEqual(['name', 'note']);
    expect(rows[1]).toEqual(['张三', '带,逗号']);
    expect(rows[2]).toEqual(['李四', '他说 "你好"']);
  });

  it('TSV 自动探测分隔符', () => {
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    const rows = parseDelimited('a\tb\n1\t2');
    expect(rows[1]).toEqual(['1', '2']);
  });
});

describe('列类型推断', () => {
  it('数字 / 日期 / 复选 / 文本', () => {
    expect(inferColumnType(['1', '2.5', '3'])).toBe('number');
    expect(inferColumnType(['2026-01-01', '2026/02/02'])).toBe('date');
    expect(inferColumnType(['true', 'false', '是'])).toBe('checkbox');
    expect(inferColumnType(['abc', '1'])).toBe('text');
    expect(inferColumnType(['', ''])).toBe('text');
  });
});

describe('importCsvIntoDocument', () => {
  it('新建列并追加行，按类型转换值', () => {
    const doc = createDefaultBitableDocument();
    const csv = '姓名,年龄,生日,已完成\n张三,18,2026-01-01,true\n李四,20,2026-02-02,false';
    const result = importCsvIntoDocument(doc, csv);
    expect(result.addedColumns).toBe(4);
    expect(result.addedRows).toBe(2);
    expect(result.doc.columns.length).toBe(doc.columns.length + 4);
    expect(result.doc.rows.length).toBe(doc.rows.length + 2);
    const nameCol = result.doc.columns.find((c) => c.name === '姓名');
    const ageCol = result.doc.columns.find((c) => c.name === '年龄');
    const bdayCol = result.doc.columns.find((c) => c.name === '生日');
    const doneCol = result.doc.columns.find((c) => c.name === '已完成');
    expect(ageCol?.type).toBe('number');
    expect(bdayCol?.type).toBe('date');
    expect(doneCol?.type).toBe('checkbox');
    const added = result.doc.rows[result.doc.rows.length - 1];
    expect(added[nameCol!.id]).toBe('李四');
    expect(added[ageCol!.id]).toBe(20);
    expect(added[doneCol!.id]).toBe(false);
  });

  it('表头同名时复用已有列', () => {
    const doc = createDefaultBitableDocument();
    const existing = doc.columns[0];
    const csv = `${existing.name},额外列\n值1,值2`;
    const result = importCsvIntoDocument(doc, csv);
    expect(result.addedColumns).toBe(1);
    const lastRow = result.doc.rows[result.doc.rows.length - 1];
    expect(lastRow[existing.id]).toBe('值1');
  });
});