import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadDashboardOrder,
  moveDashboardWidget,
  resetDashboardConfig,
  toggleDashboardWidget,
} from '../../src/features/dashboard/dashboardConfig';

beforeEach(() => {
  localStorage.clear();
});

const DEFAULT = ['todayTasks', 'journal', 'calendar', 'favorites', 'heatmap', 'docStats', 'syncBackup', 'graph'];

describe('仪表盘配置', () => {
  it('默认顺序', () => {
    expect(loadDashboardOrder()).toEqual(DEFAULT);
  });

  it('关闭 widget：从启用集移除', () => {
    const order = toggleDashboardWidget('graph');
    expect(order).toEqual(DEFAULT.filter((w) => w !== 'graph'));
    expect(loadDashboardOrder()).toEqual(DEFAULT.filter((w) => w !== 'graph'));
  });

  it('重新启用追加到末尾', () => {
    toggleDashboardWidget('graph');
    const order = toggleDashboardWidget('graph');
    expect(order).toEqual(DEFAULT);
  });

  it('上下移动调整顺序', () => {
    const order = moveDashboardWidget('journal', -1);
    expect(order[0]).toBe('journal');
    const back = moveDashboardWidget('journal', 1);
    expect(back).toEqual(DEFAULT);
  });

  it('恢复默认', () => {
    toggleDashboardWidget('todayTasks');
    moveDashboardWidget('graph', -1);
    const order = resetDashboardConfig();
    expect(order).toEqual(DEFAULT);
  });
});
