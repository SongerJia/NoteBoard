// NoteBoard 主页仪表盘：按内容差异化布局与样式
//
// 数据源全部复用现有模块。所有 widget 处于同一个网格中（单列 / 双列 / 全宽），
// 不再单独固定侧栏，避免长内容旁边留大块空白。
// 仪表盘有独立配色（靛蓝 + 青蓝），通过 color-mix 与主题表面混合，明暗主题都保持可读。

import { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  AlertTriangle,
  CalendarRange,
  Repeat,
  NotebookPen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Star,
  Tag,
  LayoutDashboard,
  Grid3x3,
  Sparkles,
  BarChart3,
  FileStack,
  Network,
  Cloud,
  FileSearch,
  Maximize,
  Clock,
  Archive,
} from 'lucide-react';
import { useTasksStore, isDueToday, isOverdue, nextRepeatDue } from '../tasks/tasksStore';
import { useExplorerStore } from '../explorer/explorerStore';
import { useFavoritesStore } from '../favorites/favoritesStore';
import { useTagsStore } from '../tags/tagsStore';
import { loadNoteIndex } from '../wikilink/noteIndex';
import { openNotePath } from '../wikilink/wikiLinkNavigation';
import { LinkGraphView } from '../wikilink/LinkGraphView';
import { useLinkGraph, openGraphNode } from '../wikilink/useLinkGraph';
import { useLinkGraphStore } from '../wikilink/linkGraphStore';
import { openJournal } from '../calendar/journal';
import { isJournalDay, journalStreak, journalDayCount, journalDays } from '../calendar/journalStats';
import { buildMonthGrid, toDateKey, isSameMonth, monthTitle } from '../calendar/calendarCore';
import { getRecentDaily, getMonthChars, getStreakDays } from '../stats/writingStats';
import { daysSinceLastExport } from '../export/exportManifest';
import { useSyncStore } from '../../stores/syncStore';
import { showToast } from '../../stores/toastStore';
import { useSettingsStore } from '../../stores/settingsStore';
import * as ipc from '../../core/ipc/commands';
import { openStagingArea } from '../welcome/welcomeActions';
import { loadRecentDocs, type RecentDoc } from '../recent/recentDocs';
import { openDocument } from '../editor-code/orchestration/openDocument';
import { loadDashboardOrder, type DashboardWidgetId } from './dashboardConfig';

/* ───────── 卡片外壳 ───────── */

type Span = 'full' | 'double' | 'single';

function spanStyle(span: Span): React.CSSProperties {
  if (span === 'full') return { gridColumn: '1 / -1' };
  if (span === 'double') return { gridColumn: 'span 2' };
  return {};
}

/** 通用外壳：统一圆角描边，padding 与 min-height 由内容决定；使用仪表盘专属配色 */
function Shell({ span, children }: { span: Span; children: React.ReactNode }) {
  return (
    <div
      style={{
        ...spanStyle(span),
        background: 'var(--dash-surface, var(--editor-surface))',
        border: '1px solid var(--dash-border, var(--editor-border))',
        borderRadius: 'var(--radius-md)',
        boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(15, 16, 18, 0.06))',
      }}
    >
      {children}
    </div>
  );
}

/** 带标题的外壳 */
function Card({
  span,
  title,
  icon,
  titleRight,
  children,
  pad = '12px 14px',
  minHeight,
}: {
  span: Span;
  title: string;
  icon: React.ReactNode;
  titleRight?: React.ReactNode;
  children: React.ReactNode;
  pad?: string;
  minHeight?: number;
}) {
  return (
    <Shell span={span}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: pad, paddingBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ color: 'var(--dash-accent, var(--accent-strong))', flexShrink: 0 }}>{icon}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        </span>
        {titleRight}
      </div>
      <div style={{ padding: pad, minHeight }}>{children}</div>
    </Shell>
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
        padding: '5px 2px',
        fontSize: 12,
        borderBottom: '1px solid var(--editor-border)',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {children}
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

