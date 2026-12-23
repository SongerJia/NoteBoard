// NoteBoard 主页仪表盘
//
// 结构：单一响应式网格（容器查询）+ 分类强调色 + 统一卡片外壳。
// 交互：自定义模式下拖拽排序 / 隐藏 / 折叠 / 恢复默认；数据每分钟与切回页面时刷新。
// 所有数据源复用现有模块（任务、最近文档、收藏、日记、写作统计、图谱等）。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Star,
  Tag,
  LayoutDashboard,
  Grid3x3,
  Sparkles,
  FileStack,
  Network,
  Cloud,
  FileSearch,
  Maximize,
  Clock,
  Archive,
} from 'lucide-react';
import { useTasksStore, isDueToday, isOverdue, nextRepeatDue, type Task } from '../tasks/tasksStore';
import { useExplorerStore } from '../explorer/explorerStore';
import { isSubPath } from '../explorer/pathUtils';
import { useFavoritesStore } from '../favorites/favoritesStore';
import { useTagsStore } from '../tags/tagsStore';
import { loadNoteIndex } from '../wikilink/noteIndex';
import { openNotePath } from '../wikilink/wikiLinkNavigation';
import { LinkGraphView } from '../wikilink/LinkGraphView';
import { useLinkGraph, openGraphNode } from '../wikilink/useLinkGraph';
import { useLinkGraphStore } from '../wikilink/linkGraphStore';
import { openJournal } from '../calendar/journal';
import { isJournalDay, journalStreak, journalDayCount, journalDays } from '../calendar/journalStats';
import { toDateKey, isSameMonth, monthTitle } from '../calendar/calendarCore';
import { getRecentDaily, getMonthChars, getStreakDays } from '../stats/writingStats';
import { daysSinceLastExport } from '../export/exportManifest';
import { useSyncStore } from '../../stores/syncStore';
import { SHOW_MULTI_SYNC_UI } from '../sync/syncVisibility';
import { showToast } from '../../stores/toastStore';
import { useSettingsStore } from '../../stores/settingsStore';
import * as ipc from '../../core/ipc/commands';
import { openStagingArea } from '../welcome/welcomeActions';
import { loadRecentDocs, type RecentDoc } from '../recent/recentDocs';
import { openDocument } from '../editor-code/orchestration/openDocument';
import { DASHBOARD_ORDER, DASHBOARD_RECENT_COUNT, DASHBOARD_HEATMAP_WEEKS, WIDGET_ACCENT, type DashboardWidgetId } from './dashboardConfig';
import './dashboard.css';

/* ───────── 通用工具 ───────── */

type Span = 'full' | 'double' | 'single';

/** 分钟级刷新：跨天、跨到期的卡片（任务、月历、热力图、写作回顾）依赖它 */
function useMinuteTick(active = true): number {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const bump = () => setTick(Date.now());
    const timer = window.setInterval(bump, 60000);
    const onVisible = () => {
      if (!document.hidden) bump();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [active]);
  return tick;
}

function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const handler = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, []);
  return visible;
}

function useInView<T extends HTMLElement>(rootMargin = '140px') {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin]);
  return { ref, inView };
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* ───────── 卡片外壳 ───────── */

/** 通用外壳：等高、柔和阴影与悬浮反馈；hover 在系统要求减少动画时关闭位移 */
function Shell({ children }: { children: React.ReactNode }) {
  const restingShadow =
    '0 1px 2px color-mix(in srgb, var(--dash-accent, #6366f1) 8%, transparent), 0 8px 22px -16px color-mix(in srgb, var(--dash-accent, #6366f1) 45%, transparent)';
  return (
    <div
      className="nb-dash-card"
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        background: 'var(--dash-surface, var(--editor-surface))',
        border: '1px solid var(--dash-border, var(--editor-border))',
        borderRadius: 'var(--radius-md)',
        boxShadow: restingShadow,
        transition: 'border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease',
        overflow: 'hidden',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--dash-accent, #6366f1) 42%, var(--dash-border, var(--editor-border)))';
        if (!prefersReducedMotion()) e.currentTarget.style.transform = 'translateY(-1px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = 'var(--dash-border, var(--editor-border))';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      {children}
    </div>
  );
}

/** 带标题的外壳：统一 40px 标题栏 + 图标底座 + 内容区等高拉伸 */
function Card({
  title,
  icon,
  titleRight,
  children,
  minHeight = 132,
}: {
  title: string;
  icon: React.ReactNode;
  titleRight?: React.ReactNode;
  children: React.ReactNode;
  minHeight?: number;
}) {
  return (
    <Shell>
      <div className="nb-dash-card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 14px 8px', minHeight: 40, boxSizing: 'border-box', flexShrink: 0 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 8,
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 14%, transparent)',
              color: 'var(--dash-accent, var(--accent-strong))',
            }}
          >
            {icon}
          </span>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        </span>
        {titleRight && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>{titleRight}</span>}
      </div>
      <div style={{ padding: '4px 14px 14px', minHeight: Math.max(0, minHeight - 44), flex: 1, minWidth: 0 }}>{children}</div>
    </Shell>
  );
}

