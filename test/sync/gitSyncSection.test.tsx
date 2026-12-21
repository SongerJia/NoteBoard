// Git 同步设置卡片：状态展示、测试连接与立即同步。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../../src/components/Tooltip';
import { GitSyncSection } from '../../src/features/sync/GitSyncSection';
import * as ipc from '../../src/core/ipc/commands';
import type { GitSyncReport, GitSyncStatus, SyncConfigFile } from '../../src/core/ipc/types';

vi.mock('../../src/core/ipc/commands', () => ({
  gitSyncStatus: vi.fn(),
  gitSyncTest: vi.fn(),
  gitSyncRun: vi.fn(),
  revealInExplorer: vi.fn(),
}));
vi.mock('../../src/features/explorer/usePeriodicRefresh', () => ({
  refreshVisibleTree: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../src/stores/toastStore', () => ({ showToast: vi.fn() }));

function makeConfig(): SyncConfigFile {
  return {
    version: 1,
    deviceId: 'git-sync-test',
    sync: {} as never,
    backup: {} as never,
    gitSync: {
      dir: 'C:\\Notes',
      remoteUrl: 'owner/repo',
      branch: 'main',
      token: 'test-token',
      authorName: '',
      authorEmail: '',
    },
  };
}

const STATUS: GitSyncStatus = {
  gitAvailable: true,
  gitVersion: 'git version 2.43.0',
  isRepo: true,
  branch: 'main',
  remoteUrl: 'https://github.com/owner/repo.git',
  changes: 2,
  ahead: 1,
  behind: 0,
  hasUpstream: true,
  lastCommit: { sha: 'a1b2c3d', message: 'NoteBoard 同步', author: 'Test', time: Math.floor(Date.now() / 1000) - 60 },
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

describe('Git 同步设置卡片', () => {
  let host: HTMLDivElement;
  let root: Root;
  const update = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.mocked(ipc.gitSyncStatus).mockResolvedValue(STATUS);
    vi.mocked(ipc.gitSyncTest).mockResolvedValue('连接成功：https://github.com/owner/repo.git（分支「main」已存在）');
    vi.mocked(ipc.gitSyncRun).mockResolvedValue(REPORT);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  async function render() {
    await act(async () => {
      root.render(
        <TooltipProvider>
          <GitSyncSection draft={makeConfig()} update={update} />
        </TooltipProvider>,
      );
    });
    // 等待 gitSyncStatus 的异步结果回写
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

  it('展示仓库状态、测试连接并触发同步', async () => {
    await render();

    expect(ipc.gitSyncStatus).toHaveBeenCalledWith('C:\\Notes');
    expect(host.textContent).toContain('Git 仓库已就绪 · 分支 main');
    expect(host.textContent).toContain('2 个未提交更改');
    expect(host.textContent).toContain('领先 1 · 落后 0');
    expect(host.textContent).toContain('最近提交 a1b2c3d');

    // 测试连接
    await act(async () => {
      buttonByText('测试连接').click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(ipc.gitSyncTest).toHaveBeenCalledWith(expect.objectContaining({ remoteUrl: 'owner/repo', dir: 'C:\\Notes' }));
    expect(host.textContent).toContain('连接成功');

    // 立即同步：带上自动生成的提交信息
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
  });

  it('冲突结果以警告展示冲突文件', async () => {
    vi.mocked(ipc.gitSyncRun).mockResolvedValue({
      ...REPORT,
      ok: false,
      message: '合并冲突（已中止本次合并）：a.md、b.md。请先手动解决冲突，再重新同步。',
      committed: true,
      pushed: false,
      conflicts: ['a.md', 'b.md'],
    });
    await render();
    await act(async () => {
      buttonByText('立即同步').click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.textContent).toContain('合并冲突（已中止本次合并）：a.md、b.md');
  });
});