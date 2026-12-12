// 读取目录并按用户设置排序（统一入口，避免每个调用点各自读设置）
import * as ipc from '../../core/ipc/commands';
import type { FileTreeNode } from '../../core/ipc/types';
import { useSettingsStore } from '../../stores/settingsStore';
import { sortNodes, type ExplorerSort } from './sortNodes';

export async function readDirSorted(dir: string, showHidden: boolean): Promise<FileTreeNode[]> {
  const nodes = await ipc.readDir(dir, showHidden);
  const editor = useSettingsStore.getState().settings.editor;
  const mode = (editor.explorerSort ?? 'name') as ExplorerSort;
  return sortNodes(nodes, mode, editor.explorerSortDesc ?? false);
}