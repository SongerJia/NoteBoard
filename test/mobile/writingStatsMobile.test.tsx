// 移动端「统计」分页：写作热力图与统计数字来自 writingStats（localStorage），桌面与手机同源。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MobileWritingStats } from '../../src/mobile/MobileWritingStats';

describe('移动端写作统计', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  it('渲染热力图与今日 / 本月 / 连续天数统计', async () => {
    const today = new Date().toISOString().slice(0, 10);
    localStorage.setItem('nb.stats.daily', JSON.stringify({ [today]: { chars: 12 } }));

    await act(async () => {
      root.render(<MobileWritingStats />);
    });

    const text = host.textContent ?? '';
    expect(text).toContain('写作热力图');
    expect(text).toContain('今日字数');
    expect(text).toContain('本月字数');
    expect(text).toContain('连续天数');
    expect(text).toContain('合计');
    expect(text).toContain('活跃');
    expect(host.querySelectorAll('.nb-m-heatmap-cell').length).toBeGreaterThan(0);
  });
});