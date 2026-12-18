// 设置 - 仪表盘：按 6 类分组，每类下勾选启用 widget（在「通用」里「新建入口」下方）

import { useEffect, useState } from 'react';
import {
  CheckSquare,
  AlertTriangle,
  CalendarRange,
  Repeat,
  NotebookPen,
  CalendarDays,
  Star,
  Tag,
  FolderSearch,
  LayoutDashboard,
  Grid3x3,
  Sparkles,
  BarChart3,
  FileStack,
  Network,
  Cloud,
  Trash2,
  HardDrive,
  Search,
  History,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import {
  DASHBOARD_CATEGORIES,
  DASHBOARD_WIDGETS,
  loadDashboardOrder,
  moveDashboardWidget,
  resetDashboardConfig,
  toggleDashboardWidget,
  type DashboardWidgetId,
} from '../../features/dashboard/dashboardConfig';

const ICONS: Record<string, LucideIcon> = {
  CheckSquare,
  AlertTriangle,
  CalendarRange,
  Repeat,
  NotebookPen,
  CalendarDays,
  Star,
  Tag,
  FolderSearch,
  LayoutDashboard,
  Grid3x3,
  Sparkles,
  BarChart3,
  FileStack,
  Network,
  Cloud,
  Trash2,
  HardDrive,
  Search,
  History,
};

export function DashboardSettings() {
  const [order, setOrder] = useState<DashboardWidgetId[]>(() => loadDashboardOrder());

  useEffect(() => {
    const handler = () => setOrder(loadDashboardOrder());
    window.addEventListener('nb:dashboard-changed', handler as EventListener);
    return () => window.removeEventListener('nb:dashboard-changed', handler as EventListener);
  }, []);

  const apply = (next: DashboardWidgetId[]) => {
    setOrder(next);
    window.dispatchEvent(new Event('nb:dashboard-changed'));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>
        主页（无打开文档时显示）的仪表盘内容，按类别分组。勾选启用，用上下箭头调整类别内显示顺序；
        首页「编辑布局」模式下可直接拖拽调整，顺序一致。未启用的 widget 不显示。
      </div>

      {DASHBOARD_CATEGORIES.map((cat) => {
        const widgets = DASHBOARD_WIDGETS.filter((w) => w.category === cat.id);
        if (widgets.length === 0) return null;
        return (
          <div key={cat.id}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--editor-text)' }}>{cat.label}</span>
              <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{cat.desc}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {widgets.map((meta) => {
                const Icon = ICONS[meta.icon];
                const enabled = order.includes(meta.id);
                const idx = order.indexOf(meta.id);
                return (
                  <div
                    key={meta.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--editor-border)',
                      background: enabled ? 'var(--editor-surface)' : 'transparent',
                    }}
                  >
                    <span style={{ color: 'var(--accent-strong)', display: 'inline-flex', flexShrink: 0 }}>{Icon ? <Icon size={14} /> : null}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text)' }}>{meta.label}</div>
                      <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.desc}</div>
                    </div>
                    {enabled && (
                      <>
                        <button type="button" className="nb-btn nb-btn-soft" disabled={idx === 0} aria-label={`上移 ${meta.label}`} onClick={() => apply(moveDashboardWidget(meta.id, -1))} style={{ display: 'inline-flex', padding: '2px 4px' }}>▲</button>
                        <button type="button" className="nb-btn nb-btn-soft" disabled={idx === order.length - 1} aria-label={`下移 ${meta.label}`} onClick={() => apply(moveDashboardWidget(meta.id, 1))} style={{ display: 'inline-flex', padding: '2px 4px' }}>▼</button>
                      </>
                    )}
                    <button
                      type="button"
                      className={enabled ? 'nb-btn nb-btn-primary' : 'nb-btn nb-btn-soft'}
                      onClick={() => apply(toggleDashboardWidget(meta.id))}
                      style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                    >
                      {enabled ? '已启用' : '启用'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="nb-btn nb-btn-soft"
          onClick={() => apply(resetDashboardConfig())}
          style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <RotateCcw size={12} />
          恢复默认
        </button>
      </div>
    </div>
  );
}
