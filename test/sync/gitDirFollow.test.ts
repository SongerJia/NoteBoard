// Git 同步目录跟随当前打开文件夹：打开/切换文件夹后自动对齐并持久化
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ syncSaveConfig: vi.fn() }));

vi.mock('@/core/ipc/commands', () => ({
  syncSaveConfig: mocks.syncSaveConfig,
}));

import { startGitDirFollow } from '@/features/sync/gitDirFollow';
import { useExplorerStore } from '@/features/explorer/explorerStore';
import { useSyncStore } from '@/stores/syncStore';

function configWithDir(dir: string) {
  return {
    version: 1,
    deviceId: 'device-1',
    sync: { enabled: false, rootDir: '' },
    backup: { autoEnabled: false },
    gitSync: {
      dir,
      remoteUrl: 'https://github.com/owner/repo.git',
      branch: 'main',
      token: 'secret',
      authorName: 'Test',
      authorEmail: 'test@example.com',
    },
  } as unknown as ReturnType<typeof useSyncStore.getState>['config'];
}

describe('git 同步目录跟随当前打开文件夹', () => {
  let stop: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    stop?.();
    stop = null;
    useExplorerStore.setState({ root: null });
    useSyncStore.setState({ config: null });
    mocks.syncSaveConfig.mockImplementation(async (cfg) => cfg);
  });

  afterEach(() => {
    stop?.();
    stop = null;
  });

  it('打开新文件夹时把 Git 笔记文件夹跟随过去，并保留其余 Git 设置', () => {
    useSyncStore.setState({ config: configWithDir('C:/old') });
    stop = startGitDirFollow();

    useExplorerStore.setState({ root: 'C:/notes' });

    expect(mocks.syncSaveConfig).toHaveBeenCalledTimes(1);
    const saved = mocks.syncSaveConfig.mock.calls[0][0];
    expect(saved.gitSync).toMatchObject({
      dir: 'C:/notes',
      remoteUrl: 'https://github.com/owner/repo.git',
      branch: 'main',
    });
    expect(saved.sync).toEqual({ enabled: false, rootDir: '' });
  });

  it('目录未变化不重复保存；之后手动修改 Git 目录不会被配置更新覆盖', () => {
    useSyncStore.setState({ config: configWithDir('C:/notes') });
    stop = startGitDirFollow();

    useExplorerStore.setState({ root: 'C:/notes' });
    expect(mocks.syncSaveConfig).not.toHaveBeenCalled();

    useSyncStore.setState({ config: configWithDir('C:/manual') });
    expect(mocks.syncSaveConfig).not.toHaveBeenCalled();
  });

  it('配置异步加载完成后补一次对齐当前打开文件夹', () => {
    useExplorerStore.setState({ root: 'C:/async' });
    stop = startGitDirFollow();
    expect(mocks.syncSaveConfig).not.toHaveBeenCalled();

    useSyncStore.setState({ config: configWithDir('C:/old') });
    expect(mocks.syncSaveConfig).toHaveBeenCalledTimes(1);
    expect(mocks.syncSaveConfig.mock.calls[0][0].gitSync.dir).toBe('C:/async');
  });
});