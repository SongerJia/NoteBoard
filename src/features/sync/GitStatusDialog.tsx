// NoteBoard Git 状态弹窗（标题栏 Git 图标入口）
// 展示笔记文件夹里本地未提交的改动与未推送的提交，可在此直接「立即同步」。
// 数据来自 gitsync_detail（只读）：git status --porcelain + git log origin/<branch>..HEAD。

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Loader2,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { Tooltip } from '../../components/Tooltip';
import * as ipc from '../../core/ipc/commands';
import type { GitSyncDetail, GitSyncReport } from '../../core/ipc/types';
import { useLayoutStore } from '../../stores/layoutStore';
import { useSyncStore } from '../../stores/syncStore';
import { showToast } from '../../stores/toastStore';
import { refreshVisibleTree } from '../explorer/usePeriodicRefresh';
import { errorText, formatRelative, useEscapeToClose } from './SyncControls';
import { gitCommitStamp } from './GitSyncSection';
import './sync.css';

const CHANGE_BADGE: Record<string, string> = {
  added: '新增',
  modified: '修改',
  deleted: '删除',
  renamed: '重命名',
  copied: '复制',
  untracked: '未跟踪',
  conflict: '冲突',
};

function badgeOf(status: string): string {
  return CHANGE_BADGE[status] ?? '修改';
}

