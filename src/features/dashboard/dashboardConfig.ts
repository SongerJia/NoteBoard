// NoteBoard 主页仪表盘：固定布局与各卡片强调色
//
// 仪表盘不再提供用户自定义（不提供拖拽 / 隐藏 / 折叠 / 预设切换），
// 首页固定渲染 `DASHBOARD_ORDER` 中的卡片；每个卡片可拥有自己的强调色，
// 但字体统一继承当前设置的内容字体（--content-font-family）。

export type DashboardWidgetId =
  | 'taskOverview'
  | 'quickLinks'
  | 'calendar'
  | 'heatmap'
  | 'docStats'
  | 'graph'
  | 'tagOverview'
  | 'todayOverview'
  | 'writingReview'
  | 'staging'
  | 'syncBackup';

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  label: string;
  desc: string;
  icon: string;
}

export const DASHBOARD_WIDGETS: DashboardWidgetMeta[] = [
  { id: 'taskOverview', label: '任务概览', desc: '今日 / 逾期 / 未来 7 天 / 重复任务，Tab 切换，可勾选完成', icon: 'CheckSquare' },
  { id: 'quickLinks', label: '快捷入口', desc: '最近文档 / 收藏置顶，Tab 切换，点击即可继续', icon: 'Clock' },
  { id: 'calendar', label: '迷你月历', desc: '本月概览，任务与日记打点，点击打开日历', icon: 'CalendarDays' },
  { id: 'heatmap', label: '写作热力图', desc: '近 12 周每日净增字数', icon: 'Grid3x3' },
  { id: 'docStats', label: '文档统计', desc: '笔记 / 文件 / 标签 / 图片数量', icon: 'FileStack' },
  { id: 'graph', label: '文档图谱', desc: '全局笔记关系图谱的缩小版，可放大查看完整图谱', icon: 'Network' },
  { id: 'tagOverview', label: '标签速览', desc: '标签树与常用标签，点击进标签管理', icon: 'Tag' },
  { id: 'todayOverview', label: '今日总览', desc: '今日任务 / 日记 / 逾期汇总入口', icon: 'LayoutDashboard' },
  { id: 'writingReview', label: '写作回顾', desc: '今日日记 / 月度统计 / 那年今日，Tab 切换', icon: 'Sparkles' },
  { id: 'staging', label: '暂存区', desc: '未保存文件暂存目录与文件数', icon: 'Archive' },
  { id: 'syncBackup', label: '同步 / 备份', desc: '上次同步与导出时间，超期提醒', icon: 'Cloud' },
];

/** 首页固定卡片顺序（3 列网格下每行正好填满） */
export const DASHBOARD_ORDER: DashboardWidgetId[] = ['taskOverview', 'quickLinks', 'calendar', 'heatmap', 'graph', 'docStats'];

/** 各卡片强调色：分类各有色调，与主题表面混合后自适应明暗主题 */
export const WIDGET_ACCENT: Record<DashboardWidgetId, string> = {
  taskOverview: '#6366f1',
  quickLinks: '#0ea5e9',
  calendar: '#0ea5e9',
  heatmap: '#14b8a6',
  docStats: '#a855f7',
  graph: '#a855f7',
  tagOverview: '#0ea5e9',
  todayOverview: '#6366f1',
  writingReview: '#14b8a6',
  staging: '#0ea5e9',
  syncBackup: '#f59e0b',
};

export const DASHBOARD_HEATMAP_WEEKS = 12;
export const DASHBOARD_RECENT_COUNT = 6;