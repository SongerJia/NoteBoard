import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_ORDER,
  DASHBOARD_WIDGETS,
  WIDGET_ACCENT,
  DASHBOARD_HEATMAP_WEEKS,
  DASHBOARD_RECENT_COUNT,
} from '../../src/features/dashboard/dashboardConfig';

describe('仪表盘固定配置', () => {
  it('默认顺序 6 张卡片且无重复', () => {
    expect(DASHBOARD_ORDER).toEqual(['taskOverview', 'quickLinks', 'calendar', 'heatmap', 'graph', 'docStats']);
    expect(new Set(DASHBOARD_ORDER).size).toBe(DASHBOARD_ORDER.length);
  });

  it('顺序中的 id 都有元数据与强调色', () => {
    for (const id of DASHBOARD_ORDER) {
      expect(DASHBOARD_WIDGETS.some((widget) => widget.id === id)).toBe(true);
      expect(WIDGET_ACCENT[id]).toBeTruthy();
    }
  });

  it('卡片强调色按分类区分', () => {
    expect(WIDGET_ACCENT.taskOverview).toBe('#6366f1');
    expect(WIDGET_ACCENT.calendar).toBe('#0ea5e9');
    expect(WIDGET_ACCENT.heatmap).toBe('#14b8a6');
    expect(WIDGET_ACCENT.graph).toBe('#a855f7');
    expect(WIDGET_ACCENT.syncBackup).toBe('#f59e0b');
  });

  it('固定显示参数', () => {
    expect(DASHBOARD_HEATMAP_WEEKS).toBe(12);
    expect(DASHBOARD_RECENT_COUNT).toBe(6);
  });
});