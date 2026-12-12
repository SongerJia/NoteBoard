// 文件树排序（目录优先 + 组内按字段）

import { describe, expect, it } from 'vitest';
import type { FileTreeNode } from '../../src/core/ipc/types';
import { sortNodes } from '../../src/features/explorer/sortNodes';

const node = (name: string, over: Partial<FileTreeNode> = {}): FileTreeNode => ({
  path: `C:/w/${name}`,
  name,
  isDir: false,
  kind: 'markdown',
  size: 100,
  mtime: 1000,
  isHidden: false,
  isSymlink: false,
  ...over,
});

describe('sortNodes', () => {
  it('目录始终在前，文件与目录各自排序', () => {
    const nodes = [node('b.md'), node('dirB', { isDir: true, kind: null }), node('a.md'), node('dirA', { isDir: true, kind: null })];
    expect(sortNodes(nodes, 'name').map((n) => n.name)).toEqual(['dirA', 'dirB', 'a.md', 'b.md']);
  });

  it('名称按自然序（10 在 2 之后）', () => {
    const nodes = [node('第10章.md'), node('第2章.md')];
    expect(sortNodes(nodes, 'name').map((n) => n.name)).toEqual(['第2章.md', '第10章.md']);
  });

  it('按修改时间与大小排序，缺失值排最后', () => {
    const nodes = [
      node('old.md', { mtime: 10 }),
      node('new.md', { mtime: 30 }),
      node('none.md', { mtime: null }),
    ];
    expect(sortNodes(nodes, 'mtime').map((n) => n.name)).toEqual(['old.md', 'new.md', 'none.md']);

    const sized = [node('big.md', { size: 900 }), node('small.md', { size: 10 }), node('unknown.md', { size: null })];
    expect(sortNodes(sized, 'size').map((n) => n.name)).toEqual(['small.md', 'big.md', 'unknown.md']);
  });

  it('倒序只影响组内顺序，目录仍在最前', () => {
    const nodes = [node('a.md', { mtime: 1 }), node('b.md', { mtime: 2 }), node('dir', { isDir: true, kind: null })];
    expect(sortNodes(nodes, 'mtime', true).map((n) => n.name)).toEqual(['dir', 'b.md', 'a.md']);
  });

  it('不修改原数组', () => {
    const nodes = [node('b.md'), node('a.md')];
    const copy = [...nodes];
    sortNodes(nodes, 'name');
    expect(nodes).toEqual(copy);
  });
});