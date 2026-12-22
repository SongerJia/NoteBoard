// Git 同步的「笔记文件夹」跟随当前打开文件夹（资源管理器根）
// 打开/切换文件夹后，自动把 Git 同步目录更新为该文件夹并持久化，避免仍指向上一个文件夹。

import type { GitSyncSettings, SyncConfigFile } from '../../core/ipc/types';
import { useSyncStore } from '../../stores/syncStore';
import { useExplorerStore } from '../explorer/explorerStore';
import { sameKey } from '../explorer/pathUtils';

const DEFAULT_GIT_SYNC: GitSyncSettings = {
  dir: '',
  remoteUrl: '',
  branch: 'main',
  token: '',
  authorName: '',
  authorEmail: '',
};

/** 把 Git 同步的笔记文件夹对齐到指定目录；配置未加载或目录未变化时跳过。 */
export function followGitDirTo(root: string | null | undefined): void {
  const dir = (root ?? '').trim();
  if (!dir) return;
  const { config, saveConfig } = useSyncStore.getState();
  if (!config) return;
  const git = config.gitSync ?? DEFAULT_GIT_SYNC;
  if (sameKey(git.dir.trim(), dir)) return;
  const next: SyncConfigFile = { ...config, gitSync: { ...DEFAULT_GIT_SYNC, ...git, dir } };
  try {
    void Promise.resolve(saveConfig(next)).catch((error) => {
      console.warn('[gitsync] 跟随当前文件夹更新 Git 同步目录失败:', error);
    });
  } catch (error) {
    console.warn('[gitsync] 跟随当前文件夹更新 Git 同步目录失败:', error);
  }
}

/**
 * 启动「Git 同步目录跟随当前打开文件夹」：订阅资源管理器根变化；
 * 首次拿到同步配置时也补一次对齐。返回取消订阅函数。
 */
export function startGitDirFollow(): () => void {
  // 配置与根都已存在时先对齐一次
  followGitDirTo(useExplorerStore.getState().root);

  let lastRoot = useExplorerStore.getState().root;
  const unsubRoot = useExplorerStore.subscribe((state) => {
    if (state.root === lastRoot) return;
    lastRoot = state.root;
    // 切换到新文件夹才跟随；清空根时保留原有 Git 同步目录
    if (state.root) followGitDirTo(state.root);
  });

  // 配置异步加载完成时（首次拿到 config）补一次对齐；后续配置变化（如手动改目录）不覆盖
  let configSeen = !!useSyncStore.getState().config;
  const unsubConfig = useSyncStore.subscribe((state) => {
    if (configSeen || !state.config) return;
    configSeen = true;
    followGitDirTo(useExplorerStore.getState().root);
  });

  return () => {
    unsubRoot();
    unsubConfig();
  };
}