export function GitStatusDialog() {
  const open = useSyncStore((s) => s.gitDialogOpen);
  const setOpen = useSyncStore((s) => s.setGitDialogOpen);
  const config = useSyncStore((s) => s.config);
  const git = config?.gitSync;
  const dir = git?.dir?.trim() ?? '';

  const [detail, setDetail] = useState<GitSyncDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [report, setReport] = useState<GitSyncReport | null>(null);

  const close = useCallback(() => setOpen(false), [setOpen]);
  useEscapeToClose(open, close);

  const load = useCallback(async () => {
    if (!dir) {
      setDetail(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setDetail(await ipc.gitSyncDetail(dir));
    } catch (e) {
      setError(errorText(e));
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [dir]);

  useEffect(() => {
    if (!open) return;
    setReport(null);
    if (!useSyncStore.getState().config) void useSyncStore.getState().init();
    void load();
  }, [open, load]);

  if (!open) return null;

  const goSettings = () => {
    setOpen(false);
    useLayoutStore.setState({ settingsTarget: 'sync', settingsModalVisible: true });
  };

  const handleSync = async () => {
    if (!git) return;
    setSyncing(true);
    try {
      const result = await ipc.gitSyncRun(git, `NoteBoard 同步 ${gitCommitStamp()}`);
      setReport(result);
      if (result.ok) {
        showToast(result.message || 'Git 同步完成', 'success', 5000);
      } else {
        showToast(result.message || 'Git 同步未完成', 'warning', 6000);
      }
      void refreshVisibleTree().catch(() => undefined);
      await load();
    } catch (e) {
      showToast(errorText(e), 'error', 6000);
    } finally {
      setSyncing(false);
    }
  };

  const st = detail?.status ?? null;

  return (
    <div
      className="nb-sync-dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Git 同步状态"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="nb-sync-dialog nb-git-dialog">
        <div className="nb-sync-dialog-head">
          <div className="nb-sync-dialog-title">
            <GitBranch size={16} color="var(--accent-strong)" />
            Git 同步
            {st?.isRepo && <span className="nb-git-branch">{st.branch || '—'}</span>}
          </div>
          <Tooltip content="关闭" shortcut="Esc" side="bottom" sideOffset={4}>
            <button type="button" className="nb-sync-icon-btn" aria-label="关闭" onClick={close}>
              <X size={15} />
            </button>
          </Tooltip>
        </div>

        <div className="nb-sync-dialog-body">
          {!config ? (
            <div className="nb-sync-muted">
              <Loader2 size={14} className="nb-sync-spin" style={{ verticalAlign: -2, marginRight: 6 }} />
              正在读取同步设置…
            </div>
          ) : !git || !dir ? (
            <div className="nb-git-empty">
              <div>尚未配置 Git 同步。</div>
              <div className="nb-sync-muted">
                在「设置 → 同步与备份 → Git 同步」里填好笔记文件夹与 GitHub 仓库后，这里会显示本地未提交的改动与未推送的提交。
              </div>
              <button type="button" className="nb-btn-primary" onClick={goSettings}>
                <Settings size={14} />
                打开同步设置
              </button>
            </div>
          ) : !detail ? (
            error ? (
              <div className="nb-sync-test-result is-error">{error}</div>
            ) : (
              <div className="nb-sync-muted">
                <Loader2 size={14} className="nb-sync-spin" style={{ verticalAlign: -2, marginRight: 6 }} />
                正在读取 Git 状态…
              </div>
            )
          ) : (
            <>
              {!st!.gitAvailable ? (
                <div className="nb-sync-notice">
                  <AlertCircle size={14} />
                  <div>未检测到 Git。Git 同步调用本机 git 命令，请先安装 Git for Windows。</div>
                </div>
              ) : (
                <>
                  <div className="nb-git-dir" title={dir}>文件夹：{dir}</div>
                  <div className="nb-git-summary">
                    {st!.hasUpstream ? (
                      <>
                        <span className="nb-git-chip">领先 {st!.ahead}</span>
                        <span className="nb-git-chip">落后 {st!.behind}</span>
                      </>
                    ) : (
                      <span className="nb-git-chip is-muted">未关联远端分支</span>
                    )}
                    {!st!.isRepo && <span className="nb-git-chip is-muted">尚未初始化仓库</span>}
                  </div>

                  {error && <div className="nb-sync-test-result is-error">{error}</div>}

                  {!st!.isRepo ? (
                    <div className="nb-sync-muted">
                      该文件夹还不是 Git 仓库；点「立即同步」会自动 git init 并关联远端，完成首次提交与推送。
                    </div>
                  ) : (
                    <>
                      <div className="nb-git-section">
                        <div className="nb-git-section-head">
                          <span>未提交的改动</span>
                          <span className="nb-git-count">{detail.changes.length}</span>
                        </div>
                        {detail.changes.length === 0 ? (
                          <div className="nb-git-none">
                            <CheckCircle2 size={13} />
                            工作区干净，没有未提交的改动
                          </div>
                        ) : (
                          <div className="nb-git-change-list">
                            {detail.changes.map((c) => (
                              <div className="nb-git-change-row" key={c.path}>
                                <span className={`nb-git-change-badge is-${c.status}`}>{badgeOf(c.status)}</span>
                                <span className="nb-git-change-path" title={c.path}>
                                  {c.path}
                                </span>
                                {c.staged && <span className="nb-git-change-staged">已暂存</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="nb-git-section">
                        <div className="nb-git-section-head">
                          <span>未推送的提交</span>
                          <span className="nb-git-count">{detail.unpushed.length}</span>
                        </div>
                        {detail.unpushed.length === 0 ? (
                          <div className="nb-git-none">
                            <CheckCircle2 size={13} />
                            没有未推送的提交
                          </div>
                        ) : (
                          <div className="nb-git-change-list">
                            {detail.unpushed.map((c) => (
                              <div className="nb-git-commit-row" key={c.sha}>
                                <span className="nb-git-commit-sha">{c.sha}</span>
                                <span className="nb-git-commit-msg" title={c.message}>
                                  {c.message}
                                </span>
                                <span className="nb-git-commit-time">{formatRelative(c.time * 1000)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}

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
            </>
          )}
        </div>

        {config && git && dir && (
          <div className="nb-sync-dialog-foot">
            <button type="button" className="nb-btn-secondary" disabled={loading || syncing} onClick={() => void load()}>
              <RefreshCw size={14} className={loading ? 'nb-sync-spin' : ''} />
              刷新
            </button>
            <button type="button" className="nb-btn-primary" disabled={syncing || loading} onClick={() => void handleSync()}>
              {syncing ? <Loader2 size={14} className="nb-sync-spin" /> : <RefreshCw size={14} />}
              立即同步
            </button>
          </div>
        )}
      </div>
    </div>
  );
}