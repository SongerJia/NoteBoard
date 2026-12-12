// 专注写作 / 打字机滚动：会话级开关

import { describe, expect, it } from 'vitest';
import { useLayoutStore } from '../../src/stores/layoutStore';

describe('focusMode / typewriterMode', () => {
  it('默认关闭', () => {
    expect(useLayoutStore.getState().focusMode).toBe(false);
    expect(useLayoutStore.getState().typewriterMode).toBe(false);
  });

  it('可独立切换', () => {
    useLayoutStore.getState().setFocusMode(true);
    expect(useLayoutStore.getState().focusMode).toBe(true);
    useLayoutStore.getState().setTypewriterMode(true);
    expect(useLayoutStore.getState().typewriterMode).toBe(true);
    useLayoutStore.getState().setFocusMode(false);
    expect(useLayoutStore.getState().focusMode).toBe(false);
    expect(useLayoutStore.getState().typewriterMode).toBe(true);
  });

  it('不进入布局持久化字段', () => {
    useLayoutStore.getState().setFocusMode(true);
    const persisted = useLayoutStore.getState().toLayout();
    expect(Object.keys(persisted)).not.toContain('focusMode');
    expect(Object.keys(persisted)).not.toContain('typewriterMode');
  });
});