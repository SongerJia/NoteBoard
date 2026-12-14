// 任务中心弹窗：新增、勾选完成、删除、清空已完成；支持到期日、优先级、关联文档跳转
//
// 体验升级（S23）：逾期/今天优先排序、优先级标记、已完成折叠、点击「文档」图标跳回原文。

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, Trash2, ListChecks, Plus, Check, ChevronDown, ChevronRight, CalendarDays, LayoutGrid, Table2, FolderOpen } from 'lucide-react';
import { useTasksStore, isDueToday, isOverdue, type Task, type TaskPriority } from './tasksStore';
import { loadTaskBitableTarget, saveTaskBitableTarget, clearTaskBitableTarget, locateTaskInBitable, loadSyncStatus, type TaskBitableTarget } from './taskBitableTarget';
import { useWindowStore } from '../../stores/windowStore';
import { useDocumentStore } from '../../stores/documentStore';
import { useLayoutStore } from '../../stores/layoutStore';
import { useSharedReadonly } from '../account/sharedReadonly';
import { openSearchResult } from '../localSearch/openResult';
import { extractDocTasks } from './docTasks';
import { revealDocTask } from './revealDocTask';
import { toggleDocTask } from './toggleDocTask';
import { showToast } from '../../stores/toastStore';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { pathExists } from '../../core/ipc/commands';

const PRIORITY_LABEL: Record<TaskPriority, string> = { low: '低', normal: '中', high: '高' };
const PRIORITY_COLOR: Record<TaskPriority, string> = {
  low: 'var(--editor-text-muted)',
  normal: 'var(--accent-strong)',
  high: 'var(--warning-600)',
};

/** 排序权重：逾期 0 → 今天 1 → 未来 2 → 无日期 3；同组内优先级高→低，再按创建时间新→旧 */
function sortWeight(task: Task): [number, number, number] {
  const now = new Date();
  const bucket = isOverdue(task, now) ? 0 : isDueToday(task, now) ? 1 : task.dueDate ? 2 : 3;
  const priorityRank = task.priority === 'high' ? 0 : task.priority === 'normal' ? 1 : 2;
  return [bucket, priorityRank, -task.createdAt];
}

