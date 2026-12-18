import { describe, expect, it } from 'vitest';
import { evalExpression, formulaValue } from '../../src/features/bitable/bitableFormula';
import type { BitableColumn, BitableRow } from '../../src/features/bitable/bitableTypes';

describe('evalExpression 四则运算', () => {
  it('运算优先级与括号', () => {
    expect(evalExpression('2 + 3 * 4')).toBe(14);
    expect(evalExpression('(2 + 3) * 4')).toBe(20);
    expect(evalExpression('10 / 4')).toBe(2.5);
  });

  it('非法表达式返回 null', () => {
    expect(evalExpression('2 +')).toBeNull();
    expect(evalExpression('1 / 0')).toBeNull();
    expect(evalExpression('abc')).toBeNull();
  });
});

describe('formulaValue 公式字段', () => {
  const columns: BitableColumn[] = [
    { id: 'c_price', key: 'price', name: '单价', type: 'number' },
    { id: 'c_count', key: 'count', name: '数量', type: 'number' },
    { id: 'c_total', key: 'total', name: '总额', type: 'formula', formula: '{单价} * {数量}' },
  ];
  const row: BitableRow = { id: 'r1', c_price: 12.5, c_count: 4 };

  it('按 {列名} 引用计算', () => {
    expect(formulaValue(columns[2], row, columns)).toBe('50');
  });

  it('引用不存在的列返回提示', () => {
    const bad: BitableColumn = { ...columns[2], formula: '{不存在} + 1' };
    expect(formulaValue(bad, row, columns)).toBe('#引用不存在');
  });
});