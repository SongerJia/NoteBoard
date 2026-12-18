// NoteBoard 多维表格「公式」字段：用 {列名} 引用同行其它列做四则运算，显示结果（只读）
//
// 表达式例：{单价} * {数量}、({a} + {b}) / 2
// 非数字引用按 0 处理；引用不存在返回 '#引用不存在'；语法错误返回 '#公式错误'。

import type { BitableColumn, BitableRow } from './bitableTypes';

/** 简单四则运算求值（支持 + - * / 与括号），失败返回 null */
export function evalExpression(expr: string): number | null {
  let i = 0;
  const s = expr;
  const skip = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    for (;;) {
      skip();
      const c = s[i];
      if (c === '+' || c === '-') {
        i++;
        const right = parseTerm();
        if (right === null) return null;
        left = c === '+' ? left + right : left - right;
      } else {
        return left;
      }
    }
  };
  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    for (;;) {
      skip();
      const c = s[i];
      if (c === '*' || c === '/') {
        i++;
        const right = parseFactor();
        if (right === null) return null;
        if (c === '/') {
          if (right === 0) return null;
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        return left;
      }
    }
  };
  const parseFactor = (): number | null => {
    skip();
    if (s[i] === '(') {
      i++;
      const v = parseExpr();
      if (v === null) return null;
      skip();
      if (s[i] !== ')') return null;
      i++;
      return v;
    }
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };

  const result = parseExpr();
  skip();
  if (result === null || i !== s.length || !Number.isFinite(result)) return null;
  return result;
}

/** 计算某行的公式字段显示文本 */
export function formulaValue(column: BitableColumn, row: BitableRow, columns: BitableColumn[]): string {
  const expr = (column.formula ?? '').trim();
  if (!expr) return '';
  let missing = false;
  const substituted = expr.replace(/\{([^{}]+)\}/g, (_match, rawName: string) => {
    const ref = columns.find((c) => c.name === rawName.trim());
    if (!ref) {
      missing = true;
      return '0';
    }
    const num = Number(row[ref.id]);
    return Number.isFinite(num) ? String(num) : '0';
  });
  if (missing) return '#引用不存在';
  const value = evalExpression(substituted);
  if (value === null) return '#公式错误';
  return String(Math.round(value * 1e6) / 1e6);
}