export function TasksPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const addTask = useTasksStore((s) => s.addTask);
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const removeTask = useTasksStore((s) => s.removeTask);
  const clearDone = useTasksStore((s) => s.clearDone);

  const activeDoc = useWindowStore((s) => s.tabs.find((tab) => tab.key === s.activeKey));
  const activePath = activeDoc?.path ?? undefined;
  const activeKey = useWindowStore((s) => s.activeKey);
  // 当前文档正文（用于聚合 `- [ ]` 待办）：取 store 镜像，避免每次订阅编辑器内核
  const activeContent = useDocumentStore((s) => (activeKey ? s.getDocument(activeKey)?.content ?? '' : ''));
  // 只读场景（文件只读 / 网页共享只读 / 沉浸阅读）不允许回写正文
  const docReadonly = useDocumentStore((s) => (activeKey ? s.getDocument(activeKey)?.readonly ?? false : false));
  const readingMode = useLayoutStore((s) => s.readingMode);
  const sharedReadonly = useSharedReadonly(activeKey ?? '');
  const readOnly = docReadonly || readingMode || sharedReadonly;

  const [text, setText] = useState('');
  const [syncing, setSyncing] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);

  // 从标题栏等入口打开且当前没有任务时，直接把焦点放到输入框，方便立即新建
  useEffect(() => {
    if (!isOpen) return;
    if (useTasksStore.getState().tasks.length > 0) return;
    const timer = window.setTimeout(() => addInputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [isOpen]);
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [dueDate, setDueDate] = useState('');
  const [showDone, setShowDone] = useState(false);
  // 联动表格目标：同步成功后记住，用于任务行「在表格中查看」
  const [tableTarget, setTableTarget] = useState<TaskBitableTarget | null>(() => loadTaskBitableTarget());
  // 选择目标表格的弹窗开关
  const [selectTargetOpen, setSelectTargetOpen] = useState(false);
  // 同步状态：上次同步时间与同步时任务数
  const [syncStatus, setSyncStatus] = useState<{ lastSyncedAt: number; lastSyncedCount: number } | null>(() => loadSyncStatus());
  useEffect(() => {
    if (!isOpen) return;
    setTableTarget(loadTaskBitableTarget());
    setSyncStatus(loadSyncStatus());
  }, [isOpen]);

  // 已打开的多维表格列表（用于目标选择器）
  const openedBitables = useMemo(() => {
    return useWindowStore.getState().tabs.filter((tab) => tab.kind === 'bitable' && !tab.toolKind);
  }, [tableTarget, isOpen]);

  // 从文件选择 .bitable 文件
  const pickBitableFile = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        title: '选择任务表格',
        filters: [{ name: 'NoteBoard 多维表格', extensions: ['bitable'] }],
      });
      if (!selected || Array.isArray(selected)) return;
      const path = selected as string;
      // 校验文件存在
      try {
        const exists = await pathExists(path);
        if (!exists.exists) {
          showToast('文件不存在，请重新选择', 'error');
          return;
        }
      } catch {
        // 校验失败仍尝试打开
      }
      const { openDocument } = await import('../editor-code/orchestration/openDocument');
      const opened = await openDocument(path);
      if (opened === 'failed') {
        showToast('打开表格失败', 'error');
        return;
      }
      const tab = useWindowStore.getState().tabs.find((t) => t.path && t.path === path);
      if (!tab) return;
      saveTaskBitableTarget({
        key: tab.key,
        path: tab.path,
        displayName: tab.displayName,
        title: '多维表格',
      });
      setTableTarget(loadTaskBitableTarget());
      showToast(`已指定同步目标：${tab.displayName}`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '选择表格失败', 'error');
    }
  };

  // 从已打开的表格中选择
  const pickOpenedBitable = (tab: { key: string; path: string | null; displayName: string }) => {
    saveTaskBitableTarget({
      key: tab.key,
      path: tab.path ?? null,
      displayName: tab.displayName,
      title: '多维表格',
    });
    setTableTarget(loadTaskBitableTarget());
    setSelectTargetOpen(false);
    showToast(`已指定同步目标：${tab.displayName}`, 'success');
  };

  // 清除指定目标（回退自动选择）
  const clearTarget = () => {
    clearTaskBitableTarget();
    setTableTarget(null);
    setSelectTargetOpen(false);
    showToast('已清除指定目标，将自动选择表格', 'info');
  };

  // 表格 → 任务：打开面板时按时间戳回读（仅当目标表格已打开时生效）
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void import('./syncTasksToBitable')
      .then((mod) => mod.pullTasksFromBitable())
      .then((result) => {
        if (!cancelled && result.updated > 0) {
          showToast(`已从表格回读 ${result.updated} 项任务`, 'info');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOpen]);
  // 勾选正文待办后的乐观隐藏（正文镜像有 500ms 防抖，先让列表立即响应）
  const [pendingDoneKeys, setPendingDoneKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    // 正文更新（含自动保存/外部重载）后清空乐观状态，回到真实内容
    setPendingDoneKeys(new Set());
  }, [activeContent]);

  const now = useMemo(() => new Date(), [tasks]);

  // 正文里的未完成待办（仅 Markdown 文档）；最多列 50 条，避免超长文档刷屏
  const docOpenTasks = useMemo(() => {
    if (!activeKey || activeDoc?.kind !== 'markdown') return [];
    return extractDocTasks(activeContent)
      .filter((item) => !item.done && !pendingDoneKeys.has(`${item.line}:${item.text}`))
      .slice(0, 50);
  }, [activeKey, activeDoc?.kind, activeContent, pendingDoneKeys]);

