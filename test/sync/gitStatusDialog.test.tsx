// Git 状态弹窗（标题栏 Git 图标）：未提交改动、未推送提交、立即同步与未配置引导。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../../src/components/Tooltip';
import { GitStatusDialog } from '../../src/features/sync/GitStatusDialog';
import * as ipc from '../../src/core/ipc/commands';
import type { GitSyncDetail, GitSyncReport, SyncConfigFile } from '../../src/core/ipc/types';
import { useLayoutStore } from '../../src/stores/layoutStore';
import { useSyncStore } from '../../src/stores/syncStore';

vi.mock('../../src/core/ipc/commands', () => ({
  gitSyncDetail: vi.fn(),
  gitSyncRun: vi.fn(),
  gitSyncStatus: vi.fn(),
  gitSyncTest: vi.fn(),
  revealInExplorer: vi.fn(),
}));
vi.mock('../../src/features/explorer/usePeriodicRefresh', () => ({
  refreshVisibleTree: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../src/stores/toastStore', () => ({ showToast: vi.fn() }));

function configWith(dir: string, remoteUrl = 'owner/repo'): SyncConfigFile {
  return {
    version: 1,
    deviceId: 'git-dialog-test',
    sync: {} as never,
    backup: {} as never,
    gitSync: { dir, remoteUrl, branch: 'main', token: 'test-token', authorName: '', authorEmail: '' },
  };
}

const DETAIL: GitSyncDetail = {
  status: {
    gitAvailable: true,
    gitVersion: 'git version 2.43.0',
    isRepo: true,
    branch: 'main',
    remoteUrl: 'https://github.com/owner/repo.git',
    changes: 2,
    ahead: 1,
    behind: 0,
    hasUpstream: true,
    lastCommit: null,
  },
  changes: [
    { path: '周报.md', status: 'modified', staged: false },
    { path: '新笔记.md', status: 'untracked', staged: false },
  ],
  unpushed: [{ sha: 'a1b2c3d', message: 'NoteBoard 同步', author: 'Test', time: Math.floor(Date.now() / 1000) - 60 }],
};

const REPORT: GitSyncReport = {
  ok: true,
  at: Date.now(),
  message: '提交 2 个文件（a1b2c3d），已推送到 origin/main',
  committed: true,
  commitSha: 'a1b2c3d',
  changedFiles: 2,
  merged: false,
  pulledCommits: 0,
  pushed: true,
  conflicts: [],
};

describe('Git 状态弹窗', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.mocked(ipc.gitSyncDetail).mockResolvedValue(DETAIL);
    vi.mocked(ipc.gitSyncRun).mockResolvedValue(REPORT);
    useSyncStore.setState({ config: configWith('C:\\Notes'), gitDialogOpen: true });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    useSyncStore.setState({ config: null, gitDialogOpen: false });
  });

  async function render() {
    await act(async () => {
      root.render(
        <TooltipProvider>
          <GitStatusDialog />
        </TooltipProvider>,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  function buttonByText(text: string): HTMLButtonElement {
    const button = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(text));
    expect(button).toBeDefined();
    return button!;
  }

  it('展示未提交改动与未推送提交，并可立即同步', async () => {
    await render();

    expect(ipc.gitSyncDetail).toHaveBeenCalledWith('C:\\Notes');
    const text = host.textContent ?? '';
    expect(text).toContain('未提交的改动');
    expect(text).toContain('周报.md');
    expect(text).toContain('修改');
    expect(text).toContain('新笔记.md');
    expect(text).toContain('未跟踪');
    expect(text).toContain('未推送的提交');
    expect(text).toContain('a1b2c3d');
    expect(text).toContain('NoteBoard 同步');
    expect(text).toContain('领先 1');
    expect(text).toContain('落后 0');

    await act(async () => {
      buttonByText('立即同步').click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(ipc.gitSyncRun).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ipc.gitSyncRun).mock.calls[0][1]).toMatch(/^NoteBoard 同步 \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(host.textContent).toContain('提交 2 个文件（a1b2c3d）');
    // 同步后重新读取详情
    expect(ipc.gitSyncDetail).toHaveBeenCalledTimes(2);
  });

  it('尚未配置时引导打开同步设置', async () => {
    useSyncStore.setState({ config: configWith('') });
    await render();

    expect(ipc.gitSyncDetail).not.toHaveBeenCalled();
    expect(host.textContent).toContain('尚未配置 Git 同步');

    await act(async () => {
      buttonByText('打开同步设置').click();
    });
    const layout = useLayoutStore.getState();
    expect(layout.settingsModalVisible).toBe(true);
    expect(layout.settingsTarget).toBe('sync');
  });
});