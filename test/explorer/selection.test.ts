// 文件树多选：单选 / Ctrl 切换 / Shift 连选 / 全选 / 清空 / 可见顺序

import { beforeEach, describe, expect, it } from 'vitest';
import type { FileTreeNode } from '../../src/core/ipc/types';
import { useExplorerStore } from '../../src/features/explorer/explorerStore';
import { pathKey } from '../../src/features/explorer/pathUtils';

const node = (name: string, over: Partial<FileTreeNode> = {}): FileTreeNode => ({
  path: `C:/w/${name}`,
  name,
  isDir: false,
  kind: 'markdown',
  size: 1,
  mtime: 1,
  isHidden: false,
  isSymlink: false,
  ...over,
});

const dir = (name: string) => node(name, { isDir: true, kind: null });

beforeEach(() => {
  useExplorerStore.getState().clear();
  const root = 'C:/w';
  const children = [dir('docs'), node('a.md'), node('b.md'), node('c.md')];
  useExplorerStore.getState().setRoot(root, children);
  useExplorerStore.getState().expand('C:/w/docs', [node('x.md'), node('y.md')]);
});

const names = () => [...useExplorerStore.getState().selected.values()].map((n) => n.name).sort();

describe('可见节点顺序', () => {
  it('目录在前，展开的目录插入其子项', () => {
    const visible = useExplorerStore.getState().getVisibleNodes().map((n) => n.name);
    expect(visible).toEqual(['docs', 'x.md', 'y.md', 'a.md', 'b.md', 'c.md']);
  });
});

describe('选择操作', () => {
  it('单选替换选择并设置锚点', () => {
    const a = useExplorerStore.getState().getVisibleNodes().find((n) => n.name === 'a.md')!;
    useExplorerStore.getState().setSelectionSingle(a);
    expect(names()).toEqual(['a.md']);
    expect(useExplorerStore.getState().selectionAnchor).toBe(pathKey('C:/w/a.md'));
  });

  it('Ctrl 切换可加可减', () => {
    const visible = useExplorerStore.getState().getVisibleNodes();
    const a = visible.find((n) => n.name === 'a.md')!;
    const b = visible.find((n) => n.name === 'b.md')!;
    useExplorerStore.getState().setSelectionSingle(a);
    useExplorerStore.getState().toggleSelection(b);
    expect(names()).toEqual(['a.md', 'b.md']);
    useExplorerStore.getState().toggleSelection(a);
    expect(names()).toEqual(['b.md']);
  });

  it('Shift 连选覆盖锚点到目标（含跨层级）', () => {
    const visible = useExplorerStore.getState().getVisibleNodes();
    const a = visible.find((n) => n.name === 'a.md')!;
    const x = visible.find((n) => n.name === 'x.md')!;
    useExplorerStore.getState().setSelectionSingle(a);
    useExplorerStore.getState().selectRangeTo(x);
    // 可见顺序为 docs, x, y, a, b, c —— 从 a 到 x 是反向，应选中 x..a
    expect(names()).toEqual(['a.md', 'x.md', 'y.md']);
    // 锚点保持 a，继续向 c 扩选
    const c = visible.find((n) => n.name === 'c.md')!;
    useExplorerStore.getState().selectRangeTo(c);
    expect(names()).toEqual(['a.md', 'b.md', 'c.md']);
  });

  it('全选与清空', () => {
    useExplorerStore.getState().selectAllVisible();
    expect(useExplorerStore.getState().selected.size).toBe(6);
    useExplorerStore.getState().clearSelection();
    expect(useExplorerStore.getState().selected.size).toBe(0);
  });

  it('切换根目录会清空选择', () => {
    const a = useExplorerStore.getState().getVisibleNodes().find((n) => n.name === 'a.md')!;
    useExplorerStore.getState().setSelectionSingle(a);
    useExplorerStore.getState().setRoot('C:/other', [node('z.md')]);
    expect(useExplorerStore.getState().selected.size).toBe(0);
  });
});