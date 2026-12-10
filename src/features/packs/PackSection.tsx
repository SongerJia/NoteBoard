// 设置页「扩展包」区块：排版预设 / 代码高亮 / 画布风格 / 文档模板
// 每个类别：导入、重扫、激活、删除；需要 CSS 的类别支持激活切换

import { useEffect, useState } from 'react';
import { Package, RefreshCw, Trash2, Check, AlertTriangle, ChevronDown, ChevronRight, FolderSearch } from 'lucide-react';
import * as ipc from '../../core/ipc/commands';
import { showToast } from '../../stores/toastStore';
import { newMarkdownWithTemplate } from '../../features/welcome/welcomeActions';
import {
  PACK_SPECS,
  getActivePackId,
  getPackDir,
  getPackScan,
  isPackDisabled,
  importPackFiles,
  pickPackFiles,
    setActivePack,
    setPackDisabled,
    setPackDir,
  subscribePacks,
  refreshPacks,
  ensurePackDir,
  getTemplatePacks,
} from './packHost';
import type { PackCategory, PackScanResult } from './packTypes';

type CategoryState = PackScanResult & { disabled: boolean };

const templateContent = (id: string): string | null => {
  const found = getTemplatePacks().find((item) => item.id === id);
  return found ? found.template : null;
};

const fillTemplate = (template: string): string =>
  template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    if (key === 'title') return '未命名';
    if (key === 'date') return new Date().toISOString().slice(0, 10);
    return '';
  });

interface PendingImport {
  files: string[];
  conflicts: string[];
}

function issueHead(issues: Array<{ message: string; items?: string[] }>): string {
  const first = issues[0];
  if (!first) return '未知错误';
  if (!first.items?.length) return first.message;
  return `${first.message}（共 ${issues.reduce((sum, item) => sum + (item.items?.length ?? 0), 0)} 项）`;
}

