// NoteBoard 主页仪表盘：widget 注册表（5 类分类）与配置存储
//
// 配置存 localStorage `nb.dashboard.config`，内容是**按显示顺序排列的启用 widget id 列表**。
// - 设置页按类别分组勾选开关；
// - 首页在「编辑布局」模式下可拖拽调整顺序、关闭 widget，顺序会持久化。
// 类别与 widget 定义是静态元数据，这里统一维护。

export type DashboardCategoryId = 'tasks' | 'content' | 'writing' | 'knowledge' | 'data';

export interface DashboardCategory {
  id: DashboardCategoryId;
  label: string;
  desc: string;
}

export const DASHBOARD_CATEGORIES: DashboardCategory[] = [
  { id: 'tasks', label: '任务', desc: '待办与日程' },
  { id: 'content', label: '内容', desc: '最近文档、收藏、日记、日历与暂存区' },
  { id: 'writing', label: '写作', desc: '字数、习惯与回顾' },
  { id: 'knowledge', label: '知识', desc: '文档统计与关系图谱' },
  { id: 'data', label: '数据', desc: '同步与备份状态' },
];

export type DashboardWidgetId =
  | 'todayTasks'
  | 'overdue'
  | 'upcoming7'
  | 'repeatPreview'
  | 'journal'
  | 'calendar'
  | 'recentDocs'
  | 'favorites'
  | 'tagOverview'
  | 'todayOverview'
  | 'heatmap'
  | 'yearToday'
  | 'monthlyStats'
  | 'docStats'
  | 'graph'
  | 'staging'
  | 'syncBackup';

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  label: string;
  desc: string;
  category: DashboardCategoryId;
  /** 默认是否启用 */
  defaultEnabled: boolean;
  /** 图标名（lucide 图标组件名），由渲染层映射 */
  icon: string;
}

export const DASHBOARD_WIDGETS: DashboardWidgetMeta[] = [
  // ── 任务 ──
  { id: 'todayTasks', label: '今日任务', desc: '今日到期 / 逾期 / 高优先级待办，可勾选完成', category: 'tasks', defaultEnabled: true, icon: 'CheckSquare' },
  { id: 'overdue', label: '逾期任务', desc: '全部已逾期未完成的待办', category: 'tasks', defaultEnabled: false, icon: 'AlertTriangle' },
  { id: 'upcoming7', label: '未来 7 天', desc: '未来一周内到期的待办', category: 'tasks', defaultEnabled: false, icon: 'CalendarRange' },
  { id: 'repeatPreview', label: '重复任务', desc: '带重复规则的任务，预览下一周期', category: 'tasks', defaultEnabled: false, icon: 'Repeat' },

  // ── 内容 ──
  { id: 'journal', label: '今日日记', desc: '写/打开今天的日记，显示连续天数', category: 'content', defaultEnabled: true, icon: 'NotebookPen' },
  { id: 'calendar', label: '迷你月历', desc: '本月概览，任务与日记打点，点击打开日历', category: 'content', defaultEnabled: true, icon: 'CalendarDays' },
  { id: 'recentDocs', label: '最近文档', desc: '最近打开过的文档，点击即可继续', category: 'content', defaultEnabled: true, icon: 'FileSearch' },
  { id: 'favorites', label: '收藏 / 置顶', desc: '收藏夹里的文档，点击打开', category: 'content', defaultEnabled: true, icon: 'Star' },
  { id: 'tagOverview', label: '标签速览', desc: '标签树与常用标签，点击进标签管理', category: 'content', defaultEnabled: false, icon: 'Tag' },
  { id: 'todayOverview', label: '今日总览', desc: '今日任务 / 日记 / 改动汇总入口', category: 'content', defaultEnabled: false, icon: 'LayoutDashboard' },
  { id: 'staging', label: '暂存区', desc: '未保存文件暂存目录与文件数，一键在资源树打开', category: 'content', defaultEnabled: true, icon: 'Archive' },

  // ── 写作 ──
  { id: 'heatmap', label: '写作热力图', desc: '近 12 周每日净增字数', category: 'writing', defaultEnabled: true, icon: 'Grid3x3' },
  { id: 'yearToday', label: '那年今日', desc: '回顾历史上的今天写的笔记', category: 'writing', defaultEnabled: false, icon: 'Sparkles' },
  { id: 'monthlyStats', label: '月度统计', desc: '本月字数、连续天数与日记数', category: 'writing', defaultEnabled: false, icon: 'BarChart3' },

  // ── 知识 ──
  { id: 'docStats', label: '文档统计', desc: '笔记 / 文件 / 标签 / 图片数量', category: 'knowledge', defaultEnabled: true, icon: 'FileStack' },
  { id: 'graph', label: '文档图谱', desc: '全局笔记关系图谱的缩小版，点放大打开完整图谱', category: 'knowledge', defaultEnabled: true, icon: 'Network' },

  // ── 数据 ──
  { id: 'syncBackup', label: '同步 / 备份', desc: '上次同步与导出时间，超期提醒', category: 'data', defaultEnabled: true, icon: 'Cloud' },
];