const toggleDocItem = (line: number, text: string) => {
    if (!activeKey || readOnly) return;
    const ok = toggleDocTask(activeKey, line, text);
    if (!ok) {
      showToast('无法写入正文：编辑器尚未就绪，请稍后重试', 'warning');
      return;
    }
    setPendingDoneKeys((prev) => new Set(prev).add(`${line}:${text}`));
  };

  const jumpToDocTask = (line: number, text: string) => {
    if (!activeKey) return;
    onClose();
    const ok = revealDocTask(activeKey, line, text);
    // 编辑器可能处于懒加载/模式切换中，稍后再试一次
    if (!ok) window.setTimeout(() => revealDocTask(activeKey, line, text), 260);
  };

  const { openTasks, doneTasks, overdueCount, todayCount } = useMemo(() => {
    const open = tasks.filter((t) => !t.done);
    const done = tasks.filter((t) => t.done);
    open.sort((a, b) => {
      const wa = sortWeight(a);
      const wb = sortWeight(b);
      for (let i = 0; i < 3; i++) {
        if (wa[i] !== wb[i]) return wa[i] - wb[i];
      }
      return 0;
    });
    return {
      openTasks: open,
      doneTasks: done.sort((a, b) => b.createdAt - a.createdAt),
      overdueCount: open.filter((t) => isOverdue(t, now)).length,
      todayCount: open.filter((t) => isDueToday(t, now)).length,
    };
  }, [tasks, now]);

  // 命令面板等入口打开弹窗时焦点可能不在弹窗内，补全局 Esc 关闭
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // 单向同步到多维表格：当前表格优先，没有就自动新建（任务为准，表格手工改动会被覆盖）
  const syncToBitable = async () => {
    const tasks = useTasksStore.getState().tasks;
    if (tasks.length === 0) {
      showToast('没有任务可同步', 'info');
      return;
    }
    setSyncing(true);
    try {
      const { syncTasksToBitable } = await import('./syncTasksToBitable');
      const result = await syncTasksToBitable(tasks);
      setTableTarget(loadTaskBitableTarget());
      const extra = result.removed > 0 ? `，清理 ${result.removed} 行` : '';
      if (result.conflicts > 0) {
        const conflictExtra = `；${result.conflicts} 项以表格为准（表格更新更晚，已保留表格值）`;
        showToast(
          `已同步 ${result.synced} 项到「${result.title}」${result.created ? '（新建表格）' : ''}${extra}${conflictExtra}；记得 Ctrl+S 保存`,
          'warning',
        );
      } else {
        showToast(
          `已同步 ${result.synced} 项到「${result.title}」${result.created ? '（新建表格）' : ''}${extra}；记得 Ctrl+S 保存`,
          'success',
        );
      }
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '同步失败', 'error');
    } finally {
      setSyncing(false);
    }
  };

  if (!isOpen) return null;

  const submit = () => {
    if (!text.trim()) return;
    addTask(text, activePath, { priority, dueDate: dueDate || undefined });
    setText('');
    setDueDate('');
  };

  const rowStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '7px 8px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--editor-bg)',
  } as const;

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
          width: 'min(560px, 92vw)',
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
              {openTasks.length} 项待办
              {overdueCount > 0 && <span style={{ color: 'var(--danger-600, #dc2626)' }}> · {overdueCount} 项逾期</span>}
              {todayCount > 0 && <span> · {todayCount} 项今天到期</span>}
              {doneTasks.length > 0 && <span> · {doneTasks.length} 项已完成</span>}
            </span>
            {syncStatus && (
              tasks.length !== syncStatus.lastSyncedCount ? (
                <span style={{ fontSize: 11, color: 'var(--warning-600)' }} title={`上次同步：${new Date(syncStatus.lastSyncedAt).toLocaleString('zh-CN')}`}>
                  · 有未同步变更
                </span>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }} title={`上次同步：${new Date(syncStatus.lastSyncedAt).toLocaleString('zh-CN')}`}>
                  · 已同步
                </span>
              )
            )}
            {!syncStatus && <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>· 未同步过</span>}
            <button
              type="button"
              className="nb-btn nb-btn-soft"
              onClick={() => setSelectTargetOpen(true)}
              style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              title={tableTarget ? `当前目标：${tableTarget.displayName}` : '选择同步目标表格'}
            >
              <FolderOpen size={13} />
              选择表格
            </button>
            <button
              type="button"
              className="nb-btn nb-btn-soft"
              disabled={syncing}
              onClick={() => void syncToBitable()}
              style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <LayoutGrid size={13} />
              {syncing ? '同步中…' : '同步到表格'}
            </button>
            <button type="button" className="nb-btn nb-btn-soft" onClick={onClose} style={{ fontSize: 12 }}>
              关闭
            </button>
          </div>
        </div>

        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          {/* 新增：标题 + 优先级 + 到期日 */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
<input
              ref={addInputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
              }}
              placeholder={activePath ? '添加任务（关联当前文档）' : '添加任务'}
              style={{ flex: '1 1 220px', border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 10px', fontSize: 13, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            />
            <select
              aria-label="优先级"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            >
              <option value="low">低</option>
              <option value="normal">中</option>
              <option value="high">高</option>
            </select>
            <input
              type="date"
              aria-label="到期日"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            />
            <button
              type="button"
              className="nb-btn nb-btn-secondary"
              onClick={submit}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Plus size={13} />
              添加
            </button>
          </div>

{/* 正文里的待办（`- [ ]`）：勾选写回正文，点击文本定位 */}
          {docOpenTasks.length > 0 && (
            <>
              <div style={{ marginTop: 4, fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>
                本文待办 · {docOpenTasks.length}
              </div>
              {docOpenTasks.map((item, index) => (
                <div
                  key={`${item.line}-${index}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 8px',
                    paddingLeft: 8 + Math.min(item.indent, 12),
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--editor-bg)',
                    border: '1px solid var(--editor-border)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => toggleDocItem(item.line, item.text)}
                    disabled={readOnly}
                    aria-label={readOnly ? '只读状态不可勾选' : '在正文里标记为已完成'}
                    title={readOnly ? '只读状态不可勾选' : '在正文里标记为已完成'}
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 3,
                      border: '1px solid var(--editor-border)',
                      background: 'transparent',
                      cursor: readOnly ? 'not-allowed' : 'pointer',
                      opacity: readOnly ? 0.5 : 1,
                      flexShrink: 0,
                      padding: 0,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => jumpToDocTask(item.line, item.text)}
                    title="定位到正文中的这一行"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13,
                      color: 'var(--editor-text)',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.text}
                  </button>
                  <span style={{ fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}>L{item.line}</span>
                </div>
              ))}
            </>
          )}

          {tasks.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有任务，输入文字回车即可添加。</div>
          )}

          {openTasks.map((task) => (
            <div key={task.id} style={rowStyle}>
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
                title={PRIORITY_LABEL[task.priority]}
                style={{ width: 6, height: 6, borderRadius: '50%', background: PRIORITY_COLOR[task.priority], flexShrink: 0 }}
              />
              <span style={{ flex: 1, fontSize: 13, color: 'var(--editor-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {task.title}
              </span>
              {task.dueDate && (
                <span
                  style={{
                    fontSize: 11,
                    padding: '1px 6px',
                    borderRadius: 10,
                    whiteSpace: 'nowrap',
                    color: isOverdue(task, now) || isDueToday(task, now) ? 'var(--danger-600, #dc2626)' : 'var(--editor-text-muted)',
                    background: isOverdue(task, now) || isDueToday(task, now) ? 'rgba(220, 38, 38, 0.1)' : 'transparent',
                  }}
                >
                  <CalendarDays size={10} style={{ marginRight: 2, verticalAlign: '-1px' }} />
                  {task.dueDate.slice(5)}
                </span>
              )}
              {task.docPath && (
                <button
                  type="button"
                  title="打开关联文档"
                  aria-label="打开关联文档"
                  className="nb-btn nb-btn-soft"
                  onClick={() => {
                    onClose();
                    void openSearchResult(task.docPath as string, false);
                  }}
                  style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center' }}
                >
                  <ListChecks size={12} />
                </button>
              )}
              {tableTarget && (
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => void locateTaskInBitable(task.id)}
                  aria-label={`在「${tableTarget.title}」中查看`}
                  title={`在「${tableTarget.title}」中查看`}
                  style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center' }}
                >
                  <Table2 size={11} />
                </button>
              )}
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => removeTask(task.id)} aria-label="删除任务" style={{ fontSize: 11 }}>
                <Trash2 size={11} />
              </button>
            </div>
          ))}

          {doneTasks.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button
                type="button"
                className="nb-btn nb-btn-soft"
                onClick={() => setShowDone((v) => !v)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start', fontSize: 12 }}
              >
                {showDone ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                已完成（{doneTasks.length}）
              </button>
              {showDone &&
                doneTasks.map((task) => (
                  <div key={task.id} style={{ ...rowStyle, opacity: 0.75 }}>
                    <button
                      type="button"
                      onClick={() => toggleTask(task.id)}
                      aria-label="标记为未完成"
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: 4,
                        border: '1px solid var(--success-500)',
                        background: 'var(--success-500)',
                        cursor: 'pointer',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Check size={11} color="#fff" />
                    </button>
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--editor-text-muted)', textDecoration: 'line-through', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {task.title}
                    </span>
                    {tableTarget && (
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => void locateTaskInBitable(task.id)}
                  aria-label={`在「${tableTarget.title}」中查看`}
                  title={`在「${tableTarget.title}」中查看`}
                  style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center' }}
                >
                  <Table2 size={11} />
                </button>
              )}
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => removeTask(task.id)} aria-label="删除任务" style={{ fontSize: 11 }}>
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              <button type="button" className="nb-btn nb-btn-soft" onClick={clearDone} style={{ alignSelf: 'flex-end', fontSize: 12 }}>
                清空已完成（{doneTasks.length}）
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 选择目标表格弹窗 */}
      {selectTargetOpen && (
        <div
          role="dialog"
          aria-label="选择同步目标"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSelectTargetOpen(false);
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectTargetOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 16, 18, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9200,
          }}
        >
          <div
            style={{
              width: 'min(420px, 92vw)',
              maxHeight: '70vh',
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
                <Table2 size={15} color="var(--accent-strong)" />
                选择同步目标表格
              </span>
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => setSelectTargetOpen(false)} style={{ fontSize: 12 }}>
                关闭
              </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
              {tableTarget && (
                <div
                  style={{
                    padding: '8px 10px',
                    marginBottom: 8,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--toolbar-hover)',
                    fontSize: 12,
                    color: 'var(--editor-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>当前目标：{tableTarget.displayName}</span>
                  <button type="button" className="nb-btn nb-btn-soft" onClick={clearTarget} style={{ fontSize: 11 }}>
                    清除
                  </button>
                </div>
              )}
              {openedBitables.length === 0 && !tableTarget && (
                <div style={{ padding: '12px 8px', fontSize: 12, color: 'var(--editor-text-muted)' }}>
                  没有已打开的多维表格，点击下方「从文件选择」指定一个。
                </div>
              )}
              {openedBitables.map((tab) => {
                const isCurrent = tableTarget?.key === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => pickOpenedBitable(tab)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      marginBottom: 4,
                      borderRadius: 'var(--radius-sm)',
                      border: isCurrent ? '1px solid var(--accent-strong)' : '1px solid var(--editor-border)',
                      background: isCurrent ? 'var(--toolbar-active)' : 'var(--editor-bg)',
                      cursor: 'pointer',
                      fontSize: 12,
                      color: 'var(--editor-text)',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.displayName}</span>
                    {isCurrent && <Check size={13} color="var(--accent-strong)" />}
                  </button>
                );
              })}
            </div>
            <div style={{ padding: '10px 16px', borderTop: '1px solid var(--editor-border)', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="nb-btn nb-btn-primary" onClick={() => void pickBitableFile()} style={{ fontSize: 12 }}>
                从文件选择
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