export function PackSection() {
  const categories = Object.keys(PACK_SPECS) as PackCategory[];

  const [states, setStates] = useState<Record<PackCategory, CategoryState>>(() => {
    const init = {} as Record<PackCategory, CategoryState>;
    for (const category of categories) {
      init[category] = { ...getPackScan(category), disabled: isPackDisabled(category) };
    }
    return init;
  });
  const [dirs, setDirs] = useState<Record<PackCategory, string | null>>(() => {
    const init = {} as Record<PackCategory, string | null>;
    for (const category of categories) init[category] = getPackDir(category);
    return init;
  });
  const [pending, setPending] = useState<Record<PackCategory, PendingImport | null>>(
    {} as Record<PackCategory, PendingImport | null>,
  );
  const [expanded, setExpanded] = useState<PackCategory | null>(null);

  useEffect(() => {
    const unsubs = categories.map((category) =>
      subscribePacks(category, (next) => setStates((prev) => ({ ...prev, [category]: next }))),
    );
    return () => unsubs.forEach((unsub) => unsub());
  }, [categories.join(',')]);

  const handleRefresh = async (category: PackCategory) => {
    await refreshPacks(category);
    showToast('已重新扫描扩展包目录', 'info');
  };

  const handleImport = async (category: PackCategory, overwrite: boolean) => {
    if (!pending[category] && !overwrite) {
      const files = await pickPackFiles();
      if (!files.length) return;
      const result = await importPackFiles(category, files, false);
      if (result.conflicts.length) {
        setPending((prev) => ({ ...prev, [category]: { files, conflicts: result.conflicts } }));
        return;
      }
      await afterImport(category, result.copied.length);
      return;
    }
    const current = pending[category];
    if (!current) return;
    const result = await importPackFiles(category, current.files, true);
    setPending((prev) => ({ ...prev, [category]: null }));
    await afterImport(category, result.copied.length);
  };

  const afterImport = async (category: PackCategory, count: number) => {
  const spec = PACK_SPECS[category];
  try {
    const defaultDir = await ensurePackDir(category);
    setPackDir(category, defaultDir);
    setDirs((prev) => ({ ...prev, [category]: defaultDir }));
  } catch {
    // 目录获取失败不影响导入结果
  }
  await refreshPacks(category);
  showToast(`已导入 ${count} 个${spec.label}`, 'success');
};

  const handleRemove = async (category: PackCategory, filePath: string) => {
    try {
      await ipc.moveToTrash(filePath);
      await refreshPacks(category);
      showToast('扩展包已移入回收站', 'success');
    } catch (error) {
      console.error('删除扩展包失败:', error);
      showToast('删除扩展包失败', 'error');
    }
  };

  const handleToggleDisabled = async (category: PackCategory) => {
    const next = !isPackDisabled(category);
    setPackDisabled(category, next);
    await refreshPacks(category);
  };

  return (
    <div
      data-setting-id="packs"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '18px 20px',
        background: 'var(--editor-surface)',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--editor-border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13 }}>
        <Package size={15} color="var(--accent-strong)" />
        <span>扩展包</span>
        <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--editor-text-muted)' }}>
          放置 *.nbpack.json 到应用数据目录即可扩展排版、高亮、画布与模板
        </span>
      </div>

      {categories.map((category) => {
        const spec = PACK_SPECS[category];
        const state = states[category];
        const dir = dirs[category];
        const disabled = state.disabled;
        const hasPicker = category !== 'template';
        return (
          <div
            key={category}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '12px 14px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--editor-border)',
              background: 'var(--editor-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>{spec.label}</span>
              <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{spec.description}</span>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="nb-btn nb-btn-secondary"
                  onClick={() => void handleImport(category, false)}
                  style={{ fontSize: 12 }}
                >
                  导入
                </button>
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => void handleRefresh(category)}
                  style={{ fontSize: 12 }}
                >
                  <RefreshCw size={12} />
                  重扫
                </button>
                {dir && (
                  <button
                    type="button"
                    className="nb-btn nb-btn-soft"
                    onClick={() => void ipc.revealInExplorer(dir).catch(() => undefined)}
                    style={{ fontSize: 12 }}
                    title="打开该目录"
                  >
                    <FolderSearch size={12} />
                    目录
                  </button>
                )}
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => void handleToggleDisabled(category)}
                  style={{ fontSize: 12 }}
                >
                  {disabled ? '启用' : '停用'}
                </button>
              </div>
            </div>

            <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', wordBreak: 'break-all' }}>
              目录：{dir ?? '使用默认位置'}
            </div>

            {pending[category] && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  fontSize: 11,
                  padding: '6px 8px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--warning-500)',
                  background: 'var(--editor-bg)',
                }}
              >
                <span style={{ flex: 1, minWidth: 180, wordBreak: 'break-all' }}>
                  以下 {pending[category].conflicts.length} 个同名包将被覆盖：{pending[category].conflicts.join('、')}
                </span>
                <button type="button" className="nb-btn nb-btn-secondary" onClick={() => void handleImport(category, true)} style={{ fontSize: 12 }}>
                  覆盖导入
                </button>
                <button type="button" className="nb-btn nb-btn-soft" onClick={() => setPending((prev) => ({ ...prev, [category]: null }))} style={{ fontSize: 12 }}>
                  取消
                </button>
              </div>
            )}

            {hasPicker && state.packs.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => setActivePack(category, null)}
                  style={{ fontSize: 11 }}
                  disabled={getActivePackId(category) === null}
                >
                  不使用
                </button>
                {state.packs.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    className={`nb-btn ${getActivePackId(category) === pack.id ? 'nb-btn-secondary' : 'nb-btn-soft'}`}
                    onClick={() => setActivePack(category, pack.id)}
                    style={{ fontSize: 11 }}
                  >
                    {getActivePackId(category) === pack.id ? '✓ ' : ''}
                    {pack.name}
                  </button>
                ))}
              </div>
            )}

            {category === 'template' && state.packs.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {state.packs.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    className="nb-btn nb-btn-soft"
                    onClick={() => {
                      const template = templateContent(pack.id) ?? pack.name;
                      newMarkdownWithTemplate(fillTemplate(template));
                      showToast(`已用模板「${pack.name}」新建文档`, 'success');
                    }}
                    style={{ fontSize: 11 }}
                  >
                    使用「{pack.name}」新建
                  </button>
                ))}
              </div>
            )}

            {state.packs.length === 0 && !disabled && (
              <div style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>
                {spec.label}：目录中暂无可加载的包
              </div>
            )}

            {state.failures.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => (prev === category ? null : category))}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    color: 'var(--editor-link)',
                    cursor: 'pointer',
                    fontSize: 11,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  {expanded === category ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  {state.failures.length} 个包未加载，查看明细
                </button>
                {expanded === category &&
                  state.failures.map((failure) => (
                    <div key={failure.filePath} style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                        <AlertTriangle size={12} style={{ marginTop: 1, color: 'var(--warning-500)' }} />
                        <div>
                          <div style={{ wordBreak: 'break-all' }}>{failure.filePath.split(/[\\/]/).pop()}</div>
                          <div>{issueHead(failure.issues)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {state.packs.map((pack) => (
              <div
                key={pack.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  padding: '6px 8px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--editor-surface)',
                }}
              >
                <Check size={12} color="var(--success-500)" style={{ flexShrink: 0 }} />
                <span style={{ minWidth: 0, wordBreak: 'break-all' }}>
                  {pack.name}
                  <span style={{ color: 'var(--editor-text-muted)' }}> · {pack.version}</span>
                </span>
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => void handleRemove(category, pack.filePath)}
                  style={{ marginLeft: 'auto', fontSize: 11 }}
                  title="移入回收站，可恢复"
                >
                  <Trash2 size={11} />
                  删除
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