/** 空状态占位：虚线描边 + 浅 tint，可带一个行动按钮 */
function EmptyHint({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        minHeight: 64,
        padding: '10px 12px',
        borderRadius: 8,
        border: '1px dashed color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 24%, var(--editor-border))',
        background: 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 3%, transparent)',
        fontSize: 12,
        color: 'var(--editor-text-muted)',
        textAlign: 'center',
        lineHeight: 1.6,
      }}
    >
      <span>{children}</span>
      {action}
    </div>
  );
}

/** 骨架屏：加载中占位，避免文字闪烁跳动 */
function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="nb-dash-skel" style={{ height: 14, borderRadius: 6, width: i === lines - 1 ? '62%' : '100%' }} />
      ))}
    </div>
  );
}

/** 统计数字块 */
function Stat({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div style={{ flex: 1, minWidth: 0, textAlign: 'center', padding: '8px 4px', borderRadius: 6, background: 'var(--dash-stat-bg, var(--editor-bg))' }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: color ?? 'var(--dash-accent, var(--accent-strong))', lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', marginTop: 2 }}>{label}</div>
    </div>
  );
}

/** 列表行 */
function ListRow({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 2px',
        fontSize: 12,
        borderBottom: '1px solid var(--editor-border)',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {children}
    </div>
  );
}

function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (value: T) => void;
  items: Array<{ id: T; label: string; badge?: number }>;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            className={active ? 'nb-btn nb-btn-primary' : 'nb-btn nb-btn-soft'}
            onClick={() => onChange(item.id)}
            style={{ fontSize: 11, padding: '3px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            {item.label}
            {typeof item.badge === 'number' && item.badge > 0 && (
              <span style={{ fontSize: 10, opacity: active ? 0.85 : 0.7 }}>{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ───────── 任务概览（今日 / 逾期 / 未来 7 天 / 重复） ───────── */

function TaskOverviewWidget({ onOpenTasks }: { onOpenTasks: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const tick = useMinuteTick();
  const [tab, setTab] = useState<'today' | 'overdue' | 'upcoming' | 'repeat'>('today');

  const data = useMemo(() => {
    const now = new Date(tick);
    const todayKey = toDateKey(now);
    const cutoffKey = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    const open = tasks.filter((task) => !task.done);
    const today = open.filter((task) => isDueToday(task, now));
    const overdue = open.filter((task) => isOverdue(task, now)).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    const upcoming = open
      .filter((task) => task.dueDate && task.dueDate > todayKey && task.dueDate <= cutoffKey)
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    const repeat = open.filter((task) => Boolean(task.repeat));
    return { now, today: today.slice(0, 8), overdue: overdue.slice(0, 8), upcoming: upcoming.slice(0, 8), repeat: repeat.slice(0, 8), counts: { today: today.length, overdue: overdue.length, upcoming: upcoming.length, repeat: repeat.length } };
  }, [tasks, tick]);

  const repeatText = (task: Task) => {
    const unit = task.repeat === 'daily' ? '每天' : task.repeat === 'weekly' ? '每周' : '每月';
    const next = task.repeat ? nextRepeatDue(task.dueDate, task.repeat, data.now) : '';
    return next ? `${unit} → ${next}` : unit;
  };

  const renderOpenRow = (task: Task, tint?: string) => (
    <ListRow key={task.id}>
      <button
        type="button"
        onClick={() => toggleTask(task.id)}
        aria-label={`完成任务：${task.title}`}
        style={{ width: 14, height: 14, borderRadius: 4, border: '1px solid var(--editor-border)', background: 'transparent', cursor: 'pointer', padding: 0, flexShrink: 0 }}
      />
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: tint }}>{task.title}</span>
      {task.dueDate && <span style={{ fontSize: 11, color: tint ? 'inherit' : 'var(--editor-text-muted)', flexShrink: 0 }}>{task.dueDate}</span>}
    </ListRow>
  );

  const activeList =
    tab === 'today' ? data.today : tab === 'overdue' ? data.overdue : tab === 'upcoming' ? data.upcoming : data.repeat;

  return (
    <Card
      title="任务概览"
      icon={<CheckSquare size={13} />}
      titleRight={
        <button type="button" className="nb-btn nb-btn-soft" onClick={onOpenTasks} style={{ fontSize: 11 }}>
          任务中心
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'today', label: '今日', badge: data.counts.today },
            { id: 'overdue', label: '逾期', badge: data.counts.overdue },
            { id: 'upcoming', label: '未来 7 天', badge: data.counts.upcoming },
            { id: 'repeat', label: '重复', badge: data.counts.repeat },
          ]}
        />
        {activeList.length === 0 ? (
          <EmptyHint
            action={
              <button type="button" className="nb-btn nb-btn-soft" onClick={onOpenTasks} style={{ fontSize: 11 }}>
                打开任务中心
              </button>
            }
          >
            {tab === 'today'
              ? '今天没有到期的待办'
              : tab === 'overdue'
                ? '没有逾期的待办'
                : tab === 'upcoming'
                  ? '未来 7 天没有到期任务'
                  : '没有设置重复规则的待办'}
          </EmptyHint>
        ) : (
          <div>
            {tab === 'repeat'
              ? data.repeat.map((task) => (
                  <ListRow key={task.id}>
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.title}</span>
                    <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', flexShrink: 0 }}>{repeatText(task)}</span>
                  </ListRow>
                ))
              : activeList.map((task) =>
                  renderOpenRow(task, tab === 'overdue' ? 'var(--error-600, #dc2626)' : undefined),
                )}
          </div>
        )}
      </div>
    </Card>
  );
}

/* ───────── 快捷入口（最近文档 / 收藏） ───────── */

function flattenFavorites(roots: ReturnType<typeof useFavoritesStore.getState>['data']['roots']): Array<{ name: string; path: string }> {
  const out: Array<{ name: string; path: string }> = [];
  const walk = (nodes: typeof roots) => {
    for (const node of nodes) {
      if (node.type === 'file') out.push({ name: node.name, path: node.path });
      else walk(node.children);
    }
  };
  walk(roots);
  return out;
}

function QuickLinksWidget() {
  const recentCount = DASHBOARD_RECENT_COUNT;
  const [tab, setTab] = useState<'recent' | 'favorites'>('recent');
  const [recent, setRecent] = useState<RecentDoc[] | null>(null);
  const favorites = useFavoritesStore((s) => s.data);
  const openFavoritesModal = useFavoritesStore((s) => s.openFavoritesModal);
  // 快捷入口只展示当前打开文件夹（资源管理器根）内的文档，不混入其它目录的最近记录
  const root = useExplorerStore((s) => s.root);

  const reload = useCallback(() => {
    if (!root) {
      setRecent([]);
      return;
    }
    void loadRecentDocs(20)
      .then((docs) =>
        setRecent(docs.filter((doc) => !doc.isDir && isSubPath(root, doc.path)).slice(0, recentCount)),
      )
      .catch(() => setRecent([]));
  }, [recentCount, root]);

  useEffect(() => {
    setRecent(null);
    reload();
    const onVisible = () => {
      if (!document.hidden) reload();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reload]);

  const favFiles = useMemo(
    () =>
      root
        ? flattenFavorites(favorites.roots)
            .filter((file) => isSubPath(root, file.path))
            .slice(0, Math.max(6, recentCount))
        : [],
    [favorites, recentCount, root],
  );

  return (
    <Card
      title="快捷入口"
      icon={<Clock size={13} />}
      titleRight={
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'recent', label: '最近文档' },
            { id: 'favorites', label: '收藏' },
          ]}
        />
      }
    >
      {tab === 'recent' ? (
        !root ? (
          <EmptyHint>打开文件夹后显示当前文件夹的最近文档</EmptyHint>
        ) : recent === null ? (
          <Skeleton lines={3} />
        ) : recent.length === 0 ? (
          <EmptyHint>当前文件夹还没有打开过的文档</EmptyHint>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
            {recent.slice(0, recentCount).map((doc) => (
              <button
                key={doc.path}
                type="button"
                className="nb-dash-link-card"
                onClick={() => void openDocument(doc.path)}
                title={doc.path}
              >
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 7,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 12%, transparent)',
                    color: 'var(--dash-accent, var(--accent-strong))',
                  }}
                >
                  <FileSearch size={13} />
                </span>
                <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span style={{ fontSize: 12, color: 'var(--editor-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.name}</span>
                  <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.dir || '根目录'}</span>
                </span>
              </button>
            ))}
          </div>
        )
      ) : favFiles.length === 0 ? (
        <EmptyHint
          action={
            <button type="button" className="nb-btn nb-btn-soft" onClick={() => openFavoritesModal()} style={{ fontSize: 11 }}>
              管理收藏
            </button>
          }
        >
          {root ? '当前文件夹还没有收藏，点「管理收藏」添加' : '打开文件夹后显示当前文件夹的收藏'}
        </EmptyHint>
      ) : (
        <div>
          {favFiles.map((file) => (
            <ListRow key={file.path} onClick={() => void openNotePath(file.path)}>
              <Star size={12} color="var(--dash-warm, #d97706)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</span>
              {file.path === favFiles[0]?.path && <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', flexShrink: 0 }}>最新</span>}
            </ListRow>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ───────── 迷你月历 ───────── */

function buildMonthGridWithStart(year: number, month0: number, weekStart: 'mon' | 'sun'): Date[] {
  const first = new Date(year, month0, 1);
  const offset = weekStart === 'mon' ? (first.getDay() + 6) % 7 : first.getDay();
  const days: Date[] = [];
  for (let i = 0; i < 42; i += 1) {
    days.push(new Date(year, month0, 1 - offset + i));
  }
  return days;
}

function MiniCalendarWidget({ onOpenCalendar }: { onOpenCalendar: () => void }) {
  const weekStart: 'mon' | 'sun' = 'mon';
  const tasks = useTasksStore((s) => s.tasks);
  const tick = useMinuteTick();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month0: d.getMonth() };
  });
  const grid = useMemo(() => buildMonthGridWithStart(cursor.year, cursor.month0, weekStart), [cursor, weekStart]);
  const today = toDateKey(new Date(tick));
  const taskDays = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of tasks) if (!task.done && task.dueDate) map.set(task.dueDate, (map.get(task.dueDate) ?? 0) + 1);
    return map;
  }, [tasks]);
  const weekLabels = weekStart === 'mon' ? ['一', '二', '三', '四', '五', '六', '日'] : ['日', '一', '二', '三', '四', '五', '六'];

  return (
    <Card
      title="迷你月历"
      icon={<CalendarDays size={13} />}
      titleRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setCursor((c) => ({ year: c.year, month0: c.month0 - 1 }))} aria-label="上月">
            <ChevronLeft size={11} />
          </button>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setCursor((c) => ({ year: c.year, month0: c.month0 + 1 }))} aria-label="下月">
            <ChevronRight size={11} />
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{monthTitle(cursor.year, cursor.month0)}</span>
        <button type="button" className="nb-btn nb-btn-soft" onClick={onOpenCalendar} style={{ fontSize: 11 }}>
          打开日历
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
        {weekLabels.map((w) => (
          <div key={w} style={{ fontSize: 11, color: 'var(--editor-text-muted)', textAlign: 'center' }}>
            {w}
          </div>
        ))}
        {grid.map((day) => {
          const key = toDateKey(day);
          const inMonth = isSameMonth(day, cursor.year, cursor.month0);
          const count = inMonth ? (taskDays.get(key) ?? 0) : 0;
          const journaled = inMonth && isJournalDay(key);
          return (
            <button
              key={key}
              type="button"
              onClick={onOpenCalendar}
              title={`${key}${inMonth ? '' : '（非本月）'}${count ? `，${count} 项任务` : ''}${journaled ? '，有日记' : ''}`}
              style={{
                height: 40,
                borderRadius: 6,
                border: inMonth
                  ? key === today
                    ? '1px solid var(--dash-accent, var(--accent-strong))'
                    : '1px solid var(--dash-border, var(--editor-border))'
                  : '1px solid transparent',
                background: inMonth ? 'var(--editor-bg)' : 'transparent',
                color: inMonth ? 'var(--editor-text)' : 'var(--editor-text-muted)',
                opacity: inMonth ? 1 : 0.4,
                fontSize: 12,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
                gap: 0,
              }}
            >
              <span style={{ fontWeight: inMonth && key === today ? 700 : 400 }}>{day.getDate()}</span>
              {(count > 0 || journaled) && (
                <span style={{ fontSize: 8, lineHeight: 1, color: 'var(--dash-accent, var(--accent-strong))' }}>
                  {count > 0 ? '●' : '记'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/* ───────── 写作回顾（今日日记 / 月度统计 / 那年今日） ───────── */

function WritingReviewWidget() {
  const tick = useMinuteTick();
  const now = useMemo(() => new Date(tick), [tick]);
  const today = toDateKey(now);
  const [tab, setTab] = useState<'journal' | 'monthly' | 'year'>('journal');
  const root = useExplorerStore((s) => s.root);

  const written = isJournalDay(today);
  const streak = journalStreak();
  const total = journalDayCount();
  const monthChars = useMemo(() => getMonthChars(now.getFullYear(), now.getMonth()), [now]);
  const streakDays = getStreakDays(now);
  const journalThisMonth = journalDays().filter((d) => d.startsWith(`${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}`)).length;

  const [note, setNote] = useState<{ path: string; name: string } | null>(null);
  const [loadingNote, setLoadingNote] = useState(true);
  const mmdd = `${`${now.getMonth() + 1}`.padStart(2, '0')}-${`${now.getDate()}`.padStart(2, '0')}`;

  useEffect(() => {
    if (!root) {
      setNote(null);
      setLoadingNote(false);
      return;
    }
    let cancelled = false;
    setLoadingNote(true);
    (async () => {
      try {
        const snap = await loadNoteIndex(root);
        const year = new Date().getFullYear();
        const candidates = snap.entries
          .filter((entry) => entry.isMarkdown && entry.mtime)
          .filter((entry) => {
            const d = new Date(entry.mtime);
            return d.getFullYear() < year && `${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}` === mmdd;
          })
          .slice(0, 3);
        if (!cancelled && candidates.length) setNote({ path: candidates[0].path, name: candidates[0].stem });
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingNote(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [root, mmdd]);

  const writeOrOpen = async () => {
    const ok = await openJournal(today);
    if (ok) showToast(written ? '已打开今天的日记' : '已打开并开始今天的日记', 'success');
  };

  return (
    <Card
      title="写作回顾"
      icon={<Sparkles size={13} />}
      titleRight={
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'journal', label: '今日日记' },
            { id: 'monthly', label: '月度统计' },
            { id: 'year', label: '那年今日' },
          ]}
        />
      }
    >
      {tab === 'journal' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="nb-btn nb-btn-primary"
            onClick={() => void writeOrOpen()}
            style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px' }}
          >
            {written ? '打开今天的日记' : '写今天的日记'}
          </button>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--editor-text-muted)' }}>
            <span>{streak > 0 ? `连续 ${streak} 天` : '今天开始'}</span>
            <span>共 {total} 篇</span>
          </div>
        </div>
      )}

      {tab === 'monthly' && (
        <div style={{ display: 'flex', gap: 6 }}>
          <Stat label="本月字数" value={monthChars.toLocaleString()} />
          <Stat label="连续天数" value={streakDays} />
          <Stat label="本月日记" value={journalThisMonth} />
        </div>
      )}

      {tab === 'year' && (
        loadingNote ? (
          <Skeleton lines={2} />
        ) : !root ? (
          <EmptyHint>打开文件夹后，这里会回顾往年的今天写下的笔记</EmptyHint>
        ) : !note ? (
          <EmptyHint>没有往年的今天写的笔记</EmptyHint>
        ) : (
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => void openNotePath(note.path)} style={{ width: '100%', textAlign: 'left', fontSize: 12, justifyContent: 'flex-start' }}>
            <Sparkles size={12} color="var(--dash-accent, var(--accent-strong))" style={{ marginRight: 6 }} />
            {note.name}
          </button>
        )
      )}
    </Card>
  );
}

/* ───────── 写作热力图（12 / 26 周可调，铺满卡片） ───────── */

function HeatmapWidget() {
  const weeks: number = DASHBOARD_HEATMAP_WEEKS;
  useMinuteTick();
  const daily = getRecentDaily(weeks * 7);
  const max = Math.max(1, ...daily.map((d) => d.chars));
  const total = daily.reduce((sum, d) => sum + d.chars, 0);
  const activeDays = daily.filter((d) => d.chars > 0).length;

  const firstWeekday = daily.length > 0 ? (new Date(`${daily[0].date}T00:00:00`).getDay() + 6) % 7 : 0;
  const cells: Array<{ date: string; chars: number } | null> = [...Array<null>(firstWeekday).fill(null), ...daily];
  const weekCount = Math.ceil(cells.length / 7);
  const shade = (chars: number) =>
    chars > 0
      ? `color-mix(in srgb, var(--dash-accent, var(--accent-strong)) ${Math.min(100, 14 + (chars / max) * 86)}%, var(--editor-surface))`
      : 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 8%, var(--editor-surface))';

  return (
    <Card
      title="写作热力图"
      icon={<Grid3x3 size={13} />}
      titleRight={<span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>近 {weeks} 周</span>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
        <div style={{ display: 'flex', gap: 6, flex: 1, minHeight: 0 }}>
          <div style={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gap: weeks === 26 ? 2 : 3, fontSize: 11, lineHeight: 1, color: 'var(--editor-text-muted)', flexShrink: 0, padding: '1px 0' }}>
            {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
              <span key={w} style={{ height: '100%', display: 'flex', alignItems: 'center' }}>
                {w}
              </span>
            ))}
          </div>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'grid',
              gridTemplateRows: 'repeat(7, minmax(0, 1fr))',
              gridAutoFlow: 'column',
              gridAutoColumns: 'minmax(0, 1fr)',
              gap: weeks === 26 ? 2 : 3,
            }}
          >
            {Array.from({ length: weekCount * 7 }, (_, i) => {
              const day = cells[i] ?? null;
              return (
                <div
                  key={i}
                  title={day ? `${day.date}：${day.chars} 字` : undefined}
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: weeks === 26 ? 2 : 3,
                    background: day ? shade(day.chars) : 'transparent',
                  }}
                />
              );
            })}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--editor-text-muted)', flexWrap: 'wrap' }}>
          <span>
            合计 <b style={{ color: 'var(--dash-accent, var(--accent-strong))' }}>{total.toLocaleString()}</b> 字 · 活跃 {activeDays} 天
          </span>
          <span style={{ flex: 1 }} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            少
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
              <span
                key={ratio}
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 2,
                  background:
                    ratio === 0
                      ? 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 8%, var(--editor-surface))'
                      : `color-mix(in srgb, var(--dash-accent, var(--accent-strong)) ${Math.round(18 + ratio * 72)}%, var(--editor-surface))`,
                }}
              />
            ))}
            多
          </span>
        </div>
      </div>
    </Card>
  );
}

