// Git 同步配置跟随当前打开文件夹：文件夹 + GitHub 仓库 + 分支
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  syncSaveConfig: vi.fn(),
  gitSyncStatus: vi.fn(),
}));

vi.mock('@/core/ipc/commands', () => ({
  syncSaveConfig: mocks.syncSaveConfig,
  gitSyncStatus: mocks.gitSyncStatus,
}));

import { rememberGitProfile, startGitDirFollow } from '@/features/sync/gitDirFollow';
import { useExplorerStore } from '@/features/explorer/explorerStore';
import { useSyncStore } from '@/stores/syncStore';

function configWith(overrides: Partial<{ dir: string; remoteUrl: string; branch: string }> = {}) {
  return {
    version: 1,
    deviceId: 'device-1',
    sync: { enabled: false, rootDir: '' },
    backup: { autoEnabled: false },
    gitSync: {
      dir: overrides.dir ?? '',
      remoteUrl: overrides.remoteUrl ?? '',
      branch: overrides.branch ?? 'main',
      token: 'secret',
      authorName: 'Test',
      authorEmail: 'test@example.com',
    },
  } as unknown as ReturnType<typeof useSyncStore.getState>['config'];
}

function repoStatus(remoteUrl: string, branch: string) {
  return {
    gitAvailable: true,
    gitVersion: '2.45.0',
    isRepo: true,
    branch,
    remoteUrl,
    changes: 0,
    ahead: 0,
    behind: 0,
    hasUpstream: false,
    lastCommit: null,
  };
}

const noRepo = () => ({ ...repoStatus('', ''), isRepo: false });

describe('Git 同步配置跟随当前打开文件夹', () => {
  let stop: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    stop?.();
    stop = null;
    localStorage.removeItem('nb.gitsync.folderProfiles.v1');
    useExplorerStore.setState({ root: null });
    useSyncStore.setState({ config: null });
    mocks.syncSaveConfig.mockImplementation(async (cfg) => cfg);
    mocks.gitSyncStatus.mockResolvedValue(noRepo());
  });

  afterEach(() => {
    stop?.();
    stop = null;
  });

  it('文件夹自身的 git origin 与分支会自动填充到 GitHub 仓库与分支，并记住该文件夹', async () => {
    mocks.gitSyncStatus.mockResolvedValue(repoStatus('https://github.com/me/notes.git', 'trunk'));
    useSyncStore.setState({ config: configWith({ dir: 'C:/old', remoteUrl: 'https://github.com/me/old.git' }) });
    stop = startGitDirFollow();

    useExplorerStore.setState({ root: 'C:/notes' });

    await vi.waitFor(() => expect(mocks.syncSaveConfig).toHaveBeenCalled());
    const saved = mocks.syncSaveConfig.mock.calls[0][0];
    expect(saved.gitSync).toMatchObject({
      dir: 'C:/notes',
      remoteUrl: 'https://github.com/me/notes.git',
      branch: 'trunk',
    });

    // 切走再切回：按文件夹记忆恢复同一仓库/分支，不再需要查询 git
    useExplorerStore.setState({ root: 'C:/other' });
    await vi.waitFor(() => expect(mocks.syncSaveConfig.mock.calls.length).toBeGreaterThanOrEqual(2));
    mocks.gitSyncStatus.mockClear();
    useExplorerStore.setState({ root: 'C:/notes' });
    await vi.waitFor(() => {
      const last = mocks.syncSaveConfig.mock.calls.at(-1)![0];
      expect(last.gitSync).toMatchObject({
        dir: 'C:/notes',
        remoteUrl: 'https://github.com/me/notes.git',
        branch: 'trunk',
      });
    });
    expect(mocks.gitSyncStatus).not.toHaveBeenCalled();
  });

  it('文件夹不是 Git 仓库且没有记住配置时：清空仓库并重置分支，避免误推到上一个文件夹的仓库', async () => {
    useSyncStore.setState({
      config: configWith({ dir: 'C:/old', remoteUrl: 'https://github.com/me/old.git', branch: 'dev' }),
    });
    stop = startGitDirFollow();

    useExplorerStore.setState({ root: 'C:/plain' });

    await vi.waitFor(() => expect(mocks.syncSaveConfig).toHaveBeenCalled());
    const saved = mocks.syncSaveConfig.mock.calls[0][0];
    expect(saved.gitSync).toMatchObject({ dir: 'C:/plain', remoteUrl: '', branch: 'main' });
    expect(saved.gitSync.token).toBe('secret');
  });

  it('为用户填写的仓库按文件夹记住：切走再切回自动恢复，之后手动修改不被配置刷新覆盖', async () => {
    useSyncStore.setState({
      config: configWith({ dir: 'C:/notes', remoteUrl: 'https://github.com/me/notes.git', branch: 'main' }),
    });
    rememberGitProfile('C:/notes', { remoteUrl: 'https://github.com/me/notes.git', branch: 'main' });
    stop = startGitDirFollow();

    useExplorerStore.setState({ root: 'C:/other' });
    await vi.waitFor(() => expect(mocks.syncSaveConfig).toHaveBeenCalled());
    expect(mocks.syncSaveConfig.mock.calls[0][0].gitSync.dir).toBe('C:/other');

    useExplorerStore.setState({ root: 'C:/notes' });
    await vi.waitFor(() => {
      const last = mocks.syncSaveConfig.mock.calls.at(-1)![0];
      expect(last.gitSync).toMatchObject({ dir: 'C:/notes', remoteUrl: 'https://github.com/me/notes.git' });
    });

    // 手动修改仓库后的配置变化不触发再次覆盖
    const calls = mocks.syncSaveConfig.mock.calls.length;
    useSyncStore.setState({
      config: configWith({ dir: 'C:/notes', remoteUrl: 'https://github.com/me/manual.git' }),
    });
    await Promise.resolve();
    expect(mocks.syncSaveConfig.mock.calls.length).toBe(calls);
  });

  it('配置异步加载完成后补一次对齐当前打开文件夹', async () => {
    mocks.gitSyncStatus.mockResolvedValue(repoStatus('https://github.com/me/async.git', 'main'));
    useExplorerStore.setState({ root: 'C:/async' });
    stop = startGitDirFollow();
    expect(mocks.syncSaveConfig).not.toHaveBeenCalled();

    useSyncStore.setState({ config: configWith({ dir: 'C:/old', remoteUrl: 'https://github.com/me/old.git' }) });
    await vi.waitFor(() => expect(mocks.syncSaveConfig).toHaveBeenCalled());
    expect(mocks.syncSaveConfig.mock.calls[0][0].gitSync).toMatchObject({
      dir: 'C:/async',
      remoteUrl: 'https://github.com/me/async.git',
    });
  });
});