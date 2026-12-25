// 任务中心弹窗：待办列表（按优先级倒序、今日高亮）+ 勾选/删除 + 正文待办 + 同步到表格；
// 新增任务改为「新增任务」按钮 → 弹出独立新增表单（标题/优先级/开始日期/结束日期/关联文档）。

import { Fragment, useEffect, useMemo, useState } from 'react';
import { CheckSquare, Plus, Check, Trash2, CalendarDays, ListChecks, ChevronDown, ChevronRight, LayoutGrid, Table2, FolderOpen, Search, Pencil, Link2, X, Repeat, AlarmClock } from 'lucide-react';
import { useTasksStore, isDueToday, isOverdue, todayStr, type Task, type TaskPriority, type TaskRepeat, type TaskSubtask } from './tasksStore';
import { parseAndBuildTask } from './taskCapture';
import { suggestTodaySlot } from './taskSlot';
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

/** 排序由 openTasks useMemo 内联完成：优先级倒序 → 结束日期升序 → 创建时间新→旧 */

export function TasksPanel({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const addTask = useTasksStore((s) => s.addTask);
  const updateTask = useTasksStore((s) => s.updateTask);
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const addSubtask = useTasksStore((s) => s.addSubtask);
  const toggleSubtask = useTasksStore((s) => s.toggleSubtask);
  const removeSubtask = useTasksStore((s) => s.removeSubtask);
  const removeTask = useTasksStore((s) => s.removeTask);
  const clearDone = useTasksStore((s) => s.clearDone);
  const clearDoneBefore = useTasksStore((s) => s.clearDoneBefore);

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

  const [syncing, setSyncing] = useState(false);
  // 列表排序：优先级 / 结束日期 / 开始日期
  const [sortMode, setSortMode] = useState<'priority' | 'dueDate' | 'startDate'>('priority');
  // 任务视图：筛选（今日 / 逾期 / 高优 / 重复 / 有提醒 / 无日期）与分组（优先 / 到期 / 关联文档）
  const [filterMode, setFilterMode] = useState<'all' | 'today' | 'overdue' | 'high' | 'repeat' | 'remind' | 'nodate'>('all');
  const [groupBy, setGroupBy] = useState<'none' | 'priority' | 'due' | 'doc'>('none');
  // 搜索
  const [searchText, setSearchText] = useState('');
  // 任务表单弹窗（新增/编辑共用）：标题/优先级/开始日期/结束日期/关联文档
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [addTitle, setAddTitle] = useState('');
  const [addPriority, setAddPriority] = useState<TaskPriority>('normal');
  const [addStartDate, setAddStartDate] = useState('');
  const [addDueDate, setAddDueDate] = useState('');
  const [addDocPath, setAddDocPath] = useState<string | undefined>(undefined);
  // 重复规则（'' = 不重复）与当日提醒时间（HH:mm，'' = 不提醒）
  const [addRepeat, setAddRepeat] = useState<TaskRepeat | ''>('');
  const [addRepeatDays, setAddRepeatDays] = useState(3);
  const [addRemindTime, setAddRemindTime] = useState('');
  // 已完成折叠
  const [showDone, setShowDone] = useState(false);
  // 联动表格目标：同步成功后记住，用于任务行「在表格中查看」
  const [tableTarget, setTableTarget] = useState<TaskBitableTarget | null>(() => loadTaskBitableTarget());
  // 选择目标表格的弹窗开关
  const [selectTargetOpen, setSelectTargetOpen] = useState(false);
  // 同步状态：上次同步时间与同步时任务数
  const [syncStatus, setSyncStatus] = useState<{ lastSyncedAt: number; lastSyncedCount: number } | null>(() => loadSyncStatus());
  // 自然语言快速录入
  const [captureText, setCaptureText] = useState('');
  // 子任务：展开的任务集合 + 行内新增草稿
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  // 编辑表单里的子任务
  const [addSubtasks, setAddSubtasks] = useState<TaskSubtask[]>([]);
  const [addSubtaskText, setAddSubtaskText] = useState('');
  useEffect(() => {
    if (!isOpen) return;
    setTableTarget(loadTaskBitableTarget());
    setSyncStatus(loadSyncStatus());
  }, [isOpen]);

  // 已打开的多维表格列表（用于目标选择器）
  const openedBitables = useMemo(() => {
    return useWindowStore.getState().tabs.filter((tab) => tab.kind === 'bitable' && !tab.toolKind);
  }, [tableTarget, isOpen]);

  // 已打开的 Markdown 文档（用于关联任意文档时的下拉）
  const openedDocs = useMemo(() => {
    return useWindowStore.getState().tabs.filter((tab) => tab.kind === 'markdown' && tab.path);
  }, [isOpen, tableTarget]);

  // 打开新增表单
  const openAddForm = () => {
    setEditingTaskId(null);
    setAddTitle('');
    setAddPriority('normal');
    setAddStartDate('');
    setAddDueDate('');
    setAddDocPath(activePath);
    setAddRepeat('');
    setAddRepeatDays(3);
    setAddRemindTime('');
    setAddSubtasks([]);
    setAddSubtaskText('');
    setAddModalOpen(true);
  };

  // 打开编辑表单
  const openEditForm = (task: Task) => {
    setEditingTaskId(task.id);
    setAddTitle(task.title);
    setAddPriority(task.priority);
    setAddStartDate(task.startDate ?? '');
    setAddDueDate(task.dueDate ?? '');
    setAddDocPath(task.docPath);
    setAddRepeat(task.repeat ?? '');
    setAddRepeatDays(task.repeatDays ?? 3);
    setAddRemindTime(task.remindTime ?? '');
    setAddSubtasks(task.subtasks ?? []);
    setAddSubtaskText('');
    setAddModalOpen(true);
  };

  // 自然语言快速录入：一句话解析成任务字段，失败回退纯标题
  const submitCapture = () => {
    const text = captureText.trim();
    if (!text) return;
    const { title, docPath, options } = parseAndBuildTask(text, activePath);
    if (!title) {
      showToast('没有识别到任务标题，请输入有效内容', 'error');
      return;
    }
    addTask(title, docPath, options);
    setCaptureText('');
    const hints: string[] = [];
    if (options.dueDate) hints.push(`${options.dueDate.slice(5)}到期`);
    if (options.remindTime) hints.push(`${options.remindTime} 提醒`);
    if (options.durationMs) hints.push(`约 ${Math.round(options.durationMs / 60000)} 分钟`);
    if (options.priority === 'high') hints.push('高优先');
    if (options.tags && options.tags.length > 0) hints.push(options.tags.map((t) => `#${t}`).join(' '));
    showToast(`已添加「${title}」${hints.length ? `（${hints.join(' · ')}）` : ''}`, 'success');
  };

  // 子任务展开/收起
  const toggleExpand = (id: string) => {
    setExpandedTasks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 逾期任务一键排期：写入今日最近空档，同时把到期日更新为今天并设置提醒
  const scheduleOverdue = (task: Task) => {
    const slot = suggestTodaySlot(task, tasks, now);
    if (!slot) {
      showToast('今天没有足够空档，可手动调整排期', 'warning');
      return;
    }
    updateTask(task.id, { scheduleAt: slot, remindTime: slot, dueDate: todayStr(now) });
    showToast(`已排到今日 ${slot}，到期日更新为今天`, 'success');
  };

  const commitSubtask = (taskId: string) => {
    const text = (subtaskDrafts[taskId] ?? '').trim();
    if (!text) return;
    addSubtask(taskId, text);
    setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
  };

  // 编辑表单子任务：增删
  const commitEditSubtask = () => {
    const text = addSubtaskText.trim();
    if (!text) return;
    setAddSubtasks((prev) => [...prev, { id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, title: text, done: false, createdAt: Date.now() }]);
    setAddSubtaskText('');
  };

  // 从文件选择关联文档
  const pickDocFile = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        title: '选择关联文档',
        filters: [{ name: '文档', extensions: ['md', 'markdown', 'txt'] }, { name: '所有文件', extensions: ['*'] }],
      });
      if (!selected || Array.isArray(selected)) return;
      setAddDocPath(selected as string);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '选择文档失败', 'error');
    }
  };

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
    const openAll = tasks.filter((t) => !t.done);
    const doneAll = tasks.filter((t) => t.done);
    const q = searchText.trim().toLowerCase();
    const match = (t: Task) => !q || t.title.toLowerCase().includes(q);
    // 筛选：按到期状态 / 优先级 / 重复 / 提醒 / 无日期
    const filterMatch = (t: Task) => {
      switch (filterMode) {
        case 'today': return isDueToday(t, now);
        case 'overdue': return isOverdue(t, now);
        case 'high': return t.priority === 'high';
        case 'repeat': return Boolean(t.repeat);
        case 'remind': return Boolean(t.remindTime);
        case 'nodate': return !t.dueDate;
        default: return true;
      }
    };
    const open = openAll.filter(match).filter(filterMatch);
    const done = doneAll.filter(match);
    const prio = (t: Task) => (t.priority === 'high' ? 0 : t.priority === 'normal' ? 1 : 2);
    open.sort((a, b) => {
      if (sortMode === 'priority') {
        const pa = prio(a);
        const pb = prio(b);
        if (pa !== pb) return pa - pb;
        const dda = a.dueDate ?? '9999-99-99';
        const ddb = b.dueDate ?? '9999-99-99';
        if (dda !== ddb) return dda < ddb ? -1 : 1;
      } else {
        const keyOf = (t: Task) => (sortMode === 'startDate' ? (t.startDate ?? '9999-99-99') : (t.dueDate ?? '9999-99-99'));
        const da = keyOf(a);
        const db = keyOf(b);
        if (da !== db) return da < db ? -1 : 1;
        const pa = prio(a);
        const pb = prio(b);
        if (pa !== pb) return pa - pb;
      }
      return b.createdAt - a.createdAt;
    });
    return {
      openTasks: open,
      doneTasks: done.sort((a, b) => b.createdAt - a.createdAt),
      overdueCount: openAll.filter((t) => isOverdue(t, now)).length,
      todayCount: openAll.filter((t) => isDueToday(t, now)).length,
    };
  }, [tasks, now, sortMode, searchText, filterMode]);

  // 分组显示：按 优先级 / 到期状态 / 关联文档 把当前列表分组（组内保持原排序）
  const groupedOpenTasks = useMemo(() => {
    if (groupBy === 'none') return null;
    const groupOf = (t: Task): { key: string; label: string; order: number } => {
      if (groupBy === 'priority') {
        if (t.priority === 'high') return { key: 'high', label: '高优先级', order: 0 };
        if (t.priority === 'normal') return { key: 'normal', label: '中优先级', order: 1 };
        return { key: 'low', label: '低优先级', order: 2 };
      }
      if (groupBy === 'due') {
        if (isOverdue(t, now)) return { key: 'overdue', label: '已逾期', order: 0 };
        if (isDueToday(t, now)) return { key: 'today', label: '今天到期', order: 1 };
        if (t.dueDate) return { key: 'future', label: '未来', order: 2 };
        return { key: 'none', label: '无日期', order: 3 };
      }
      const name = t.docPath ? t.docPath.split(/[\\/]/).pop() ?? t.docPath : '未关联文档';
      return { key: t.docPath ?? '__none__', label: name, order: t.docPath ? 0 : 1 };
    };
    const buckets = new Map<string, { key: string; label: string; order: number; tasks: Task[] }>();
    for (const task of openTasks) {
      const g = groupOf(task);
      const bucket = buckets.get(g.key) ?? { key: g.key, label: g.label, order: g.order, tasks: [] };
      bucket.tasks.push(task);
      buckets.set(g.key, bucket);
    }
    return [...buckets.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  }, [openTasks, groupBy, now]);
  // 渲染用分组：不分组时退化为单个无标题分组
  const displayGroups: Array<{ key: string; label: string; tasks: Task[] }> =
    groupedOpenTasks ?? [{ key: '__all__', label: '', tasks: openTasks }];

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

  const submitForm = () => {
    const title = addTitle.trim();
    if (!title) return;
    if (editingTaskId) {
      updateTask(editingTaskId, {
        title,
        priority: addPriority,
        startDate: addStartDate || undefined,
        dueDate: addDueDate || undefined,
        docPath: addDocPath,
        repeat: addRepeat,
        remindTime: addRemindTime,
        repeatDays: addRepeat === 'interval' ? addRepeatDays : undefined,
        subtasks: addSubtasks.length ? addSubtasks : undefined,
      });
      showToast('已更新任务', 'success');
    } else {
      addTask(title, addDocPath, {
        priority: addPriority,
        startDate: addStartDate || undefined,
        dueDate: addDueDate || undefined,
        repeat: addRepeat || undefined,
        repeatDays: addRepeat === 'interval' ? addRepeatDays : undefined,
        remindTime: addRemindTime || undefined,
      });
      showToast('已添加任务，同步到表格可查看', 'success');
    }
    setAddModalOpen(false);
  };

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
              {overdueCount > 0 && <span style={{ color: 'var(--alert-caution-border)' }}> · {overdueCount} 项逾期</span>}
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
          {/* 工具栏：新增 + 搜索 + 排序 */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="nb-btn nb-btn-secondary"
              onClick={openAddForm}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            >
              <Plus size={13} />
              新增任务
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: '1 1 160px', minWidth: 140, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '3px 8px', background: 'var(--editor-bg)' }}>
              <AlarmClock size={12} color="var(--editor-text-muted)" />
              <input
                value={captureText}
                onChange={(e) => setCaptureText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitCapture();
                }}
                placeholder="一句话记任务，如：今天 评审 15:30 1h #工作 P1"
                style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 12, color: 'var(--editor-text)' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: '1 1 140px', minWidth: 120, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '3px 8px', background: 'var(--editor-bg)' }}>
              <Search size={12} color="var(--editor-text-muted)" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="搜索任务"
                style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 12, color: 'var(--editor-text)' }}
              />
            </div>
            <select
              aria-label="排序"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as 'priority' | 'dueDate' | 'startDate')}
              style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            >
              <option value="priority">按优先级</option>
              <option value="dueDate">按结束日期</option>
              <option value="startDate">按开始日期</option>
            </select>
            <select
              aria-label="筛选"
              title="筛选任务视图"
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as typeof filterMode)}
              style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            >
              <option value="all">全部</option>
              <option value="today">今日到期</option>
              <option value="overdue">已逾期</option>
              <option value="high">高优先级</option>
              <option value="repeat">重复任务</option>
              <option value="remind">有提醒</option>
              <option value="nodate">无日期</option>
            </select>
            <select
              aria-label="分组"
              title="分组显示任务"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}
              style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 6px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
            >
              <option value="none">不分组</option>
              <option value="priority">按优先级分组</option>
              <option value="due">按到期状态分组</option>
              <option value="doc">按关联文档分组</option>
            </select>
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

          {tasks.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有任务，点上方「新增任务」添加。</div>
          ) : (
            <>
              {openTasks.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有待办任务，全部已完成。</div>
              ) : (
                <div style={{ marginTop: 4, fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>
                  待办 · {openTasks.length} 项（{sortMode === 'priority' ? '按优先级倒序' : sortMode === 'dueDate' ? '按结束日期' : '按开始日期'}）
                </div>
              )}
              {displayGroups.map((group) => (
                <Fragment key={group.key}>
                  {groupBy !== 'none' && (
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--editor-text-secondary)', marginTop: 2 }}>
                      {group.label}（{group.tasks.length}）
                    </div>
                  )}
                  {group.tasks.map((task) => {
                const isToday = isDueToday(task, now);
                const overdue = isOverdue(task, now);
                const subtasks = task.subtasks ?? [];
                const subtaskDone = subtasks.filter((s) => s.done).length;
                return (
                  <Fragment key={task.id}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '7px 8px',
                      borderRadius: 'var(--radius-sm)',
                      background: isToday ? 'var(--alert-caution-bg)' : 'var(--editor-bg)',
                      border: `1px solid ${isToday ? 'var(--alert-caution-border)' : 'var(--editor-border)'}`,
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
                        padding: 0,
                      }}
                    >
                      {task.done && <Check size={11} color="#fff" />}
                    </button>
                    <span
                      title={task.priority === 'high' ? '高' : task.priority === 'normal' ? '中' : '低'}
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: task.priority === 'high' ? 'var(--warning-600)' : task.priority === 'normal' ? 'var(--accent-strong)' : 'var(--editor-text-muted)',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--editor-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {task.title}
                    </span>
                    {task.durationMs ? (
                      <span title={`预计时长 ${Math.round(task.durationMs / 60000)} 分钟`} style={{ fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}>
                        · {Math.round(task.durationMs / 60000)} 分钟
                      </span>
                    ) : null}
                    {task.tags && task.tags.length > 0 ? (
                      <span title={task.tags.map((t) => `#${t}`).join(' ')} style={{ fontSize: 10, color: 'var(--accent-strong)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                        · {task.tags.map((t) => `#${t}`).join(' ')}
                      </span>
                    ) : null}
                    {subtasks.length > 0 && (
                      <button
                        type="button"
                        className="nb-btn nb-btn-soft"
                        onClick={() => toggleExpand(task.id)}
                        aria-label={expandedTasks.has(task.id) ? '收起子任务' : '展开子任务'}
                        title={`子任务 ${subtaskDone}/${subtasks.length}`}
                        style={{ fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}
                      >
                        {expandedTasks.has(task.id) ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                        {subtaskDone}/{subtasks.length}
                      </button>
                    )}
                    {task.dueDate && (
                      <span
                        style={{
                          fontSize: 11,
                          padding: '1px 6px',
                          borderRadius: 10,
                          whiteSpace: 'nowrap',
                          color: isToday || overdue ? 'var(--alert-caution-border)' : 'var(--editor-text-muted)',
                          background: isToday || overdue ? 'var(--alert-caution-bg)' : 'transparent',
                          flexShrink: 0,
                        }}
                      >
                        <CalendarDays size={10} style={{ marginRight: 2, verticalAlign: '-1px' }} />
                        {task.dueDate.slice(5)}
                        {isToday && <span style={{ marginLeft: 4, fontWeight: 600 }}>· 今日</span>}
                      </span>
                    )}
                    {task.repeat && (
                      <span
                        title={`重复：${task.repeat === 'daily' ? '每天' : task.repeat === 'weekly' ? '每周' : '每月'}`}
                        aria-label={`重复：${task.repeat === 'daily' ? '每天' : task.repeat === 'weekly' ? '每周' : '每月'}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}
                      >
                        <Repeat size={10} />
                        {task.repeat === 'daily' ? '日' : task.repeat === 'weekly' ? '周' : '月'}
                      </span>
                    )}
                    {task.remindTime && (
                      <span
                        title={`提醒时间 ${task.remindTime}`}
                        aria-label={`提醒时间 ${task.remindTime}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}
                      >
                        <AlarmClock size={10} />
                        {task.remindTime}
                      </span>
                    )}
                    {task.scheduleAt && (
                      <span
                        title={`排期时间 ${task.scheduleAt}`}
                        aria-label={`排期时间 ${task.scheduleAt}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10, color: 'var(--editor-text-muted)', flexShrink: 0 }}
                      >
                        · {task.scheduleAt} 排期
                      </span>
                    )}
                    {overdue && !task.scheduleAt && (
                      <button
                        type="button"
                        className="nb-btn nb-btn-soft"
                        onClick={() => scheduleOverdue(task)}
                        title="把逾期任务排入今天最近的空档，并更新到期日为今天"
                        style={{ fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}
                      >
                        排期
                      </button>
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
                    <button type="button" className="nb-btn nb-btn-soft" onClick={() => openEditForm(task)} aria-label="编辑任务" title="编辑任务" style={{ fontSize: 11 }}>
                      <Pencil size={11} />
                    </button>
                    <button type="button" className="nb-btn nb-btn-soft" onClick={() => removeTask(task.id)} aria-label="删除任务" style={{ fontSize: 11 }}>
                      <Trash2 size={11} />
                    </button>
                  </div>
                  {expandedTasks.has(task.id) && (
                    <div
                      style={{
                        margin: '4px 0 8px 18px',
                        paddingLeft: 10,
                        borderLeft: '2px solid var(--editor-border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {subtasks.map((sub) => (
                        <div key={sub.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => toggleSubtask(task.id, sub.id)}
                            aria-label={sub.done ? '子任务标记为未完成' : '子任务标记为已完成'}
                            style={{
                              width: 13,
                              height: 13,
                              borderRadius: 3,
                              border: `1px solid ${sub.done ? 'var(--success-500)' : 'var(--editor-border)'}`,
                              background: sub.done ? 'var(--success-500)' : 'transparent',
                              cursor: 'pointer',
                              flexShrink: 0,
                              padding: 0,
                            }}
                          />
                          <span style={{ flex: 1, fontSize: 12, color: sub.done ? 'var(--editor-text-muted)' : 'var(--editor-text)', textDecoration: sub.done ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sub.title}
                          </span>
                          <button type="button" className="nb-btn nb-btn-soft" onClick={() => removeSubtask(task.id, sub.id)} aria-label="删除子任务" style={{ fontSize: 10 }}>
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                      <div style={{ display: 'flex', gap: 4 }}>
                        <input
                          value={subtaskDrafts[task.id] ?? ''}
                          onChange={(e) => setSubtaskDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitSubtask(task.id);
                          }}
                          placeholder="添加子任务"
                          style={{ flex: 1, minWidth: 0, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '3px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                        />
                        <button type="button" className="nb-btn nb-btn-soft" onClick={() => commitSubtask(task.id)} style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <Plus size={11} />
                          添加
                        </button>
                      </div>
                    </div>
                  )}
                  </Fragment>
                );
              })}
                </Fragment>
              ))}

              {doneTasks.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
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
                      <div
                        key={task.id}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 8px', borderRadius: 'var(--radius-sm)', background: 'var(--editor-bg)', opacity: 0.75 }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleTask(task.id)}
                          aria-label="标记为未完成"
                          style={{ width: 16, height: 16, borderRadius: 4, border: '1px solid var(--success-500)', background: 'var(--success-500)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                        >
                          <Check size={11} color="#fff" />
                        </button>
                        <span style={{ flex: 1, fontSize: 13, color: 'var(--editor-text-muted)', textDecoration: 'line-through', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {task.title}
                        </span>
                        <button type="button" className="nb-btn nb-btn-soft" onClick={() => removeTask(task.id)} aria-label="删除任务" style={{ fontSize: 11 }}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  <div style={{ display: 'flex', gap: 8, alignSelf: 'flex-end' }}>
                    <button
                      type="button"
                      className="nb-btn nb-btn-soft"
                      onClick={() => {
                        const removed = clearDoneBefore(30);
                        showToast(removed > 0 ? `已清理 ${removed} 项 30 天前完成的任务` : '没有 30 天前完成的任务', removed > 0 ? 'success' : 'info');
                      }}
                      style={{ fontSize: 12 }}
                    >
                      清理 30 天前
                    </button>
                    <button type="button" className="nb-btn nb-btn-soft" onClick={clearDone} style={{ fontSize: 12 }}>
                      清空已完成（{doneTasks.length}）
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 选择目标表格弹窗 */}
      {selectTargetOpen && (
        <div
          role="dialog"
          aria-label="选择同步目标"
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); setSelectTargetOpen(false); }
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

      {/* 新增/编辑任务弹窗 */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-label={editingTaskId ? '编辑任务' : '新增任务'}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); setAddModalOpen(false); }
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 16, 18, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9250,
          }}
        >
          <div
            style={{
              width: 'min(440px, 92vw)',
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
              <span style={{ fontWeight: 600, fontSize: 14 }}>{editingTaskId ? '编辑任务' : '新增任务'}</span>
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => setAddModalOpen(false)} aria-label="关闭" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, padding: 0 }}>
                <X size={14} />
              </button>
            </div>
            <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                aria-label="任务标题"
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitForm();
                }}
                placeholder="任务标题（回车保存）"
                style={{ border: '1px solid var(--editor-border)', borderRadius: 4, padding: '7px 10px', fontSize: 13, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  aria-label="优先级"
                  value={addPriority}
                  onChange={(e) => setAddPriority(e.target.value as TaskPriority)}
                  style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                >
                  <option value="low">低</option>
                  <option value="normal">中</option>
                  <option value="high">高</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="date"
                  aria-label="开始日期"
                  value={addStartDate}
                  onChange={(e) => setAddStartDate(e.target.value)}
                  style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                />
                <input
                  type="date"
                  aria-label="结束日期"
                  value={addDueDate}
                  onChange={(e) => setAddDueDate(e.target.value)}
                  style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                />
              </div>
              {/* 重复规则 + 当日提醒时间 */}
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  aria-label="重复"
                  value={addRepeat}
                  onChange={(e) => setAddRepeat(e.target.value as TaskRepeat | '')}
                  title="完成后自动生成下一个周期的任务"
                  style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                >
                  <option value="">不重复</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="monthly">每月</option>
                  <option value="workday">工作日（跳过周末）</option>
                  <option value="interval">自定义间隔</option>
                </select>
                {addRepeat === 'interval' && (
                  <input
                    type="number"
                    min={1}
                    max={365}
                    aria-label="间隔天数"
                    value={addRepeatDays}
                    onChange={(e) => setAddRepeatDays(Math.max(1, Math.min(365, Number(e.target.value) || 3)))}
                    title="间隔天数（完成一次后按该天数推进）"
                    style={{ width: 72, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                  />
                )}
                <input
                  type="time"
                  aria-label="提醒时间"
                  title="当天到这个时间提醒一次（需设置结束日期为当天）"
                  value={addRemindTime}
                  onChange={(e) => setAddRemindTime(e.target.value)}
                  style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                />
              </div>
              {/* 子任务：编辑已有任务时可增删勾选；新增时也可先建子任务 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>子任务</span>
                {addSubtasks.map((sub) => (
                  <div key={sub.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setAddSubtasks((prev) => prev.map((s) => (s.id === sub.id ? { ...s, done: !s.done } : s)))}
                      aria-label={sub.done ? '子任务标记为未完成' : '子任务标记为已完成'}
                      style={{
                        width: 13,
                        height: 13,
                        borderRadius: 3,
                        border: `1px solid ${sub.done ? 'var(--success-500)' : 'var(--editor-border)'}`,
                        background: sub.done ? 'var(--success-500)' : 'transparent',
                        cursor: 'pointer',
                        flexShrink: 0,
                        padding: 0,
                      }}
                    />
                    <input
                      value={sub.title}
                      onChange={(e) => setAddSubtasks((prev) => prev.map((s) => (s.id === sub.id ? { ...s, title: e.target.value } : s)))}
                      style={{ flex: 1, minWidth: 0, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 8px', fontSize: 12, background: 'var(--editor-bg)', color: sub.done ? 'var(--editor-text-muted)' : 'var(--editor-text)', textDecoration: sub.done ? 'line-through' : 'none' }}
                    />
                    <button type="button" className="nb-btn nb-btn-soft" onClick={() => setAddSubtasks((prev) => prev.filter((s) => s.id !== sub.id))} aria-label="删除子任务" style={{ fontSize: 11 }}>
                      <X size={11} />
                    </button>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={addSubtaskText}
                    onChange={(e) => setAddSubtaskText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitEditSubtask();
                    }}
                    placeholder="添加子任务"
                    style={{ flex: 1, minWidth: 0, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '4px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                  />
                  <button type="button" className="nb-btn nb-btn-soft" onClick={commitEditSubtask} style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <Plus size={11} />
                    添加
                  </button>
                </div>
              </div>
              {/* 关联任意文档：已打开文档 / 当前文档 / 从文件选择 */}
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Link2 size={12} color="var(--editor-text-muted)" />
                <select
                  aria-label="关联文档"
                  value={addDocPath ?? ''}
                  onChange={(e) => setAddDocPath(e.target.value || undefined)}
                  style={{ flex: '1 1 160px', minWidth: 120, border: '1px solid var(--editor-border)', borderRadius: 4, padding: '6px 8px', fontSize: 12, background: 'var(--editor-bg)', color: 'var(--editor-text)' }}
                >
                  <option value="">不关联文档</option>
                  {activePath && <option value={activePath}>当前文档（{activePath.split(/[\\/]/).pop()}）</option>}
                  {openedDocs
                    .filter((t) => t.path && t.path !== activePath)
                    .map((t) => (
                      <option key={t.key} value={t.path as string}>
                        {t.displayName}
                      </option>
                    ))}
                  {addDocPath && addDocPath !== activePath && !openedDocs.some((t) => t.path === addDocPath) && (
                    <option value={addDocPath}>{addDocPath.split(/[\\/]/).pop()}</option>
                  )}
                </select>
                <button type="button" className="nb-btn nb-btn-soft" onClick={() => void pickDocFile()} style={{ fontSize: 11 }}>
                  从文件选择
                </button>
              </div>
            </div>
            <div style={{ padding: '10px 16px', borderTop: '1px solid var(--editor-border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="nb-btn nb-btn-soft" onClick={() => setAddModalOpen(false)} style={{ fontSize: 12 }}>
                取消
              </button>
              <button type="button" className="nb-btn nb-btn-primary" onClick={submitForm} style={{ fontSize: 12 }}>
                {editingTaskId ? '保存' : '添加'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