/* ───────── 今日总览 ───────── */

function TodayOverviewWidget({ onOpenTasks }: { onOpenTasks: () => void }) {
  const tick = useMinuteTick();
  const tasks = useTasksStore((s) => s.tasks);
  const now = new Date(tick);
  const today = toDateKey(now);
  const todayTasks = tasks.filter((t) => !t.done && t.dueDate === today).length;
  const overdue = tasks.filter((t) => !t.done && isOverdue(t, now)).length;
  const journalToday = isJournalDay(today) ? 1 : 0;
  const tile = (value: string | number, label: string, onClick: () => void, color?: string) => (
    <button type="button" onClick={onClick} style={{ flex: 1, border: '1px solid var(--dash-border, var(--editor-border))', borderRadius: 8, background: 'var(--dash-stat-bg, var(--editor-bg))', padding: '8px 4px', cursor: 'pointer' }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: color ?? 'var(--dash-accent, var(--accent-strong))' }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{label}</div>
    </button>
  );
  return (
    <Card title="今日总览" icon={<LayoutDashboard size={13} />}>
      <div style={{ display: 'flex', gap: 6 }}>
        {tile(todayTasks, '今日任务', onOpenTasks)}
        {tile(journalToday ? '✓' : '—', '今日日记', () => void openJournal(today))}
        {tile(overdue, '逾期', onOpenTasks, 'var(--error-600, #dc2626)')}
      </div>
    </Card>
  );
}

