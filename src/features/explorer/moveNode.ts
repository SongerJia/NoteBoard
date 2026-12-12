import { readDirSorted } from './readDirSorted';
// 文件树拖拽移动：真正的移动动作
//
// 复用「重命名」同一套链路：ipc.renamePath / renameOpenFile → 目录批量迁移已打开文档与标签
// → 刷新源父目录与目标目录 → 更新双链。任何一步失败都给出可读提示，不静默失败。

import * as ipc from '../../core/ipc/commands';
import { useDocumentStore } from '../../stores/documentStore';
import { useWindowStore } from '../../stores/windowStore';
import { useExplorerStore } from '../explorer/explorerStore';
import { dirnameOf, joinPath } from './pathUtils';
import { renameOpenFile } from './renameOpenFile';
import { showToast } from '../../stores/toastStore';
import { isValidMoveTarget, type DragSource } from './dragMoveStore';
import { IS_WEB } from '../../core/platform';
import { isMultiUser } from '../account/accountState';
import { useShareStore } from '../account/shareStore';

async function refreshDir(dir: string): Promise<void> {
  const store = useExplorerStore.getState();
  const nodes = await readDirSorted(dir, false);
  if (store.root && dir === store.root) {
    store.setRoot(dir, nodes);
  } else {
    store.updateChildren(dir, nodes);
  }
}

/**
 * 移动节点到目标目录；成功返回 true。
 * 不合法（原地/自身/子目录）或失败都会给出提示（原地除外）。
 */
export async function moveNode(source: DragSource, targetDir: string): Promise<boolean> {
  if (!isValidMoveTarget(source, targetDir)) {
    if (targetDir === source.parent) return false; // 原地放下：静默
    showToast('不能把文件夹移动到它自己或子目录中', 'warning');
    return false;
  }

  const newPath = joinPath(targetDir, source.name);
  const oldParent = dirnameOf(source.path);

  try {
    // 双链计划与重命名保持一致（按需加载，不影响树首屏）
    const wikiLinks = await import('../wikilink/renameLinks');
    const linkPlan = await wikiLinks.planWikiLinkRenameSafely(source.path, source.isDir);

    if (source.isDir) {
      await ipc.renamePath(source.path, newPath);
      useDocumentStore.getState().renameDirectory(source.path, newPath);
      useWindowStore.getState().renameTabsDirectory(source.path, newPath);
    } else {
      await renameOpenFile(source.path, newPath, source.name);
    }

    if (IS_WEB && isMultiUser()) void useShareStore.getState().refresh().catch(() => undefined);

if (oldParent) await refreshDir(oldParent);
    // 目标目录即使未展开也刷新一次，展开时能直接看到新位置
    await refreshDir(targetDir);

    if (linkPlan) void wikiLinks.applyWikiLinkRename(linkPlan, newPath);
    showToast(`已移动到 ${targetDir}`, 'success');
    return true;
  } catch (error: unknown) {
    console.error('移动失败:', error);
    const message = typeof error === 'string' ? error : error instanceof Error ? error.message : '移动失败';
    showToast(message, 'error');
    return false;
  }
}