export function getWidgetMeta(id: DashboardWidgetId): DashboardWidgetMeta | undefined {
  return DASHBOARD_WIDGETS.find((w) => w.id === id);
}

export function isDashboardWidgetId(value: string): value is DashboardWidgetId {
  return DASHBOARD_WIDGETS.some((w) => w.id === value);
}

/** 默认启用顺序（首页默认布局） */
const DEFAULT_ORDER: DashboardWidgetId[] = [
  'todayTasks',
  'journal',
  'calendar',
  'recentDocs',
  'favorites',
  'heatmap',
  'docStats',
  'staging',
  'syncBackup',
  'graph',
];

const STORE_KEY = 'nb.dashboard.config';
// 旧配置迁移标记：v2 移除检索/智能文件夹/回收站/附件 widget，新增最近文档与暂存区
const MIGRATION_KEY = 'nb.dashboard.config.v2';

/** 旧配置一次性迁移：过滤已下线的 widget，补上新增的最近文档与暂存区 */
function migrateLegacyOrder(order: DashboardWidgetId[]): DashboardWidgetId[] {
  try {
    if (localStorage.getItem(MIGRATION_KEY) === '1') return order;
    const next = [...order];
    if (!next.includes('recentDocs')) next.push('recentDocs');
    if (!next.includes('staging')) next.push('staging');
    localStorage.setItem(MIGRATION_KEY, '1');
    saveDashboardOrder(next);
    return next;
  } catch {
    return order;
  }
}

/** 读取当前启用顺序；未配置过则落默认 */
export function loadDashboardOrder(): DashboardWidgetId[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw === null) {
      saveDashboardOrder([...DEFAULT_ORDER]);
      localStorage.setItem(MIGRATION_KEY, '1');
      return [...DEFAULT_ORDER];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      saveDashboardOrder([...DEFAULT_ORDER]);
      localStorage.setItem(MIGRATION_KEY, '1');
      return [...DEFAULT_ORDER];
    }
    const valid = parsed.filter((id): id is DashboardWidgetId => typeof id === 'string' && isDashboardWidgetId(id));
    return migrateLegacyOrder(valid);
  } catch {
    return [...DEFAULT_ORDER];
  }
}

export function saveDashboardOrder(order: DashboardWidgetId[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(order));
  } catch {
    // 隐私模式等场景忽略
  }
}

/** 切换 widget 启用/关闭；启用时追加到末尾 */
export function toggleDashboardWidget(id: DashboardWidgetId): DashboardWidgetId[] {
  const current = loadDashboardOrder();
  const next = current.includes(id) ? current.filter((w) => w !== id) : [...current, id];
  saveDashboardOrder(next);
  return next;
}

/** 上下移动（仅启用集内） */
export function moveDashboardWidget(id: DashboardWidgetId, direction: -1 | 1): DashboardWidgetId[] {
  const order = loadDashboardOrder();
  const idx = order.indexOf(id);
  if (idx < 0) return order;
  const target = idx + direction;
  if (target < 0 || target >= order.length) return order;
  const next = [...order];
  [next[idx], next[target]] = [next[target], next[idx]];
  saveDashboardOrder(next);
  return next;
}

/** 拖拽重排：把 fromId 移到 toId 的位置 */
export function reorderDashboardWidget(fromId: DashboardWidgetId, toId: DashboardWidgetId): DashboardWidgetId[] {
  const order = loadDashboardOrder();
  const from = order.indexOf(fromId);
  const to = order.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return order;
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, fromId);
  saveDashboardOrder(next);
  return next;
}

/** 恢复默认 */
export function resetDashboardConfig(): DashboardWidgetId[] {
  const next = [...DEFAULT_ORDER];
  saveDashboardOrder(next);
  return next;
}