/* ───────── 任务 ───────── */

function TodayTasksWidget() {
  const tasks = useTasksStore((s) => s.tasks);
  const toggleTask = useTasksStore((s) => s.toggleTask);
  const now = new Date();
  const items = useMemo(() => {
    const today = tasks.filter((t) => !t.done && isDueToday(t, now));
    const overdue = tasks.filter((t) => !t.done && isOverdue(t, now));
    const high = tasks.filter((t) => !t.done && t.priority === 'high' && !isDueToday(t, now) && !isOverdue(t, now));
    return [...today.map((t) => ({ t, tag: '今日' })), ...overdue.map((t) => ({ t, tag: '逾期' })), ...high.map((t) => ({ t, tag: '高优' }))].slice(0, 8);
  }, [tasks, now]);
  return (
    <Card span="single" title="今日任务" icon={<CheckSquare size={13} />} minHeight={110}>
      {items.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>今天没有到期 / 逾期 / 高优先级的待办</span>
      ) : (
        <div>
          {items.map(({ t, tag }) => (
            <ListRow key={t.id}>
              <button
                type="button"
                onClick={() => toggleTask(t.id)}
                aria-label={t.done ? '标记为未完成' : '标记为已完成'}
                style={{ width: 14, height: 14, borderRadius: 4, border: `1px solid ${t.done ? 'var(--success-500)' : 'var(--editor-border)'}`, background: t.done ? 'var(--success-500)' : 'transparent', cursor: 'pointer', padding: 0, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: t.done ? 'line-through' : undefined }}>{t.title}</span>
              <span style={{ fontSize: 10, color: tag === '逾期' ? 'var(--error-600, #dc2626)' : tag === '今日' ? 'var(--accent-strong)' : 'var(--warning-600, #92400e)' }}>{tag}</span>
            </ListRow>
          ))}
        </div>
      )}
    </Card>
  );
}

function OverdueWidget() {
  const tasks = useTasksStore((s) => s.tasks);
  const now = new Date();
  const items = tasks.filter((t) => !t.done && isOverdue(t, now));
  return (
    <Card span="single" title="逾期任务" icon={<AlertTriangle size={13} />} minHeight={110}>
      {items.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有逾期的待办</span>
      ) : (
        <div>
          {items.slice(0, 8).map((t) => (
            <ListRow key={t.id}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--error-600, #dc2626)' }}>{t.title}</span>
              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>{t.dueDate}</span>
            </ListRow>
          ))}
        </div>
      )}
    </Card>
  );
}

function Upcoming7Widget() {
  const tasks = useTasksStore((s) => s.tasks);
  const now = new Date();
  const todayKey = toDateKey(now);
  const items = useMemo(() => {
    const cutoffKey = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    return tasks.filter((t) => !t.done && t.dueDate && t.dueDate > todayKey && t.dueDate <= cutoffKey).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '')).slice(0, 10);
  }, [tasks, now, todayKey]);
  return (
    <Card span="single" title="未来 7 天" icon={<CalendarRange size={13} />} minHeight={110}>
      {items.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>未来 7 天没有到期任务</span>
      ) : (
        <div>
          {items.map((t) => (
            <ListRow key={t.id}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>{t.dueDate}</span>
            </ListRow>
          ))}
        </div>
      )}
    </Card>
  );
}

