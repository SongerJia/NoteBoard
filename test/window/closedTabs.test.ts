// 最近关闭标签页（Ctrl+Shift+T 重开）的栈行为
//
// 保障点：
// 1. 关闭带路径的真实文档时记录快照，且按 LIFO 弹出；
// 2. 未命名文档、工具视图（文本对比）不进栈——避免重开后内容丢失；
// 3. 同一路径重复关闭只保留最新快照；
// 4. 快照保留视图模式，供重开后恢复。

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

describe('最近关闭标签页', () => {
  it('关闭后记录快照，按 LIFO 弹出', () => {
    useWindowStore.setState({ tabs: [tab('a'), tab('b')], activeKey: 'a' });

    useWindowStore.getState().closeTab('a');
    useWindowStore.getState().closeTab('b');

    const first = useWindowStore.getState().popClosedTab();
    expect(first?.path).toContain('b.md');
    const second = useWindowStore.getState().popClosedTab();
    expect(second?.path).toContain('a.md');
    expect(useWindowStore.getState().popClosedTab()).toBeNull();
  });

  it('未命名文档与工具视图不进入栈', () => {
    useWindowStore.setState({
      tabs: [tab('untitled', { path: null }), tab('diff', { toolKind: 'textdiff' })],
      activeKey: 'untitled',
    });

    useWindowStore.getState().closeTab('untitled');
    useWindowStore.getState().closeTab('diff');

    expect(useWindowStore.getState().closedTabs).toHaveLength(0);
  });

  it('同一路径重复关闭只保留最新快照', () => {
    useWindowStore.setState({ tabs: [tab('same')], activeKey: 'same' });
    useWindowStore.getState().closeTab('same');
    useWindowStore.setState({ tabs: [tab('same', { viewMode: 'source' })], activeKey: 'same' });
    useWindowStore.getState().closeTab('same');

    const stack = useWindowStore.getState().closedTabs;
    expect(stack).toHaveLength(1);
    expect(stack[0].viewMode).toBe('source');
  });

  it('快照保留视图模式与显示名', () => {
    useWindowStore.setState({
      tabs: [tab('note', { viewMode: 'source', displayName: '读书笔记.md' })],
      activeKey: 'note',
    });
    useWindowStore.getState().closeTab('note');

    const snapshot = useWindowStore.getState().popClosedTab();
    expect(snapshot).toMatchObject({ displayName: '读书笔记.md', viewMode: 'source' });
  });
});