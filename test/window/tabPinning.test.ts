// 标签固定（pin）：排序与批量关闭语义
//
// 约定：固定标签排在最前（固定组内保持相对顺序）；批量关闭（其他/左侧/右侧/全部）跳过固定标签；
// 取消固定保持当前位置。

import { beforeEach, describe, expect, it } from 'vitest';
import { useWindowStore, type Tab } from '../../src/stores/windowStore';

function tab(key: string, overrides: Partial<Tab> = {}): Tab {
  return {
    key,
    displayName: `${key}.md`,
    path: `C:\\notes\\${key}.md`,
    kind: 'markdown',
    language: 'markdown',
    isDirty: false,
    isPreview: false,
    viewMode: 'visual',
    externalStatus: null,
    isDetached: false,
    ...overrides,
  };
}

beforeEach(() => {
  useWindowStore.setState({
    tabs: [],
    activeKey: null,
    closedTabs: [],
    pendingCloseKeys: [],
    isWindowClosing: false,
  });
});

describe('固定标签', () => {
  it('固定后移动到最前，取消固定保持原位', () => {
    useWindowStore.setState({ tabs: [tab('a'), tab('b'), tab('c')], activeKey: 'a' });

    useWindowStore.getState().toggleTabPinned('c');
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['c', 'a', 'b']);
    expect(useWindowStore.getState().tabs[0].pinned).toBe(true);

    useWindowStore.getState().toggleTabPinned('c');
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['c', 'a', 'b']);
    expect(useWindowStore.getState().tabs[0].pinned).toBeFalsy();
  });

  it('多个固定标签保持相对顺序', () => {
    useWindowStore.setState({ tabs: [tab('a'), tab('b'), tab('c'), tab('d')], activeKey: 'a' });
    useWindowStore.getState().toggleTabPinned('b');
    useWindowStore.getState().toggleTabPinned('d');
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('关闭其他时保留固定标签', () => {
    useWindowStore.setState({
      tabs: [tab('p1', { pinned: true }), tab('x'), tab('y')],
      activeKey: 'x',
    });
    useWindowStore.getState().closeOtherTabs('x');
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['p1', 'x']);
  });

  it('关闭全部时保留固定标签', () => {
    useWindowStore.setState({
      tabs: [tab('p1', { pinned: true }), tab('p2', { pinned: true }), tab('x')],
      activeKey: 'x',
    });
    useWindowStore.getState().closeAllTabs();
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['p1', 'p2']);
    expect(useWindowStore.getState().activeKey).toBe('p1');
  });

  it('关闭右侧时跳过固定标签', () => {
    useWindowStore.setState({
      tabs: [tab('a'), tab('b'), tab('p', { pinned: true }), tab('c')],
      activeKey: 'a',
    });
    useWindowStore.getState().closeTabsRight('a');
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['a', 'p']);
  });

  it('批量关闭的脏检查只看非固定标签', () => {
    useWindowStore.setState({
      tabs: [tab('p', { pinned: true, isDirty: true }), tab('a'), tab('b')],
      activeKey: 'a',
    });
    // 固定标签脏不应触发确认弹窗（它也不会被关闭）
    useWindowStore.getState().requestCloseAll();
    expect(useWindowStore.getState().pendingCloseKeys).toEqual([]);
    expect(useWindowStore.getState().tabs.map((t) => t.key)).toEqual(['p']);
  });
});