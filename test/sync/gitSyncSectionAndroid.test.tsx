// Git 同步设置卡片（Android）：安卓端不支持（依赖电脑上的 git 程序），只显示说明，不提供选择文件夹 / 同步操作。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../../src/components/Tooltip';
import { GitSyncSection } from '../../src/features/sync/GitSyncSection';
import * as ipc from '../../src/core/ipc/commands';
import type { SyncConfigFile } from '../../src/core/ipc/types';

vi.mock('../../src/core/platform', () => ({
  TARGET_PLATFORM: 'android',
  IS_MOBILE_UI: true,
  IS_NATIVE_MOBILE: true,
  IS_WEB: false,
  USES_WINDOWS_PATHS: false,
  USES_MAC_TRAFFIC_LIGHTS: false,
  USES_COMMAND_KEY: false,
}));
vi.mock('../../src/core/ipc/commands', () => ({
  gitSyncStatus: vi.fn(),
  gitSyncTest: vi.fn(),
  gitSyncRun: vi.fn(),
  revealInExplorer: vi.fn(),
}));
vi.mock('../../src/stores/toastStore', () => ({ showToast: vi.fn() }));
vi.mock('../../src/features/explorer/usePeriodicRefresh', () => ({
  refreshVisibleTree: vi.fn().mockResolvedValue(undefined),
}));

function makeConfig(): SyncConfigFile {
  return {
    version: 1,
    deviceId: 'git-sync-android-test',
    sync: {} as never,
    backup: {} as never,
    gitSync: { dir: 'E:/Notes', remoteUrl: 'owner/repo', branch: 'main', token: '', authorName: '', authorEmail: '' },
  };
}

describe('Git 同步设置卡片（Android）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  it('显示「安卓端暂不支持」说明，不提供选择文件夹 / 测试连接 / 立即同步', async () => {
    await act(async () => {
      root.render(
        <TooltipProvider>
          <GitSyncSection draft={makeConfig()} update={vi.fn()} />
        </TooltipProvider>,
      );
    });

    const text = host.textContent ?? '';
    expect(text).toContain('Git 同步');
    expect(text).toContain('安卓端暂不支持 Git 同步');
    expect(text).not.toContain('选择文件夹');
    expect(text).not.toContain('测试连接');
    expect(text).not.toContain('立即同步');
    // 安卓端不查询 git 状态
    expect(ipc.gitSyncStatus).not.toHaveBeenCalled();
  });
});