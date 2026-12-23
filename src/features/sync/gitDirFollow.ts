// Git 同步配置跟随当前打开文件夹：
// - 打开/切换文件夹时，把「笔记文件夹」更新为该文件夹；
// - 同时按文件夹恢复 / 识别「GitHub 仓库」与分支：
//   1) 优先使用该文件夹上次填写的仓库配置（按文件夹记住，存 localStorage）
//   2) 否则读取该文件夹自身的 Git 仓库（origin 地址 + 当前分支）自动填充
//   3) 都没有则清空仓库地址并重置分支为 main，避免误把新文件夹推到上一个文件夹的仓库
// 设置项本身仍是防抖自动保存，不需要额外的「保存」按钮。

import type { GitSyncSettings, SyncConfigFile } from '../../core/ipc/types';
import { TARGET_PLATFORM } from '../../core/platform';
import * as ipc from '../../core/ipc/commands';
import { useSyncStore } from '../../stores/syncStore';
import { useExplorerStore } from '../explorer/explorerStore';
import { pathKey } from '../explorer/pathUtils';

const DEFAULT_GIT_SYNC: GitSyncSettings = {
  dir: '',
  remoteUrl: '',
  branch: 'main',
  token: '',
  authorName: '',
  authorEmail: '',
};

const PROFILES_KEY = 'nb.gitsync.folderProfiles.v1';

interface GitFolderProfile {
  remoteUrl: string;
  branch: string;
}

type ProfileMap = Record<string, GitFolderProfile>;

function readProfiles(): ProfileMap {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ProfileMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeProfiles(profiles: ProfileMap): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    /* 禁用 localStorage 不影响当前切换 */
  }
}

/** 记住某个文件夹对应的 GitHub 仓库与分支（切换文件夹后自动恢复） */
export function rememberGitProfile(dir: string, profile: { remoteUrl: string; branch: string }): void {
  const key = pathKey(dir);
  if (!key) return;
  const profiles = readProfiles();
  profiles[key] = {
    remoteUrl: (profile.remoteUrl ?? '').trim(),
    branch: (profile.branch ?? '').trim() || 'main',
  };
  writeProfiles(profiles);
}

/** 读取某个文件夹上次填写的仓库配置（没有或仓库为空时返回 null） */
export function recallGitProfile(dir: string): GitFolderProfile | null {
  const key = pathKey(dir);
  if (!key) return null;
  const saved = readProfiles()[key];
  if (!saved || !saved.remoteUrl?.trim()) return null;
  return { remoteUrl: saved.remoteUrl.trim(), branch: (saved.branch ?? '').trim() || 'main' };
}

/** 读取文件夹自身的 Git 仓库信息（origin 地址与当前分支）；不是仓库/没有 origin 时返回 null */
async function detectRepoFromFolder(dir: string): Promise<GitFolderProfile | null> {
  if (TARGET_PLATFORM === 'android') return null;
  try {
    const st = await ipc.gitSyncStatus(dir);
    const remoteUrl = st?.remoteUrl?.trim() ?? '';
    if (st?.isRepo && remoteUrl) {
      return { remoteUrl, branch: st.branch?.trim() || 'main' };
    }
  } catch {
    /* 未安装 Git 或读取失败：按没有仓库处理 */
  }
  return null;
}

/** 解析文件夹应使用的仓库配置：已记住的优先，其次文件夹自己的 origin，否则 null */
export async function resolveGitProfileForFolder(dir: string): Promise<GitFolderProfile | null> {
  const saved = recallGitProfile(dir);
  if (saved) return saved;
  const detected = await detectRepoFromFolder(dir);
  if (detected) rememberGitProfile(dir, detected);
  return detected;
}

let applyTicket = 0;

/** 让 Git 同步配置（笔记文件夹 + GitHub 仓库 + 分支）跟随给定文件夹 */
export async function applyGitConfigForFolder(root: string | null | undefined): Promise<void> {
  const dir = (root ?? '').trim();
  if (!dir) return;
  const ticket = ++applyTicket;
  let profile = recallGitProfile(dir);
  if (!profile) {
    profile = await detectRepoFromFolder(dir);
    if (ticket !== applyTicket) return;
    if (profile) rememberGitProfile(dir, profile);
  }
  if (ticket !== applyTicket) return;

  const { config, saveConfig } = useSyncStore.getState();
  if (!config) return;
  const git = config.gitSync ?? DEFAULT_GIT_SYNC;
  const remoteUrl = profile?.remoteUrl ?? '';
  const branch = profile?.branch ?? 'main';
  const currentBranch = git.branch.trim() || 'main';
  if (pathKey(git.dir) === pathKey(dir) && git.remoteUrl.trim() === remoteUrl && currentBranch === branch) return;

  const next: SyncConfigFile = {
    ...config,
    gitSync: { ...DEFAULT_GIT_SYNC, ...git, dir, remoteUrl, branch },
  };
  try {
    void Promise.resolve(saveConfig(next)).catch((error) => {
      console.warn('[gitsync] 跟随当前文件夹更新 Git 同步配置失败:', error);
    });
  } catch (error) {
    console.warn('[gitsync] 跟随当前文件夹更新 Git 同步配置失败:', error);
  }
}

/** 把已有配置中的「文件夹 → 仓库」对应关系补记到按文件夹记忆（升级后不丢失） */
function seedProfileFromConfig(): void {
  const git = useSyncStore.getState().config?.gitSync;
  if (!git || !git.dir.trim() || !git.remoteUrl.trim()) return;
  if (recallGitProfile(git.dir)) return;
  rememberGitProfile(git.dir, { remoteUrl: git.remoteUrl, branch: git.branch || 'main' });
}

/**
 * 启动跟随：订阅打开文件夹变化；首次拿到同步配置时也补做一次对齐。
 * 返回取消订阅函数。
 */
export function startGitDirFollow(): () => void {
  // 配置与根都已存在时先对齐一次；已有配置先记入按文件夹记忆
  seedProfileFromConfig();
  void applyGitConfigForFolder(useExplorerStore.getState().root);

  let lastRoot = useExplorerStore.getState().root;
  const unsubRoot = useExplorerStore.subscribe((state) => {
    if (state.root === lastRoot) return;
    lastRoot = state.root;
    // 切换到新文件夹才跟随；清空根时保留原有 Git 同步配置
    if (state.root) void applyGitConfigForFolder(state.root);
  });

  // 配置异步加载完成时（首次拿到 config）补一次对齐；后续配置变化（如手动改仓库）不覆盖
  let configSeen = !!useSyncStore.getState().config;
  const unsubConfig = useSyncStore.subscribe((state) => {
    if (configSeen || !state.config) return;
    configSeen = true;
    seedProfileFromConfig();
    void applyGitConfigForFolder(useExplorerStore.getState().root);
  });

  return () => {
    unsubRoot();
    unsubConfig();
  };
}