function RepeatPreviewWidget() {
  const tasks = useTasksStore((s) => s.tasks);
  const now = new Date();
  const items = tasks.filter((t) => !t.done && t.repeat).slice(0, 8);
  return (
    <Card span="single" title="重复任务" icon={<Repeat size={13} />} minHeight={110}>
      {items.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有设置重复规则的待办</span>
      ) : (
        <div>
          {items.map((t) => (
            <ListRow key={t.id}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
              <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>{t.repeat === 'daily' ? '每天' : t.repeat === 'weekly' ? '每周' : '每月'} → {nextRepeatDue(t.dueDate, t.repeat!, now)}</span>
            </ListRow>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ───────── 内容 ───────── */

function JournalWidget() {
  const today = toDateKey(new Date());
  const written = isJournalDay(today);
  const streak = journalStreak();
  const total = journalDayCount();
  const writeOrOpen = async () => {
    const ok = await openJournal(today);
    if (ok) showToast(written ? '已打开今天的日记' : '已打开并开始今天的日记', 'success');
  };
  return (
    <Card span="single" title="今日日记" icon={<NotebookPen size={13} />} titleRight={<span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{streak > 0 ? `连续 ${streak} 天` : '今天开始'}</span>} minHeight={110}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch' }}>
        <button type="button" className="nb-btn nb-btn-primary" onClick={() => void writeOrOpen()} style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px' }}>
          <NotebookPen size={13} />
          {written ? '打开今天的日记' : '写今天的日记'}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--editor-text-muted)' }}>
          <span>共 {total} 篇</span>
        </div>
      </div>
    </Card>
  );
}

function MiniCalendarWidget({ onOpenCalendar }: { onOpenCalendar: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month0: d.getMonth() };
  });
  const grid = useMemo(() => buildMonthGrid(cursor.year, cursor.month0), [cursor]);
  const today = toDateKey(new Date());
  const taskDays = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) if (!t.done && t.dueDate) map.set(t.dueDate, (map.get(t.dueDate) ?? 0) + 1);
    return map;
  }, [tasks]);
  return (
    <Card
      span="double"
      title="迷你月历"
      icon={<CalendarDays size={13} />}
      titleRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setCursor((c) => ({ year: c.year, month0: c.month0 - 1 }))} aria-label="上月"><ChevronLeft size={11} /></button>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setCursor((c) => ({ year: c.year, month0: c.month0 + 1 }))} aria-label="下月"><ChevronRight size={11} /></button>
        </div>
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{monthTitle(cursor.year, cursor.month0)}</span>
        <button type="button" className="nb-btn nb-btn-soft" onClick={onOpenCalendar} style={{ fontSize: 11 }}>打开日历</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
        {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
          <div key={w} style={{ fontSize: 11, color: 'var(--editor-text-muted)', textAlign: 'center' }}>{w}</div>
        ))}
        {grid.map((day) => {
          const key = toDateKey(day);
          const inMonth = isSameMonth(day, cursor.year, cursor.month0);
          const count = inMonth ? taskDays.get(key) ?? 0 : 0;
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

function FavoritesWidget() {
  const data = useFavoritesStore((s) => s.data);
  const openFavoritesModal = useFavoritesStore((s) => s.openFavoritesModal);
  const files = useMemo(() => {
    const out: Array<{ name: string; path: string }> = [];
    const walk = (nodes: typeof data.roots) => {
      for (const n of nodes) {
        if (n.type === 'file') out.push({ name: n.name, path: n.path });
        else walk(n.children);
      }
    };
    walk(data.roots);
    return out.slice(0, 8);
  }, [data]);
  return (
    <Card span="single" title="收藏 / 置顶" icon={<Star size={13} />} titleRight={<button type="button" className="nb-btn nb-btn-soft" onClick={() => openFavoritesModal()} style={{ fontSize: 11 }}>管理</button>} minHeight={110}>
      {files.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有收藏，点「管理」添加</span>
      ) : (
        <div>
          {files.map((f) => (
            <ListRow key={f.path} onClick={() => void openNotePath(f.path)}>
              <FileSearch size={12} color="var(--editor-text-muted)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
            </ListRow>
          ))}
        </div>
      )}
    </Card>
  );
}

function TagOverviewWidget() {
  const docs = useTagsStore((s) => s.docs);
  const openManager = useTagsStore((s) => s.setManagerOpen);
  const top = useMemo(() => {
    const tree = useTagsStore.getState().getTagTree();
    const flat: Array<{ name: string; count: number }> = [];
    const walk = (nodes: typeof tree) => {
      for (const n of nodes) {
        flat.push({ name: n.name, count: n.count });
        walk(n.children);
      }
    };
    walk(tree);
    return flat.sort((a, b) => b.count - a.count).slice(0, 10);
  }, [docs]);
  return (
    <Card span="double" title="标签速览" icon={<Tag size={13} />} titleRight={<button type="button" className="nb-btn nb-btn-soft" onClick={() => openManager(true)} style={{ fontSize: 11 }}>管理</button>}>
      {top.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有标签</span>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {top.map((t) => (
            <button key={t.name} type="button" onClick={() => openManager(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, border: '1px solid var(--editor-border)', background: 'var(--editor-bg)', color: 'var(--editor-text)', fontSize: 12, cursor: 'pointer' }}>
              <Tag size={11} color="var(--accent-strong)" />
              {t.name}
              <span style={{ color: 'var(--editor-text-muted)', fontSize: 11 }}>{t.count}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

function TodayOverviewWidget({ onOpenTasks, onOpenCalendar }: { onOpenTasks: () => void; onOpenCalendar: () => void }) {
  const tasks = useTasksStore((s) => s.tasks);
  const today = toDateKey(new Date());
  const todayTasks = tasks.filter((t) => !t.done && t.dueDate === today).length;
  const overdue = tasks.filter((t) => !t.done && isOverdue(t, new Date())).length;
  const journalToday = isJournalDay(today) ? 1 : 0;
  return (
    <Card span="single" title="今日总览" icon={<LayoutDashboard size={13} />} minHeight={110}>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" onClick={onOpenTasks} style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 6, background: 'var(--editor-bg)', padding: '8px 4px', cursor: 'pointer' }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent-strong)' }}>{todayTasks}</div>
          <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>今日任务</div>
        </button>
        <button type="button" onClick={() => void openJournal(today)} style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 6, background: 'var(--editor-bg)', padding: '8px 4px', cursor: 'pointer' }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent-strong)' }}>{journalToday ? '✓' : '—'}</div>
          <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>今日日记</div>
        </button>
        <button type="button" onClick={onOpenCalendar} style={{ flex: 1, border: '1px solid var(--editor-border)', borderRadius: 6, background: 'var(--editor-bg)', padding: '8px 4px', cursor: 'pointer' }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--error-600, #dc2626)' }}>{overdue}</div>
          <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>逾期</div>
        </button>
      </div>
    </Card>
  );
}

/* ───────── 写作 ───────── */

function HeatmapWidget() {
  const daily = useMemo(() => getRecentDaily(84), []);
  const max = Math.max(1, ...daily.map((d) => d.chars));
  const total = daily.reduce((sum, d) => sum + d.chars, 0);
  const activeDays = daily.filter((d) => d.chars > 0).length;

  // 按周分列、周一在上：首日前的空位补齐，整卡铺满宽度
  const firstWeekday = daily.length > 0 ? (new Date(`${daily[0].date}T00:00:00`).getDay() + 6) % 7 : 0;
  const cells: Array<{ date: string; chars: number } | null> = [...Array<null>(firstWeekday).fill(null), ...daily];
  const weekCount = Math.ceil(cells.length / 7);
  const shade = (chars: number) =>
    chars > 0
      ? `color-mix(in srgb, var(--dash-accent, var(--accent-strong)) ${Math.min(100, 14 + (chars / max) * 86)}%, var(--editor-surface))`
      : 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 8%, var(--editor-surface))';

  return (
    <Card
      span="double"
      title="写作热力图"
      icon={<Grid3x3 size={13} />}
      titleRight={<span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>近 12 周</span>}
    >
      <div style={{ display: 'flex', gap: 6 }}>
        <div style={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gap: 4, fontSize: 10, lineHeight: 1, color: 'var(--editor-text-muted)', flexShrink: 0, padding: '1px 0' }}>
          {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
            <span key={w} style={{ height: '100%', display: 'flex', alignItems: 'center' }}>{w}</span>
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateRows: 'repeat(7, auto)', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)', gap: 4 }}>
          {Array.from({ length: weekCount * 7 }, (_, i) => {
            const day = cells[i] ?? null;
            return (
              <div
                key={i}
                title={day ? `${day.date}：${day.chars} 字` : undefined}
                style={{
                  width: '100%',
                  aspectRatio: '1 / 1',
                  borderRadius: 4,
                  background: day ? shade(day.chars) : 'transparent',
                }}
              />
            );
          })}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, fontSize: 11, color: 'var(--editor-text-muted)', flexWrap: 'wrap' }}>
        <span>合计 <b style={{ color: 'var(--dash-accent, var(--accent-strong))' }}>{total.toLocaleString()}</b> 字 · 活跃 {activeDays} 天</span>
        <span style={{ flex: 1 }} />
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          少
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
            <span
              key={ratio}
              style={{
                width: 10,
                height: 10,
                borderRadius: 3,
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
    </Card>
  );
}

function YearTodayWidget() {
  const root = useExplorerStore((s) => s.root);
  const [note, setNote] = useState<{ path: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!root) {
      setNote(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const snap = await loadNoteIndex(root);
        const now = new Date();
        const mm = `${now.getMonth() + 1}`.padStart(2, '0');
        const dd = `${now.getDate()}`.padStart(2, '0');
        const candidates = snap.entries
          .filter((e) => e.isMarkdown && e.mtime)
          .filter((e) => {
            const d = new Date(e.mtime);
            return d.getFullYear() < now.getFullYear() && `${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}` === `${mm}-${dd}`;
          })
          .sort(() => Math.random() - 0.5)
          .slice(0, 3);
        if (!cancelled && candidates.length) setNote({ path: candidates[0].path, name: candidates[0].stem });
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [root]);
  return (
    <Card span="single" title="那年今日" icon={<Sparkles size={13} />} minHeight={110}>
      {loading ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>寻找历史笔记中…</span>
      ) : !note ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>没有往年的今天写的笔记</span>
      ) : (
        <button type="button" className="nb-btn nb-btn-soft" onClick={() => void openNotePath(note.path)} style={{ width: '100%', textAlign: 'left', fontSize: 12, justifyContent: 'flex-start' }}>
          <Sparkles size={12} color="var(--accent-strong)" style={{ marginRight: 6 }} />
          {note.name}
        </button>
      )}
    </Card>
  );
}

function MonthlyStatsWidget() {
  const now = new Date();
  const monthChars = useMemo(() => getMonthChars(now.getFullYear(), now.getMonth()), [now]);
  const streak = getStreakDays(now);
  const journalThisMonth = journalDays().filter((d) => d.startsWith(`${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}`)).length;
  return (
    <Card span="single" title="月度统计" icon={<BarChart3 size={13} />} minHeight={110}>
      <div style={{ display: 'flex', gap: 6 }}>
        <Stat label="本月字数" value={monthChars.toLocaleString()} />
        <Stat label="连续天数" value={streak} />
        <Stat label="本月日记" value={journalThisMonth} />
      </div>
    </Card>
  );
}

/* ───────── 知识（文档统计 + 文档图谱） ───────── */

function DocStatsWidget() {
  const root = useExplorerStore((s) => s.root);
  const docs = useTagsStore((s) => s.docs);
  const tagCount = useMemo(() => useTagsStore.getState().getTagTree().reduce((sum, n) => sum + n.total, 0), [docs]);
  const [stats, setStats] = useState<{ notes: number; files: number; images: number } | null>(null);
  useEffect(() => {
    if (!root) {
      setStats(null);
      return;
    }
    let cancelled = false;
    loadNoteIndex(root).then((snap) => {
      if (cancelled) return;
      const notes = snap.entries.filter((e) => e.isMarkdown).length;
      const files = snap.entries.filter((e) => !e.dir).length;
      const images = snap.entries.filter((e) => !e.dir && /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|tif?f)$/i.test(e.path)).length;
      setStats({ notes, files, images });
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [root]);
  return (
    <Card span="single" title="文档统计" icon={<FileStack size={13} />} minHeight={110}>
      {!stats ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>读取索引中…</span>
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

/* ───────── 知识（文档图谱，复用全局图谱） ───────── */

function GlobalGraphWidget() {
  const { graph, loading } = useLinkGraph(null);
  const openOverlay = () => useLinkGraphStore.getState().show('global');

  return (
    <div
      style={{
        width: '100%',
        height: 'auto',
        minWidth: 0,
        background: 'var(--dash-surface, var(--editor-surface))',
        border: '1px solid var(--dash-border, var(--editor-border))',
        borderRadius: 'var(--radius-md)',
        boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(15, 16, 18, 0.06))',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 12px', paddingBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ color: 'var(--dash-accent, var(--accent-strong))' }}><Network size={13} /></span>
          文档图谱
        </span>
        <button type="button" className="nb-btn nb-btn-soft" onClick={openOverlay} aria-label="放大全局图谱" title="放大全局图谱" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Maximize size={11} />
          放大
        </button>
      </div>
      <div
        style={
          {
            position: 'relative',
            aspectRatio: '1 / 1',
            margin: '0 12px 12px',
            borderRadius: 8,
            overflow: 'hidden',
            border: '1px solid var(--dash-border, var(--editor-border))',
            background:
              'linear-gradient(150deg, color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 9%, var(--editor-bg)), color-mix(in srgb, var(--dash-accent-2, #0ea5e9) 7%, var(--editor-bg)))',
            // 仪表盘专属配色：从固定靛蓝/青蓝与主题表面混合，明暗主题都可读
            '--editor-text': 'color-mix(in srgb, var(--editor-text) 90%, var(--editor-surface))',
            '--editor-text-muted': 'color-mix(in srgb, var(--editor-text) 52%, var(--editor-surface))',
            '--editor-border': 'color-mix(in srgb, var(--editor-text) 24%, var(--editor-surface))',
            '--editor-link': 'color-mix(in srgb, var(--dash-accent, var(--accent-strong)) 78%, var(--editor-surface))',
            // 连线与文件节点专用色
            '--editor-graph-edge': 'color-mix(in srgb, var(--editor-text) 38%, var(--editor-surface))',
            '--editor-graph-file': 'color-mix(in srgb, var(--dash-accent-2, #0ea5e9) 82%, var(--editor-surface))',
          } as React.CSSProperties
        }
      >
        {loading || !graph ? (
          <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--editor-text-muted)' }}>构建图谱中…</span>
        ) : (
          <LinkGraphView graph={graph} focusId={null} onOpenNode={(node) => void openGraphNode(node)} variant="panel" />
        )}
      </div>
    </div>
  );
}

/* ───────── 数据 ───────── */

function SyncBackupWidget() {
  const config = useSyncStore((s) => s.config);
  const status = useSyncStore((s) => s.status);
  const exportDays = useMemo(() => daysSinceLastExport(), []);
  const syncDir = config?.sync?.rootDir?.trim() || null;
  const lastSyncAt = status?.lastSync?.at;
  const lastBackupAt = status?.lastBackup?.at;
  return (
    <Card span="single" title="同步 / 备份" icon={<Cloud size={13} />} minHeight={110}>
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

/* ───────── 内容（最近文档 / 暂存区） ───────── */

function RecentDocsWidget() {
  const [recent, setRecent] = useState<RecentDoc[]>([]);
  useEffect(() => {
    let cancelled = false;
    void loadRecentDocs(8)
      .then((docs) => {
        if (!cancelled) setRecent(docs);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <Card
      span="double"
      title="最近文档"
      icon={<Clock size={13} />}
      titleRight={<span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>继续上次的工作</span>}
    >
      {recent.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>还没有打开过文档</span>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
          {recent.map((doc) => (
            <button
              key={doc.path}
              type="button"
              onClick={() => void openDocument(doc.path)}
              title={doc.path}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 9px',
                minWidth: 0,
                border: '1px solid var(--dash-border, var(--editor-border))',
                borderRadius: 8,
                background: 'var(--dash-stat-bg, var(--editor-bg))',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'border-color 120ms ease, transform 120ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--dash-accent, var(--accent-strong))';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--dash-border, var(--editor-border))';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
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
                <span style={{ fontSize: 10, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.dir || '根目录'}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

function StagingWidget() {
  const stagingSetting = useSettingsStore((s) => s.settings.file.stagingDirectory);
  const [info, setInfo] = useState<{ path: string; files: number | null }>({ path: '', files: null });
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
  }, [stagingSetting]);
  return (
    <Card
      span="single"
      title="暂存区"
      icon={<Archive size={13} />}
      minHeight={110}
      titleRight={<span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{info.files === null ? '未创建' : `${info.files} 个文件`}</span>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div title={info.path} style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {info.path || '暂存目录'}
        </div>
        <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', lineHeight: 1.5 }}>未保存文件的临时副本，正常保存后自动清理。</div>
        <button type="button" className="nb-btn nb-btn-soft" onClick={() => void openStagingArea()} style={{ width: '100%', fontSize: 12, justifyContent: 'center' }}>
          打开暂存区
        </button>
      </div>
    </Card>
  );
}

/* ───────── 主组件 ───────── */

const WIDGET_MAP: Record<DashboardWidgetId, { node: React.ReactNode; span: Span }> = {
  todayTasks: { node: <TodayTasksWidget />, span: 'single' },
  overdue: { node: <OverdueWidget />, span: 'single' },
  upcoming7: { node: <Upcoming7Widget />, span: 'single' },
  repeatPreview: { node: <RepeatPreviewWidget />, span: 'single' },
  journal: { node: <JournalWidget />, span: 'single' },
  calendar: { node: null, span: 'double' },
  recentDocs: { node: <RecentDocsWidget />, span: 'double' },
  favorites: { node: <FavoritesWidget />, span: 'single' },
  tagOverview: { node: <TagOverviewWidget />, span: 'double' },
  todayOverview: { node: null, span: 'single' },
  heatmap: { node: <HeatmapWidget />, span: 'double' },
  yearToday: { node: <YearTodayWidget />, span: 'single' },
  monthlyStats: { node: <MonthlyStatsWidget />, span: 'single' },
  docStats: { node: <DocStatsWidget />, span: 'single' },
  graph: { node: <GlobalGraphWidget />, span: 'double' },
  staging: { node: <StagingWidget />, span: 'single' },
  syncBackup: { node: <SyncBackupWidget />, span: 'single' },
};

export function DashboardWidgets({ onOpenTasks, onOpenCalendar }: { onOpenTasks: () => void; onOpenCalendar: () => void }) {
  const order = useDashboardOrder();

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, alignItems: 'start' }}>
      {order.map((id) => {
        const entry = WIDGET_MAP[id];
        if (!entry) return null;
        let node = entry.node;
        if (id === 'calendar') node = <MiniCalendarWidget onOpenCalendar={onOpenCalendar} />;
        if (id === 'todayOverview') node = <TodayOverviewWidget onOpenTasks={onOpenTasks} onOpenCalendar={onOpenCalendar} />;
        return (
          <div key={id} style={spanStyle(entry.span)}>
            {node}
          </div>
        );
      })}
    </div>
  );
}

function useDashboardOrder(): DashboardWidgetId[] {
  const [order, setOrder] = useState<DashboardWidgetId[]>(() => loadDashboardOrder());
  useEffect(() => {
    const handler = () => setOrder(loadDashboardOrder());
    window.addEventListener('nb:dashboard-changed', handler as EventListener);
    return () => window.removeEventListener('nb:dashboard-changed', handler as EventListener);
  }, []);
  return order;
}
