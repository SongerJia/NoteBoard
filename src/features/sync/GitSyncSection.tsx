// NoteBoard 同步与备份 → Git 同步
// 把笔记文件夹当作一个普通 Git 仓库：像同步代码项目一样，提交本地改动并推送到 GitHub 仓库。
// 每次同步依次执行：提交本地改动 → 拉取并合并远端 → 推送；冲突时中止合并并列出冲突文件。

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderOpen,
  FolderOutput,
  GitBranch,
  HelpCircle,
  Info,
  Loader2,
  PlugZap,
  RefreshCw,
} from 'lucide-react';
import { open } from '@tauri-apps/plugin-dialog';
import { Tooltip } from '../../components/Tooltip';
import * as ipc from '../../core/ipc/commands';
import { TARGET_PLATFORM } from '../../core/platform';
import type { GitSyncReport, GitSyncSettings, GitSyncStatus, SyncConfigFile } from '../../core/ipc/types';
import { showToast } from '../../stores/toastStore';
import { refreshVisibleTree } from '../explorer/usePeriodicRefresh';
import { Collapsible, errorText, formatRelative, SecretInput } from './SyncControls';
import { rememberGitProfile, resolveGitProfileForFolder } from './gitDirFollow';

const DEFAULT_GIT_SYNC: GitSyncSettings = {
  dir: '',
  remoteUrl: '',
  branch: 'main',
  token: '',
  authorName: '',
  authorEmail: '',
};

/** 自动生成的提交信息时间戳（如 2026-12-21 09:16），设置卡片与标题栏 Git 弹窗共用 */
export function gitCommitStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type UpdateFn = (mutate: (cfg: SyncConfigFile) => void, immediate?: boolean) => void;

