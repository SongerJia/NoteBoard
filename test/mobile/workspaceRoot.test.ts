// 移动端「工作区文件夹」：可把手机里的某个文件夹设为「我的笔记」仓库根（持久化 + 切换）。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMobileStore, readRememberedWorkspaceRoot } from '../../src/mobile/mobileStore';
import * as ipc from '../../src/core/ipc/commands';
import { chooseWorkspaceRoot, resetWorkspaceRoot, switchLocation } from '../../src/mobile/mobileFiles';

vi.mock('../../src/core/ipc/commands', () => ({
  readDir: vi.fn(async () => []),
  prepareMobileDirectory: vi.fn(async () => undefined),
}));

const workspace = '/data/app/workspace';
const platform = {
  platform: 'android',
  isMobile: true,
  defaultWorkspace: workspace,
  externalRoot: '/storage',
  allFilesAccess: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useMobileStore.setState({
    platform: platform as never,
    workspaceRoot: workspace,
    location: 'workspace',
    locationRoot: '',
    currentFolder: '',
    entries: [],
    listError: null,
  });
});

describe('移动端工作区文件夹', () => {
  it('未自定义时「我的笔记」使用平台默认工作区', async () => {
    await switchLocation('workspace');
    expect(useMobileStore.getState().locationRoot).toBe(workspace);
    expect(ipc.readDir).toHaveBeenCalledWith(workspace, false);
  });

  it('选定文件夹并校验成功后设为工作区根，记住偏好并切到该目录', async () => {
    const ok = await chooseWorkspaceRoot(' /storage/emulated/0/Notes ');
    expect(ok).toBe(true);
    expect(ipc.prepareMobileDirectory).toHaveBeenCalledWith('/storage/emulated/0/Notes');
    expect(useMobileStore.getState().workspaceRoot).toBe('/storage/emulated/0/Notes');
    expect(useMobileStore.getState().locationRoot).toBe('/storage/emulated/0/Notes');
    expect(readRememberedWorkspaceRoot()).toBe('/storage/emulated/0/Notes');
  });

  it('校验失败时保留原工作区根且不写入偏好', async () => {
    vi.mocked(ipc.prepareMobileDirectory).mockRejectedValueOnce('文件夹不可写');
    const ok = await chooseWorkspaceRoot('/storage/emulated/0/Notes');
    expect(ok).toBe(false);
    expect(useMobileStore.getState().workspaceRoot).toBe(workspace);
    expect(readRememberedWorkspaceRoot()).toBe('');
  });

  it('恢复默认后回到平台默认工作区并清掉偏好', async () => {
    await chooseWorkspaceRoot('/storage/emulated/0/Notes');
    await resetWorkspaceRoot();
    expect(useMobileStore.getState().workspaceRoot).toBe(workspace);
    expect(useMobileStore.getState().locationRoot).toBe(workspace);
    expect(readRememberedWorkspaceRoot()).toBe('');
  });
});