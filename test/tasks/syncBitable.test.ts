// 任务 ↔ 多维表格 双向字段级合并（纯合并逻辑）

import { describe, expect, it } from 'vitest';
import { createDefaultBitableDocument, parseBitableDocument, serializeBitableDocument } from '../../src/features/bitable/bitableConverter';
import { mergeTasksIntoBitable } from '../../src/features/tasks/syncTasksToBitable';
import type { Task } from '../../src/features/tasks/tasksStore';

let tsCounter = 10000;

function task(over: Partial<Task>): Task {
  return {
    id: 't1',
    title: '写周报',
    done: false,
    createdAt: 1,
    priority: 'normal',
    updatedAt: tsCounter++,
    ...over,
  };
}

function freshDoc() {
  const doc = createDefaultBitableDocument('测试任务表');
  doc.rows = [];
  return doc;
}

const colId = (doc: ReturnType<typeof freshDoc>, key: string) => doc.columns.find((c) => c.key === key)!.id;

describe('mergeTasksIntoBitable', () => {
  it('按 task id 写入名称/状态/优先级/截止日期', () => {
    const doc = freshDoc();
    const { doc: merged, synced } = mergeTasksIntoBitable(doc, [
      task({ id: 'a', title: '写周报', done: true, priority: 'high', dueDate: '2026-12-20' }),
      task({ id: 'b', title: '回邮件', done: false, priority: 'low' }),
    ]);

    expect(synced).toBe(2);
    expect(merged.rows).toHaveLength(2);

    const rowA = merged.rows.find((row) => row.id === 'task-a')!;
    expect(rowA[colId(merged, 'name')]).toBe('写周报');
    expect(rowA[colId(merged, 'status')]).toBe('opt_done');
    expect(rowA[colId(merged, 'priority')]).toBe('p_p0');
    expect(rowA[colId(merged, 'dueDate')]).toBe('2026-12-20');

    const rowB = merged.rows.find((row) => row.id === 'task-b')!;
    expect(rowB[colId(merged, 'status')]).toBe('opt_todo');
    expect(rowB[colId(merged, 'priority')]).toBe('p_p2');
    expect(rowB[colId(merged, 'dueDate')]).toBe('');
  });

  it('写入开始日期到开始列', () => {
    const doc = freshDoc();
    const { doc: merged } = mergeTasksIntoBitable(doc, [task({ id: 'a', title: '写周报', startDate: '2026-12-01' })]);
    const row = merged.rows.find((row) => row.id === 'task-a')!;
    expect(row[colId(merged, 'startDate')]).toBe('2026-12-01');
  });

  it('重复同步是幂等的（不新增行，任务更新更晚时覆盖）', () => {
    const doc = freshDoc();
    const t1 = task({ id: 'a', title: '写周报' });
    const first = mergeTasksIntoBitable(doc, [t1]);
    // 任务更新更晚：新标题应覆盖（updatedAt 需大于同步设置的 Date.now()）
    const t2 = task({ id: 'a', title: '写周报（改）', updatedAt: Date.now() + 100000 });
    const second = mergeTasksIntoBitable(first.doc, [t2]);

    expect(second.doc.rows).toHaveLength(1);
    const row = second.doc.rows[0];
    expect(row[colId(second.doc, 'name')]).toBe('写周报（改）');
    expect(second.conflicts).toBe(0);
  });

  it('任务删除后清理对应的同步行，但保留手工行', () => {
    const doc = freshDoc();
    doc.rows.push({ id: 'manual-1' });
    const first = mergeTasksIntoBitable(doc, [task({ id: 'a' }), task({ id: 'b' })]);
    const second = mergeTasksIntoBitable(first.doc, [task({ id: 'a' })]);

    expect(second.removed).toBe(1);
    expect(second.doc.rows.map((row) => row.id).sort()).toEqual(['manual-1', 'task-a']);
  });

  it('表格缺列时不崩溃，只写存在的列', () => {
    const doc = freshDoc();
    doc.columns = doc.columns.filter((column) => column.key !== 'status' && column.key !== 'notes');
    const { doc: merged } = mergeTasksIntoBitable(doc, [task({ id: 'a', title: '仅名称' })]);

    const row = merged.rows[0];
    expect(row[colId(merged, 'name')]).toBe('仅名称');
    expect(Object.keys(row)).not.toContain('col_status');
  });

  it('序列化可往返解析（写回文档格式）', () => {
    const doc = freshDoc();
    const { doc: merged } = mergeTasksIntoBitable(doc, [task({ id: 'a' })]);
    const roundTrip = parseBitableDocument(serializeBitableDocument(merged));
    expect(roundTrip.rows[0].id).toBe('task-a');
  });

  // ── 双向字段级合并 ──

  it('表格更新更晚：保留表格值，不覆盖（冲突计数）', () => {
    const doc = freshDoc();
    doc.rows.push({ id: 'task-a', col_name: '表格改A', _updatedAt: 99999 });
    const t = task({ id: 'a', title: '任务A', updatedAt: 10000 });
    const result = mergeTasksIntoBitable(doc, [t]);

    expect(result.synced).toBe(0);
    expect(result.conflicts).toBe(1);
    expect(doc.rows[0].col_name).toBe('表格改A'); // 表格值保留
  });

  it('任务更新更晚：任务值覆盖表格', () => {
    const doc = freshDoc();
    doc.rows.push({ id: 'task-a', col_name: '旧标题', _updatedAt: 10000 });
    const t = task({ id: 'a', title: '新标题', updatedAt: 99999 });
    const result = mergeTasksIntoBitable(doc, [t]);

    expect(result.synced).toBe(1);
    expect(result.conflicts).toBe(0);
    expect(doc.rows[0].col_name).toBe('新标题');
  });

  it('新建任务：创建新行', () => {
    const doc = freshDoc();
    const result = mergeTasksIntoBitable(doc, [task({ id: 'a', title: '任务A', updatedAt: 99999 })]);

    expect(result.synced).toBe(1);
    expect(result.conflicts).toBe(0);
    expect(doc.rows).toHaveLength(1);
    expect(doc.rows[0].id).toBe('task-a');
    expect(doc.rows[0].col_name).toBe('任务A');
  });

  it('备注字段每次同步都更新（去掉 !existing 限制）', () => {
    const doc = freshDoc();
    doc.rows.push({ id: 'task-a', col_name: '任务A', _updatedAt: 10000, col_notes: '旧备注' });
    const t = task({ id: 'a', title: '任务A', docPath: '/new/doc.md', updatedAt: 99999 });
    const result = mergeTasksIntoBitable(doc, [t]);

    expect(result.synced).toBe(1);
    expect(doc.rows[0].col_notes).toBe('来自任务中心 · 关联文档：/new/doc.md');
  });

  it('表格更新更晚时，备注也不覆盖', () => {
    const doc = freshDoc();
    doc.rows.push({ id: 'task-a', col_name: '任务A', _updatedAt: 99999, col_notes: '表格备注' });
    const t = task({ id: 'a', title: '任务A', docPath: '/new/doc.md', updatedAt: 10000 });
    const result = mergeTasksIntoBitable(doc, [t]);

    expect(result.conflicts).toBe(1);
    expect(doc.rows[0].col_notes).toBe('表格备注');
  });

  it('表格更新更晚时，任务被删除的行仍会被清理', () => {
    const doc = freshDoc();
    doc.rows.push(
      { id: 'task-a', col_name: '任务A', _updatedAt: 99999 }, // 表格更新更晚，但任务已删
      { id: 'task-b', col_name: '任务B', _updatedAt: 10000 },
    );
    const t = task({ id: 'b', title: '任务B', updatedAt: 99999 });
    const result = mergeTasksIntoBitable(doc, [t]);

    expect(result.removed).toBe(1);
    expect(doc.rows).toHaveLength(1);
    expect(doc.rows[0].id).toBe('task-b');
  });
});
