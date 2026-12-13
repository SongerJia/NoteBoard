import { readDirSorted } from './readDirSorted';
// 文件树移动：单个与批量共用同一条重命名链路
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

type MoveResult = 'ok' | 'skip' | 'invalid' | 'fail';

/** 执行单个移动，不刷新、不弹提示；调用方负责汇总 */
async function moveOne(source: DragSource, targetDir: string): Promise<MoveResult> {
  if (!isValidMoveTarget(source, targetDir)) {
    return targetDir === source.parent ? 'skip' : 'invalid';
  }

  const newPath = joinPath(targetDir, source.name);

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
    if (linkPlan) void wikiLinks.applyWikiLinkRename(linkPlan, newPath);
    return 'ok';
  } catch (error) {
    console.error('移动失败:', source.path, error);
    return 'fail';
  }
}

/**
 * 移动单个节点到目标目录；成功返回 true。
 * 不合法（原地/自身/子目录）或失败都会给出提示（原地除外）。
 */
export async function moveNode(source: DragSource, targetDir: string): Promise<boolean> {
  const result = await moveOne(source, targetDir);
  if (result === 'skip') return false;
  if (result === 'invalid') {
    showToast('不能把文件夹移动到它自己或子目录中', 'warning');
    return false;
  }
  if (result === 'fail') {
    showToast('移动失败：目标可能已存在或被占用', 'error');
    return false;
  }
  await refreshDir(dirnameOf(source.path));
  await refreshDir(targetDir);
  showToast(`已移动到 ${targetDir}`, 'success');
  return true;
}

/**
 * 批量移动：逐个执行，成功后统一刷新涉及的目录（每个目录只刷新一次）。
 * 返回成功数，失败/跳过的数量由调用方提示。
 */
export async function moveNodes(sources: DragSource[], targetDir: string): Promise<{ ok: number; failed: number }> {
  const parents = new Set<string>();
  let ok = 0;
  let failed = 0;

  for (const source of sources) {
    const result = await moveOne(source, targetDir);
    if (result === 'ok') {
      ok += 1;
      parents.add(dirnameOf(source.path));
    } else if (result !== 'skip') {
      failed += 1;
    }
  }

  for (const dir of parents) {
    try {
      await refreshDir(dir);
    } catch {
      // 目录可能已不存在
    }
  }
  try {
    await refreshDir(targetDir);
  } catch {
    // 目标目录只需刷新一次，失败不影响已完成的移动
  }

  return { ok, failed };
}