/* ───────── 标签速览 ───────── */

function TagOverviewWidget() {
  const docs = useTagsStore((s) => s.docs);
  const openManager = useTagsStore((s) => s.setManagerOpen);
  const top = useMemo(() => {
    const tree = useTagsStore.getState().getTagTree();
    const flat: Array<{ name: string; count: number }> = [];
    const walk = (nodes: typeof tree) => {
      for (const node of nodes) {
        flat.push({ name: node.name, count: node.count });
        walk(node.children);
      }
    };
    walk(tree);
    return flat.sort((a, b) => b.count - a.count).slice(0, 10);
  }, [docs]);
  return (
    <Card
      title="标签速览"
      icon={<Tag size={13} />}
      titleRight={
        <button type="button" className="nb-btn nb-btn-soft" onClick={() => openManager(true)} style={{ fontSize: 11 }}>
          管理
        </button>
      }
    >
      {top.length === 0 ? (
        <EmptyHint
          action={
            <button type="button" className="nb-btn nb-btn-soft" onClick={() => openManager(true)} style={{ fontSize: 11 }}>
              打开标签管理
            </button>
          }
        >
          还没有标签
        </EmptyHint>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {top.map((t) => (
            <button
              key={t.name}
              type="button"
              onClick={() => openManager(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, border: '1px solid var(--dash-border, var(--editor-border))', background: 'var(--dash-stat-bg, var(--editor-bg))', color: 'var(--editor-text)', fontSize: 12, cursor: 'pointer' }}
            >
              <Tag size={11} color="var(--dash-accent, var(--accent-strong))" />
              {t.name}
              <span style={{ color: 'var(--editor-text-muted)', fontSize: 11 }}>{t.count}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ───────── 文档统计 ───────── */

function DocStatsWidget() {
  const root = useExplorerStore((s) => s.root);
  const docs = useTagsStore((s) => s.docs);
  const tagCount = useMemo(() => useTagsStore.getState().getTagTree().reduce((sum, node) => sum + node.total, 0), [docs]);
  const [stats, setStats] = useState<{ notes: number; files: number; images: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const refreshKey = root ? root : '';
  const tick = useMinuteTick();

  useEffect(() => {
    if (!root) {
      setStats(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    loadNoteIndex(root)
      .then((snap) => {
        if (cancelled) return;
        const notes = snap.entries.filter((entry) => entry.isMarkdown).length;
        const files = snap.entries.filter((entry) => !entry.dir).length;
        const images = snap.entries.filter((entry) => !entry.dir && /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|tif?f)$/i.test(entry.path)).length;
        setStats({ notes, files, images });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // refreshKey 代表工作区；tick 用于切回页面后的低频刷新
  }, [root, refreshKey, tick]);

  return (
    <Card title="文档统计" icon={<FileStack size={13} />}>
      {!root ? (
        <EmptyHint>打开文件夹后显示文档统计</EmptyHint>
      ) : !stats && loading ? (
        <Skeleton lines={3} />
      ) : !stats ? (
        <EmptyHint>读取索引失败，稍后重试</EmptyHint>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6 }}>
            <Stat label="笔记" value={stats.notes} />
            <Stat label="文件" value={stats.files} />
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <Stat label="图片" value={stats.images} />
            <Stat label="标签" value={tagCount} />
          </div>
        </>
      )}
    </Card>
  );
}

/* ───────── 文档图谱（极简预览 + 离屏暂停） ───────── */

function GlobalGraphWidget() {
  const { graph, loading } = useLinkGraph(null);
  const openOverlay = () => useLinkGraphStore.getState().show('global');
  const docVisible = useDocumentVisible();
  const { ref: canvasRef, inView } = useInView<HTMLDivElement>();
  const noteCount = graph ? graph.nodes.filter((node) => node.kind === 'note').length : 0;
  const edgeCount = graph ? graph.edges.length : 0;

  return (
    <Shell>
      <div className="nb-dash-card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 14px 8px', minHeight: 40, boxSizing: 'border-box', flexShrink: 0 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 8,
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 14%, transparent)',
              color: 'var(--dash-accent, var(--accent-strong))',
            }}
          >
            <Network size={13} />
          </span>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text)', whiteSpace: 'nowrap' }}>文档图谱</span>
            <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {loading || !graph ? '加载中…' : `${noteCount} 篇笔记 · ${edgeCount} 条链接`}
            </span>
          </span>
        </span>
        <button
          type="button"
          className="nb-btn nb-btn-soft"
          onClick={openOverlay}
          style={{
            fontSize: 11,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
            borderColor: 'color-mix(in srgb, var(--dash-accent, #6366f1) 32%, var(--editor-border))',
            color: 'var(--dash-accent, var(--accent-strong))',
          }}
        >
          <Maximize size={11} />
          查看全图
        </button>
      </div>

      <div style={{ padding: '4px 14px 14px', flex: 1, minHeight: 0 }}>
          <div
            ref={canvasRef}
            style={
              {
                position: 'relative',
                height: 300,
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid color-mix(in srgb, var(--dash-accent, #6366f1) 16%, var(--editor-border))',
                // 纯色背景：避免网点/渐变与图谱节点、连线互相干扰
                background: 'var(--editor-bg)',
                // 画布取色：节点/连线/标签随仪表盘配色，明暗主题都清晰
                '--editor-text': 'color-mix(in srgb, var(--editor-text) 92%, var(--editor-surface))',
                '--editor-text-muted': 'color-mix(in srgb, var(--editor-text) 48%, var(--editor-surface))',
                '--editor-border': 'color-mix(in srgb, var(--editor-text) 22%, var(--editor-surface))',
                '--editor-link': 'color-mix(in srgb, var(--dash-accent, #6366f1) 82%, var(--editor-surface))',
                '--editor-graph-edge': 'color-mix(in srgb, var(--editor-text) 26%, var(--editor-surface))',
                '--editor-graph-file': 'color-mix(in srgb, var(--dash-accent-2, #0ea5e9) 82%, var(--editor-surface))',
              } as React.CSSProperties
            }
          >
            {loading || !graph ? (
              <div style={{ position: 'absolute', inset: 14, display: 'flex' }}>
                <Skeleton lines={4} />
              </div>
            ) : graph.nodes.length === 0 ? (
              <div style={{ position: 'absolute', inset: 14, display: 'flex' }}>
                <EmptyHint
                  action={
                    <button type="button" className="nb-btn nb-btn-soft" onClick={openOverlay} style={{ fontSize: 11 }}>
                      打开图谱
                    </button>
                  }
                >
                  还没有可展示的关联，在正文里用 [[双链]] 连接笔记试试
                </EmptyHint>
              </div>
            ) : inView && docVisible ? (
              <>
                <LinkGraphView graph={graph} focusId={null} onOpenNode={(node) => void openGraphNode(node)} variant="panel" />
                {/* 底部渐隐提示（不挡交互） */}
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 44,
                    pointerEvents: 'none',
                    background: 'linear-gradient(to top, color-mix(in srgb, var(--editor-bg) 78%, transparent), transparent)',
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    bottom: 9,
                    pointerEvents: 'none',
                    fontSize: 11,
                    color: 'var(--editor-text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span style={{ width: 5, height: 5, borderRadius: 99, background: 'var(--dash-accent, #6366f1)' }} />
                  悬停高亮相邻笔记 · 点击打开
                  {graph.truncated ? ' · 仅展示部分节点' : ''}
                </span>
              </>
            ) : null}
          </div>
      </div>
    </Shell>
  );
}

/* ───────── 暂存区 ───────── */

function StagingWidget() {
  const stagingSetting = useSettingsStore((s) => s.settings.file.stagingDirectory);
  const [info, setInfo] = useState<{ path: string; files: number | null } | null>(null);
  const tick = useMinuteTick();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const dir = stagingSetting?.trim() || (await ipc.getDefaultStagingDirectory());
        let files: number | null = null;
        try {
          const nodes = await ipc.readDir(dir, false);
          files = nodes.filter((node) => !node.isDir).length;
        } catch {
          files = null;
        }
        if (!cancelled) setInfo({ path: dir, files });
      } catch {
        if (!cancelled) setInfo({ path: '', files: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stagingSetting, tick]);

  return (
    <Card
      title="暂存区"
      icon={<Archive size={13} />}
      titleRight={<span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{!info ? '' : info.files === null ? '未创建' : `${info.files} 个文件`}</span>}
    >
      {!info ? (
        <Skeleton lines={2} />
      ) : info.files === null || info.files === 0 ? (
        <EmptyHint
          action={
            <button type="button" className="nb-btn nb-btn-soft" onClick={() => void openStagingArea()} style={{ fontSize: 11 }}>
              打开暂存区
            </button>
          }
        >
          暂无暂存文件。未保存的临时副本会放在这里，正常保存后自动清理。
        </EmptyHint>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div title={info.path} style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {info.path || '暂存目录'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', lineHeight: 1.5 }}>未保存文件的临时副本，正常保存后自动清理。</div>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => void openStagingArea()} style={{ width: '100%', fontSize: 12, justifyContent: 'center' }}>
            打开暂存区
          </button>
        </div>
      )}
    </Card>
  );
}

/* ───────── 同步 / 备份 ───────── */

function SyncBackupWidget() {
  const config = useSyncStore((s) => s.config);
  const status = useSyncStore((s) => s.status);
  const exportDays = useMemo(() => daysSinceLastExport(), []);
  const syncDir = config?.sync?.rootDir?.trim() || null;
  const lastSyncAt = status?.lastSync?.at;
  const lastBackupAt = status?.lastBackup?.at;
  return (
    <Card title="同步 / 备份" icon={<Cloud size={13} />}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ color: 'var(--editor-text-muted)', flexShrink: 0 }}>同步目录</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>{syncDir ?? '未配置'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--editor-text-muted)' }}>上次同步</span>
          <span>{lastSyncAt ? new Date(lastSyncAt).toLocaleString() : '未同步'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--editor-text-muted)' }}>上次导出</span>
          <span style={{ color: exportDays !== null && exportDays >= 7 ? 'var(--warning-600, #92400e)' : undefined }}>{exportDays === null ? '从未导出' : `${exportDays} 天前`}</span>
        </div>
        {lastBackupAt && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--editor-text-muted)' }}>上次备份</span>
            <span>{new Date(lastBackupAt).toLocaleString()}</span>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ───────── 主组件 ───────── */

const WIDGET_MAP: Record<DashboardWidgetId, { node: React.ReactNode; span: Span }> = {
  taskOverview: { node: <TaskOverviewWidget onOpenTasks={() => {}} />, span: 'single' },
  quickLinks: { node: <QuickLinksWidget />, span: 'double' },
  calendar: { node: null, span: 'double' },
  heatmap: { node: <HeatmapWidget />, span: 'single' },
  docStats: { node: <DocStatsWidget />, span: 'single' },
  graph: { node: <GlobalGraphWidget />, span: 'double' },
  tagOverview: { node: <TagOverviewWidget />, span: 'double' },
  todayOverview: { node: null, span: 'single' },
  writingReview: { node: <WritingReviewWidget />, span: 'double' },
  staging: { node: <StagingWidget />, span: 'single' },
  // 隐藏多端同步 / 备份时不再渲染「同步 / 备份」仪表盘卡片
  syncBackup: { node: SHOW_MULTI_SYNC_UI ? <SyncBackupWidget /> : null, span: 'single' },
};

export function DashboardWidgets({ onOpenTasks, onOpenCalendar }: { onOpenTasks: () => void; onOpenCalendar: () => void }) {
  return (
    <div className="nb-dash-container">
      <div className="nb-dash-grid">
        {DASHBOARD_ORDER.map((id) => {
          const entry = WIDGET_MAP[id];
          if (!entry) return null;
          let node = entry.node;
          if (id === 'taskOverview') node = <TaskOverviewWidget onOpenTasks={onOpenTasks} />;
          if (id === 'calendar') node = <MiniCalendarWidget onOpenCalendar={onOpenCalendar} />;
          if (id === 'todayOverview') node = <TodayOverviewWidget onOpenTasks={onOpenTasks} />;
          const accent = WIDGET_ACCENT[id];
          return (
            <div
              key={id}
              className="nb-dash-widget"
              data-widget={id}
              data-span={entry.span === 'double' ? 'double' : entry.span === 'full' ? 'full' : 'single'}
              style={
                {
                  // 每张卡片自己的强调色；与主题表面/文字 color-mix，明暗主题都协调
                  '--dash-accent': `color-mix(in srgb, ${accent} 78%, var(--editor-text))`,
                  '--dash-accent-2': 'color-mix(in srgb, #0ea5e9 82%, var(--editor-text))',
                  '--dash-warm': 'color-mix(in srgb, #d97706 80%, var(--editor-text))',
                  '--dash-border': `color-mix(in srgb, ${accent} 18%, var(--editor-border))`,
                  '--dash-surface': `color-mix(in srgb, ${accent} 3%, var(--editor-surface))`,
                  '--dash-stat-bg': `color-mix(in srgb, ${accent} 6%, var(--editor-bg))`,
                } as React.CSSProperties
              }
            >
              {node}
            </div>
          );
        })}
      </div>
    </div>
  );
}
