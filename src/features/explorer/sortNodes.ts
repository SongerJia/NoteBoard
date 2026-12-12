// 文件树排序：目录优先，组内按名称/修改时间/大小（设置项 explorerSort / explorerSortDesc）
import type { FileTreeNode } from '../../core/ipc/types';

export type ExplorerSort = 'name' | 'mtime' | 'size';

/** 目录始终在前；文件与目录各自按所选字段排序（缺失值始终排最后） */
export function sortNodes(nodes: FileTreeNode[], mode: ExplorerSort, desc = false): FileTreeNode[] {
  const direction = desc ? -1 : 1;
  const fieldValue = (node: FileTreeNode): number | null =>
    mode === 'mtime' ? node.mtime : mode === 'size' ? node.size : null;

  const cmp = (a: FileTreeNode, b: FileTreeNode): number => {
    if (mode === 'name') return direction * a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    const av = fieldValue(a);
    const bv = fieldValue(b);
    // 缺失值不参与倒序翻转，永远排在最后
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return direction * (av - bv);
  };

  const dirs = nodes.filter((node) => node.isDir).sort(cmp);
  const files = nodes.filter((node) => !node.isDir).sort(cmp);
  return [...dirs, ...files];
}