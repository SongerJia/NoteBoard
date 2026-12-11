// 任务中心弹窗：新增、勾选完成、删除、清空已完成；可关联当前文档

import { useState } from 'react';
import { CheckSquare, Trash2, ListChecks, Plus, Check } from 'lucide-react';
import { useTasksStore } from './tasksStore';
import { useWindowStore } from '../../stores/windowStore';

export function TasksPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const addTask = useTasksStore((s) => s.addTask);
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const removeTask = useTasksStore((s) => s.removeTask);
  const clearDone = useTasksStore((s) => s.clearDone);

  const activeKey = useWindowStore((s) => s.activeKey);
  const activeDoc = useWindowStore((s) => s.tabs.find((tab) => tab.key === s.activeKey));
  const activePath = activeDoc?.path ?? undefined;
  const [text, setText] = useState('');

  if (!isOpen) return null;

  const doneCount = tasks.filter((task) => task.done).length;

  return (
    <div
      role="dialog"
      aria-label="任务中心"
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
          width: 'min(480px, 92vw)',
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
            <CheckSquare size={15} color="var(--accent-strong)" />
            任务中心
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>
              {tasks.length - doneCount} 项待办 · {doneCount} 项已完成
            </span>
            <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
              关闭
            </button>
          </div>
        </div>

        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && text.trim()) {
                  addTask(text, activePath);
                  setText('');
                }
              }}
              placeholder={activePath ? `添加任务（关联当前文档）` : '添加任务'}
              style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 10px', fontSize: 13, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            />
            <button
              type="button"
              className="nb-btn nb-btn-secondary"
              onClick={() => {
                if (!text.trim()) return;
                addTask(text, activePath);
                setText('');
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Plus size={13} />
              添加
            </button>
          </div>

          {tasks.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有任务，输入文字回车即可添加。</div>
          )}

          {tasks.map((task) => (
            <div
              key={task.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 8px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--editor-bg)',
              }}
            >
              <button
                type="button"
                onClick={() => toggleTask(task.id)}
                aria-label={task.done ? '标记为未完成' : '标记为已完成'}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 4,
                  border: `1px solid ${task.done ? 'var(--success-500)' : 'var(--editor-border)'}`,
                  background: task.done ? 'var(--success-500)' : 'transparent',
                  cursor: 'pointer',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {task.done && <Check size={11} color="#fff" />}
              </button>
              <span
                style={{
                  flex: 1,
                  fontSize: 13,
                  color: task.done ? 'var(--editor-text-muted)' : 'var(--editor-text)',
                  textDecoration: task.done ? 'line-through' : 'none',
                }}
              >
                {task.title}
              </span>
              {task.docPath && <ListChecks size={12} color="var(--editor-text-muted)" />}
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => removeTask(task.id)} style={{ fontSize: 11 }}>
                <Trash2 size={11} />
              </button>
            </div>
          ))}

          {doneCount > 0 && (
            <button type="button" className="nb-btn nb-btn-soft" onClick={clearDone} style={{ alignSelf: 'flex-end', fontSize: 12 }}>
              清空已完成（{doneCount}）
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
