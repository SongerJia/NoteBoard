// 任务 → 多维表格 单向同步（纯合并逻辑）

import { describe, expect, it } from 'vitest';
import { createDefaultBitableDocument, parseBitableDocument, serializeBitableDocument } from '../../src/features/bitable/bitableConverter';
import { mergeTasksIntoBitable } from '../../src/features/tasks/syncTasksToBitable';
import type { Task } from '../../src/features/tasks/tasksStore';

function task(over: Partial<Task>): Task {
  return {
    id: 't1',
    title: '写周报',
    done: false,
    createdAt: 1,
    priority: 'normal',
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

  it('重复同步是幂等的（不新增行）', () => {
    const doc = freshDoc();
    const tasks = [task({ id: 'a', title: '写周报' })];
    const first = mergeTasksIntoBitable(doc, tasks);
    const second = mergeTasksIntoBitable(first.doc, [{ ...tasks[0], title: '写周报（改）' }]);

    expect(second.doc.rows).toHaveLength(1);
    const row = second.doc.rows[0];
    expect(row[colId(second.doc, 'name')]).toBe('写周报（改）');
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
});