export function GitSyncSection({ draft, update }: { draft: SyncConfigFile; update: UpdateFn }) {
  // 兼容尚未包含 gitSync 字段的旧配置对象
  const git: GitSyncSettings = draft.gitSync ?? DEFAULT_GIT_SYNC;
  const dir = git.dir.trim();
  const [status, setStatus] = useState<GitSyncStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [report, setReport] = useState<GitSyncReport | null>(null);

  const refreshStatus = useCallback(async () => {
    // 安卓端不提供 Git 同步（依赖电脑上的 git 程序），不查询状态
    if (TARGET_PLATFORM === 'android') return;
    if (!dir) {
      setStatus(null);
      setStatusError('');
      return;
    }
    try {
      setStatus(await ipc.gitSyncStatus(dir));
      setStatusError('');
    } catch (error) {
      setStatusError(errorText(error));
    }
  }, [dir]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const patch = (p: Partial<GitSyncSettings>) =>
    update((c) => {
      c.gitSync = { ...(c.gitSync ?? DEFAULT_GIT_SYNC), ...p };
      const next = c.gitSync;
      // 按文件夹记住 GitHub 仓库与分支（只记用户对仓库/分支本身的修改；切换文件夹时由跟随逻辑恢复）
      if (p.dir === undefined && (p.remoteUrl !== undefined || p.branch !== undefined) && next.dir.trim()) {
        rememberGitProfile(next.dir, { remoteUrl: next.remoteUrl, branch: next.branch });
      }
    });

  const chooseFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === 'string') {
      patch({ dir: selected });
      setReport(null);
      setTestResult(null);
      // 选了文件夹后按同样规则带出该文件夹的仓库与分支（没有则保留手动输入）
      void resolveGitProfileForFolder(selected).then((profile) => {
        if (profile) patch({ remoteUrl: profile.remoteUrl, branch: profile.branch });
      });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const text = await ipc.gitSyncTest(git);
      setTestResult({ ok: true, text });
    } catch (error) {
      setTestResult({ ok: false, text: errorText(error) });
    } finally {
      setTesting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setReport(null);
    try {
      const result = await ipc.gitSyncRun(git, `NoteBoard 同步 ${gitCommitStamp()}`);
      setReport(result);
      if (result.ok) {
        showToast(result.message || 'Git 同步完成', 'success', 5000);
        // 拉取可能新增或改动了磁盘上的笔记，刷新资源管理器（保留展开状态）
        void refreshVisibleTree().catch(() => undefined);
      } else {
        showToast(result.message || 'Git 同步未完成', 'warning', 6000);
      }
      await refreshStatus();
    } catch (error) {
      showToast(errorText(error), 'error', 6000);
    } finally {
      setSyncing(false);
    }
  };

  // 安卓端：Git 同步依赖电脑上安装的 git 程序（应用沙箱内没有可执行的 git），暂不支持。
  if (TARGET_PLATFORM === 'android') {
    return (
      <div className="nb-sync-card" data-setting-id="gitSync">
        <div className="nb-sync-card-head">
          <div className="nb-sync-card-title">
            <GitBranch size={15} />
            <span>Git 同步</span>
          </div>
        </div>
        <div className="nb-sync-notice">
          <AlertCircle size={14} />
          <div>安卓端暂不支持 Git 同步：它需要调用电脑上安装的 Git 程序来完成提交 / 拉取 / 推送。</div>
        </div>
        <div className="nb-sync-muted">
          手机上的笔记无法直接运行 Git 同步；手机与电脑的笔记互通，请在电脑端用 Git 工具对笔记文件夹执行提交 / 推送 / 拉取。
        </div>
      </div>
    );
  }

  const gitAvailable = status?.gitAvailable ?? true;
  const canSync = Boolean(dir) && Boolean(git.remoteUrl.trim()) && !syncing;

  const statusClass = syncing
    ? 'is-running'
    : !dir || !status
      ? ''
      : !status.gitAvailable || !status.isRepo
        ? 'is-warn'
        : status.changes > 0
          ? 'is-warn'
          : 'is-ok';

  const statusIcon = syncing ? (
    <Loader2 size={16} className="nb-sync-spin" />
  ) : !dir || !status ? (
    <Clock size={16} />
  ) : !status.gitAvailable || !status.isRepo || status.changes > 0 ? (
    <AlertCircle size={16} />
  ) : (
    <CheckCircle2 size={16} />
  );

  const statusText = syncing
    ? '正在同步…'
    : !dir
      ? '尚未选择笔记文件夹'
      : !status
        ? '正在读取 Git 状态…'
        : !status.gitAvailable
          ? '未检测到 Git：请先安装 Git（Git for Windows）后重新打开应用'
          : !status.isRepo
            ? '文件夹尚未初始化为 Git 仓库（首次「立即同步」会自动初始化并关联远端）'
            : `Git 仓库已就绪 · 分支 ${status.branch || '—'}`;

  const detailBits: string[] = [];
  if (status?.isRepo && !syncing) {
    detailBits.push(status.changes > 0 ? `${status.changes} 个未提交更改` : '工作区干净');
    if (status.hasUpstream) {
      detailBits.push(`领先 ${status.ahead} · 落后 ${status.behind}`);
    }
    if (status.lastCommit) {
      detailBits.push(
        `最近提交 ${status.lastCommit.sha} ${status.lastCommit.message}（${formatRelative(status.lastCommit.time * 1000)}）`,
      );
    }
  }
  const detailText = statusError ? statusError : detailBits.join(' · ');

  return (
    <div className="nb-sync-card" data-setting-id="gitSync">
      <div className="nb-sync-card-head">
        <div className="nb-sync-card-title">
          <GitBranch size={15} />
          <span>Git 同步</span>
        </div>
      </div>

      <div className={`nb-sync-status ${statusClass}`}>
        <div className="nb-sync-status-main">
          {statusIcon}
          <div className="nb-sync-status-text">
            <span>{statusText}</span>
            {detailText && <span className="nb-sync-muted">{detailText}</span>}
          </div>
        </div>
        <button type="button" className="nb-btn-primary" disabled={!canSync} onClick={() => void handleSync()}>
          <RefreshCw size={14} className={syncing ? 'nb-sync-spin' : ''} />
          立即同步
        </button>
      </div>

      <div className="nb-sync-muted" style={{ marginTop: -4 }}>
        把笔记文件夹当作 Git 仓库，像同步代码项目一样提交并推送到 GitHub。每次同步：提交本地改动 → 拉取并合并远端 → 推送。
      </div>

      <div className="nb-sync-field">
        <span>笔记文件夹</span>
        <div className="nb-sync-path">
          <input
            className="nb-sync-input"
            type="text"
            value={git.dir}
            placeholder="选择要作为 Git 仓库的笔记文件夹"
            spellCheck={false}
            onChange={(e) => patch({ dir: e.target.value })}
          />
          <button type="button" className="nb-btn-secondary" onClick={() => void chooseFolder()}>
            <FolderOpen size={14} />
            选择文件夹
          </button>
          {dir && (
            <Tooltip content="在文件管理器中打开" side="top" sideOffset={4}>
              <button
                type="button"
                className="nb-sync-icon-btn"
                onClick={() => void ipc.revealInExplorer(dir).catch(() => {})}
              >
                <FolderOutput size={15} />
              </button>
            </Tooltip>
          )}
        </div>
        <small>这个文件夹会作为一个 Git 仓库；首次同步时若还没有仓库会自动 git init 并关联远端。切换文件夹时会自动带出该文件夹的 Git 仓库与分支，并按文件夹记住。</small>
      </div>

      <div className="nb-sync-grid">
        <label className="nb-sync-field is-wide">
          <span>GitHub 仓库</span>
          <input
            className="nb-sync-input"
            type="text"
            value={git.remoteUrl}
            placeholder="owner/repo 或 https://github.com/owner/repo.git"
            spellCheck={false}
            onChange={(e) => patch({ remoteUrl: e.target.value })}
          />
          <small>
            填 <code>owner/repo</code> 会自动补全为 https://github.com/owner/repo.git，也可直接填完整仓库地址。
          </small>
        </label>
        <label className="nb-sync-field">
          <span>分支</span>
          <input
            className="nb-sync-input"
            type="text"
            value={git.branch}
            placeholder="main"
            spellCheck={false}
            onChange={(e) => patch({ branch: e.target.value })}
          />
        </label>
        <label className="nb-sync-field">
          <span>访问令牌</span>
          <SecretInput
            value={git.token}
            onChange={(v) => patch({ token: v })}
            placeholder="GitHub Personal Access Token"
            ariaLabel="Git 同步访问令牌"
          />
          <small>令牌需要该仓库的内容读写权限（Fine-grained 令牌选择此仓库，Contents: Read and write）。</small>
        </label>
        <label className="nb-sync-field">
          <span>提交作者名（可选）</span>
          <input
            className="nb-sync-input"
            type="text"
            value={git.authorName}
            placeholder="默认 NoteBoard"
            spellCheck={false}
            onChange={(e) => patch({ authorName: e.target.value })}
          />
        </label>
        <label className="nb-sync-field">
          <span>提交作者邮箱（可选）</span>
          <input
            className="nb-sync-input"
            type="text"
            value={git.authorEmail}
            placeholder="默认 noteboard@localhost"
            spellCheck={false}
            onChange={(e) => patch({ authorEmail: e.target.value })}
          />
        </label>
      </div>

      <div className="nb-sync-actions">
        <button type="button" className="nb-btn-secondary" disabled={testing} onClick={() => void handleTest()}>
          {testing ? <Loader2 size={14} className="nb-sync-spin" /> : <PlugZap size={14} />}
          {testing ? '正在测试' : '测试连接'}
        </button>
        {testResult && (
          <span className={`nb-sync-test-result ${testResult.ok ? 'is-ok' : 'is-error'}`} role="status">
            {testResult.ok ? (
              <CheckCircle2 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
            ) : (
              <AlertTriangle size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
            )}
            {testResult.text}
          </span>
        )}
      </div>

      {report && (
        <div className={`nb-sync-test-result ${report.ok ? 'is-ok' : 'is-error'}`} role="status">
          {report.ok ? (
            <CheckCircle2 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
          ) : (
            <AlertTriangle size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
          )}
          {report.message}
        </div>
      )}

      {!gitAvailable && (
        <div className="nb-sync-notice">
          <AlertCircle size={14} />
          <div>未检测到 Git。Git 同步调用本机 git 命令，请先安装 Git for Windows（或把 git 加入 PATH）。</div>
        </div>
      )}

      <Collapsible title="Git 同步会做什么" icon={<Info size={15} />}>
        <div className="nb-sync-help">
          <ul>
            <li>把笔记文件夹当作一个 Git 仓库，每次「立即同步」依次执行：</li>
            <ol>
              <li>把本地所有改动（新增 / 修改 / 删除）提交为一个 commit；</li>
              <li>拉取远端分支并合并到本地（能自动合并的直接完成）；</li>
              <li>把本地提交推送到远端分支（origin/分支）。</li>
            </ol>
            <li>两台设备改了同一文件的同一处会产生合并冲突：此时同步会中止合并并列出冲突文件，仓库恢复原样，需要先手动解决冲突再同步。</li>
            <li>访问令牌通过 HTTP 请求头传给 git，不会写入仓库的 git 配置或远端地址。</li>
            <li>同一个文件夹上不要同时开启其它同步 / 备份工具与「Git 同步」，多套同步会互相干扰。</li>
          </ul>
        </div>
      </Collapsible>

      <Collapsible variant="help" icon={<HelpCircle size={14} />} title="如何创建 GitHub 仓库与访问令牌">
        <div className="nb-sync-help">
          <div>
            1. 在 GitHub 新建一个仓库（可以留空；私有 / 公开均可）。
          </div>
          <div>
            2. 打开 GitHub → Settings → Developer settings → Personal access tokens，创建令牌（Fine-grained 令牌请选中这个仓库，并授予
            <strong> Contents: Read and write</strong> 权限；经典令牌需勾选 <code>repo</code>）。
          </div>
          <div>
            3. 把 <code>owner/repo</code>（或仓库地址）填到「GitHub 仓库」，把令牌填到「访问令牌」，选好笔记文件夹。
          </div>
          <div>4. 先点「测试连接」确认仓库可访问，再点「立即同步」完成首次提交与推送。</div>
        </div>
      </Collapsible>
    </div>
  );
}