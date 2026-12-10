// 设置页「主题包」区块：选择目录、扫描、删除、查看失败明细
// 主题包是纯声明式 JSON；详见 docs/主题插件通道设计.md

import { useEffect, useRef, useState } from 'react';
import { FolderOpen, FolderSearch, FilePlus, RefreshCw, AlertTriangle, Check, Package, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { showToast } from '../../stores/toastStore';
import * as ipc from '../../core/ipc/commands';
import { defaultThemePackDir, importThemePackFiles, pickThemePackDir, pickThemePackFiles } from './themePackService';
import type { ThemePackScanResult } from './themePackTypes';
import {
  getThemePackDir,
  getThemePackScan,
  isHiddenInMenu,
  isThemePacksDisabled,
  refreshMenuVisibility,
  refreshThemePacks,
  removeThemePack,
  setHiddenInMenu,
  setThemePackDir,
  setThemePacksDisabled,
  subscribeThemePacks,
} from './themePackStore';

interface PackState extends ThemePackScanResult {
  disabled: boolean;
  scanning: boolean;
}

function issueHead(issues: Array<{ message: string; items?: string[] }>): string {
  const first = issues[0];
  if (!first) return '未知错误';
  if (!first.items?.length) return first.message;
  return `${first.message}（共 ${issues.reduce((sum, item) => sum + (item.items?.length ?? 0), 0)} 项）`;
}

export function ThemePackSection() {
  const [state, setState] = useState<PackState>(() => ({
    ...getThemePackScan(),
    disabled: isThemePacksDisabled(),
    scanning: false,
  }));
  const [dir, setDir] = useState<string | null>(() => getThemePackDir());
  // 删除需点两次：第一次进入待确认，4 秒内再点才执行
  const [confirmPath, setConfirmPath] = useState<string | null>(null);
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  // 导入遇到同名包时，暂存待覆盖的文件与冲突清单
  const [pendingImport, setPendingImport] = useState<{ files: string[]; conflicts: string[] } | null>(null);
  const confirmTimer = useRef<number | null>(null);

  useEffect(() => subscribeThemePacks((next) => setState(next)), []);

  useEffect(
    () => () => {
      if (confirmTimer.current) window.clearTimeout(confirmTimer.current);
    },
    [],
  );

  const handlePick = async () => {
    try {
      const picked = await pickThemePackDir();
      if (!picked) return;
      setThemePackDir(picked);
      setDir(picked);
      await refreshThemePacks();
    } catch (error) {
      console.error('选择主题包目录失败:', error);
      showToast('选择目录失败', 'error');
    }
  };

  const finishImport = async (copiedCount: number) => {
    // 导入目标固定为应用数据目录；若当前指向别处则切回，保证导入可见
    const target = await defaultThemePackDir();
    setThemePackDir(target);
    setDir(target);
    await refreshThemePacks();
    showToast(`已导入 ${copiedCount} 个主题包`, 'success');
  };

  const runImport = async (files: string[], overwrite: boolean) => {
    const result = await importThemePackFiles(files, overwrite);
    if (result.conflicts.length > 0 && !overwrite) {
      setPendingImport({ files, conflicts: result.conflicts });
      return;
    }
    setPendingImport(null);
    await finishImport(result.copied.length);
  };

  const handleImport = async () => {
    try {
      const files = await pickThemePackFiles();
      if (!files.length) return;
      await runImport(files, false);
    } catch (error) {
      console.error('导入主题包失败:', error);
      showToast(error instanceof Error ? error.message : '导入主题包失败', 'error');
    }
  };

  const handleConfirmOverwrite = async () => {
    if (!pendingImport) return;
    try {
      await runImport(pendingImport.files, true);
    } catch (error) {
      console.error('覆盖导入失败:', error);
      showToast(error instanceof Error ? error.message : '覆盖导入失败', 'error');
    }
  };

  const handleRefresh = async () => {
    await refreshThemePacks();
    showToast('已重新扫描主题包目录', 'info');
  };

  const handleToggle = async (disabled: boolean) => {
    setThemePacksDisabled(disabled);
    await refreshThemePacks();
  };

  const handleMenuVisibility = (id: string) => {
    const nextHidden = !isHiddenInMenu(id);
    setHiddenInMenu(id, nextHidden);
    // 只重注册元信息，不重读磁盘
    refreshMenuVisibility();
    showToast(nextHidden ? '已在标题栏菜单中隐藏' : '已恢复在标题栏菜单显示', 'info');
  };

  const handleRemove = async (filePath: string) => {
    if (confirmPath !== filePath) {
      setConfirmPath(filePath);
      if (confirmTimer.current) window.clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => setConfirmPath(null), 4000);
      return;
    }
    setConfirmPath(null);
    try {
      await removeThemePack(filePath);
      showToast('主题包已移入回收站', 'success');
    } catch (error) {
      console.error('删除主题包失败:', error);
      showToast('删除主题包失败', 'error');
    }
  };

  const enabled = !state.disabled;

  return (
    <div
      data-setting-id="themePacks"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '18px 20px',
        background: 'var(--editor-surface)',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--editor-border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
        <Package size={15} color="var(--accent-strong)" />
        <span>主题包</span>
        <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--editor-text-muted)' }}>
          放置 *.nbtheme.json 到指定目录即可新增主题
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="nb-btn nb-btn-primary"
          onClick={handleImport}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <FilePlus size={14} />
          导入主题包
        </button>
        <button
          type="button"
          className="nb-btn nb-btn-secondary"
          onClick={handlePick}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <FolderOpen size={14} />
          选择目录
        </button>
        <button
          type="button"
          className="nb-btn nb-btn-soft"
          onClick={() => {
            if (!dir) return;
            void ipc.revealInExplorer(dir).catch(() => showToast('无法打开该目录', 'error'));
          }}
          disabled={!dir}
          title="在文件管理器中打开主题包目录"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <FolderSearch size={14} />
          打开目录
        </button>
        <button
          type="button"
          className="nb-btn nb-btn-soft"
          onClick={handleRefresh}
          disabled={!dir || state.scanning}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <RefreshCw size={14} />
          {state.scanning ? '扫描中…' : '重新扫描'}
        </button>
        <button
          type="button"
          className="nb-btn nb-btn-soft"
          onClick={() => handleToggle(enabled)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          {enabled ? '停用主题包' : '启用主题包'}
        </button>
      </div>

      <div style={{ fontSize: 12, color: 'var(--editor-text-secondary)', wordBreak: 'break-all' }}>
        当前目录：{dir ?? '未选择'}
      </div>

      {pendingImport && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--warning-500)',
            background: 'var(--editor-bg)',
            fontSize: 12,
          }}
        >
          <span style={{ flex: 1, minWidth: 200, wordBreak: 'break-all' }}>
            以下 {pendingImport.conflicts.length} 个同名主题包将被覆盖：{pendingImport.conflicts.join('、')}
          </span>
          <button type="button" className="nb-btn nb-btn-secondary" onClick={() => void handleConfirmOverwrite()}>
            覆盖导入
          </button>
          <button type="button" className="nb-btn nb-btn-soft" onClick={() => setPendingImport(null)}>
            取消
          </button>
        </div>
      )}

      {!enabled && (
        <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>
          主题包已停用，仅使用内置主题。
        </div>
      )}

      {enabled && dir && state.packs.length === 0 && state.failures.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--editor-text-muted)' }}>
          目录里还没有可加载的主题包（文件名需以 .nbtheme.json 结尾）。
        </div>
      )}

      {state.packs.map((pack) => (
        <div
          key={pack.selectionId}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 10px',
            border: '1px solid var(--editor-border)',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--editor-bg)',
          }}
        >
          <span
            style={{
              width: 16,
              height: 16,
              borderRadius: 4,
              flexShrink: 0,
              background: pack.preview.bg,
              boxShadow: `0 0 0 1.5px ${pack.preview.accent}55`,
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }}>{pack.name}</span>
            <span style={{ fontSize: 11, color: 'var(--editor-text-muted)', wordBreak: 'break-all' }}>
              {pack.scheme === 'dark' ? '深色' : '浅色'} · {pack.author || '未署名'} · v{pack.version || '1.0.0'} ·{' '}
              {Object.keys(pack.tokens).length} token
            </span>
          </div>
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 12,
              color: 'var(--success-500)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <Check size={13} />
            已加载
          </span>
          <button
            type="button"
            className="nb-btn nb-btn-soft"
            onClick={() => handleMenuVisibility(pack.selectionId)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            title="控制是否出现在标题栏快捷菜单"
          >
            {isHiddenInMenu(pack.selectionId) ? '菜单已隐藏' : '菜单显示中'}
          </button>
          <button
            type="button"
            className="nb-btn nb-btn-soft"
            onClick={() => handleRemove(pack.filePath)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            title="移入应用回收站，可恢复"
          >
            <Trash2 size={13} />
            {confirmPath === pack.filePath ? '确认移入回收站' : '删除'}
          </button>
        </div>
      ))}

      {state.failures.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {state.failures.map((failure) => {
            const expanded = expandedPath === failure.filePath;
            const allItems = failure.issues.flatMap((item) => item.items ?? []);
            return (
              <div
                key={failure.filePath}
                style={{
                  display: 'flex',
                  gap: 8,
                  padding: '8px 10px',
                  border: '1px solid var(--editor-border)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--editor-bg)',
                  color: 'var(--editor-text-secondary)',
                  fontSize: 12,
                }}
              >
                <AlertTriangle size={14} color="var(--warning-500)" style={{ flexShrink: 0, marginTop: 1 }} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
                  <span style={{ wordBreak: 'break-all', color: 'var(--editor-text)' }}>
                    {failure.filePath.split(/[\\/]/).pop()}
                  </span>
                  <span style={{ wordBreak: 'break-word' }}>{issueHead(failure.issues)}</span>
                  {allItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedPath(expanded ? null : failure.filePath)}
                      style={{
                        alignSelf: 'flex-start',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: 'var(--editor-link)',
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                    >
                      {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      {expanded ? '收起明细' : '查看明细'}
                    </button>
                  )}
                  {expanded && (
                    <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {allItems.slice(0, 30).map((item) => (
                        <li key={item} style={{ wordBreak: 'break-all' }}>{item}</li>
                      ))}
                      {allItems.length > 30 && <li>…另有 {allItems.length - 30} 项</li>}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: 12, color: 'var(--editor-text-muted)', lineHeight: 1.6 }}>
        主题包必须提供完整的颜色 token 集，并通过与内置主题相同的对比度校验，否则不会加载。
      </div>
    </div>
  );
}
