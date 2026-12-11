// 命令面板界面：一个入口完成「搜文档 / 新建 / 打开 / 切换主题 / 进设置」
// 键盘：↑↓ 选择，Enter 执行，Esc 关闭

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, FileText, FilePlus2, FolderOpen, Palette, Settings, CornerDownLeft, X, Tag, CheckSquare } from 'lucide-react';
import * as ipc from '../../core/ipc/commands';
import type { LocalSearchNameHit } from '../../core/ipc/types';
import { openSearchResult } from '../localSearch/openResult';
import { openFileDialog, openFolderDialog, newMarkdown, newText, newBoard, newMindmap } from '../welcome/welcomeActions';
import { useSettingsStore } from '../../stores/settingsStore';
import { useLayoutStore } from '../../stores/layoutStore';
import { useLocalSearchStore } from '../localSearch/localSearchStore';
import { useTagsStore } from '../tags/tagsStore';
import { useTasksStore } from '../tasks/tasksStore';
import { loadRecentDocs, type RecentDoc } from '../recent/recentDocs';
import { useCommandPaletteStore } from './commandPaletteStore';
import { getAllThemes } from '../../core/theme/themes';

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: typeof FileText;
  keywords: string;
  run: () => void | Promise<void>;
}

/** 空查询时展示的固定动作 */
function buildActions(): PaletteItem[] {
  const setThemeMode = useSettingsStore.getState().setThemeMode;
  return [
    { id: 'new-markdown', group: '新建', title: '新建 Markdown 文档', subtitle: 'Ctrl+Shift+N 同款入口', icon: FilePlus2, keywords: '新建 markdown 文档 create', run: newMarkdown },
    { id: 'new-text', group: '新建', title: '新建纯文本文档', icon: FilePlus2, keywords: '新建 文本 txt', run: newText },
    { id: 'new-board', group: '新建', title: '新建画板', icon: FilePlus2, keywords: '新建 画板 白板 excalidraw', run: newBoard },
    { id: 'new-mindmap', group: '新建', title: '新建思维导图', icon: FilePlus2, keywords: '新建 脑图 思维导图', run: newMindmap },
    { id: 'open-file', group: '打开', title: '打开文件…', icon: FolderOpen, keywords: '打开 文件 选择', run: openFileDialog },
    { id: 'open-folder', group: '打开', title: '打开文件夹…', icon: FolderOpen, keywords: '打开 文件夹 目录', run: openFolderDialog },
    ...getAllThemes().map((meta) => ({
      id: `theme-${meta.id}`,
      group: '主题',
      title: `切换主题：${meta.displayName}`,
      subtitle: meta.description ?? undefined,
      icon: Palette,
      keywords: `主题 配色 ${meta.displayName} ${meta.id} theme`,
      run: () => {
        void setThemeMode(meta.id);
      },
    })),
    { id: 'open-settings', group: '设置', title: '打开设置', icon: Settings, keywords: '设置 偏好 外观', run: () => useLayoutStore.getState().setSettingsModalVisible(true) },
    { id: 'open-local-search', group: '设置', title: '打开本地文件搜索', subtitle: 'Ctrl+Shift+F', icon: Search, keywords: '搜索 文件 全盘', run: () => useLocalSearchStore.getState().setOpen(true) },
    { id: 'open-tags', group: '组织', title: '管理标签', subtitle: '给文档打标签、整理标签', icon: Tag, keywords: '标签 tag 管理', run: () => useTagsStore.getState().setManagerOpen(true) },
    { id: 'browse-tags', group: '组织', title: '按标签浏览文档', subtitle: '按标签聚合、点击即打开', icon: Tag, keywords: '标签 tag 浏览 文档', run: () => useTagsStore.getState().setBrowseOpen(true) },
    { id: 'open-tasks', group: '组织', title: '打开任务中心', icon: CheckSquare, keywords: '任务 待办 todo 清单', run: () => useTasksStore.getState().setPanelOpen(true) },
  ];
}

export function CommandPalette() {
  const open = useCommandPaletteStore((s) => s.open);
  const setOpen = useCommandPaletteStore((s) => s.setOpen);
  const [query, setQuery] = useState('');
  const [docs, setDocs] = useState<LocalSearchNameHit[]>([]);
  const [scanning, setScanning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // 打开时聚焦输入框、清空查询
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setDocs([]);
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const actions = useMemo(() => buildActions(), []);
  const [recentDocs, setRecentDocs] = useState<RecentDoc[]>([]);

  // 每次打开面板时读取最近记录
  useEffect(() => {
    if (!open) {
      setRecentDocs([]);
      return;
    }
    void loadRecentDocs(6).then(setRecentDocs);
  }, [open]);

  // 文档搜索：输入变化后防抖查询本地索引
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setDocs([]);
      return;
    }
    let cancelled = false;
    setScanning(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await ipc.localSearchNames(text, Date.now(), 12);
        if (!cancelled && result) setDocs(result.hits);
      } finally {
        if (!cancelled) setScanning(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const items = useMemo<PaletteItem[]>(() => {
    const text = query.trim().toLowerCase();
    if (!text) {
      const recentItems: PaletteItem[] = recentDocs.slice(0, 6).map((doc) => ({
        id: `recent-${doc.path}`,
        group: '最近',
        title: doc.name,
        subtitle: doc.dir || undefined,
        icon: FileText,
        keywords: `${doc.name} ${doc.dir}`,
        run: () => {
          void openSearchResult(doc.path, false);
        },
      }));
      return [...recentItems, ...actions];
    }

    const matchedActions = actions.filter((item) =>
      `${item.title} ${item.subtitle ?? ''} ${item.keywords}`.toLowerCase().includes(text),
    );

    const docItems: PaletteItem[] = docs.map((doc) => ({
      id: `doc-${doc.path}`,
      group: '文档',
      title: doc.name,
      subtitle: doc.isDir ? `文件夹 · ${doc.dir}` : doc.dir,
      icon: doc.isDir ? FolderOpen : FileText,
      keywords: `${doc.name} ${doc.dir} ${doc.path}`,
      run: () => {
        void openSearchResult(doc.path, doc.isDir);
      },
    }));

    return [...docItems, ...matchedActions];
  }, [query, actions, docs, recentDocs]);

  useEffect(() => {
    if (activeIndex >= items.length) setActiveIndex(Math.max(0, items.length - 1));
  }, [items.length, activeIndex]);

  const execute = (index: number) => {
    const item = items[index];
    if (!item) return;
    setOpen(false);
    void item.run();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="命令面板"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 16, 18, 0.45)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '18vh',
        zIndex: 9000,
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        style={{
          width: 'min(640px, 92vw)',
          maxHeight: '60vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--editor-surface)',
          border: '1px solid var(--editor-border)',
          borderRadius: 'var(--radius-md)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--editor-border)' }}>
          <Search size={15} color="var(--editor-text-muted)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(activeIndex);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
              }
            }}
            placeholder="搜索文档、执行命令…"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: 14,
              color: 'var(--editor-text)',
            }}
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭命令面板"
            style={{ border: 'none', background: 'transparent', color: 'var(--editor-text-muted)', cursor: 'pointer' }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1 }}>
          {items.length === 0 && (
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ color: 'var(--editor-text-muted)', fontSize: 13 }}>
                {scanning ? '正在搜索…' : query.trim() ? '没有匹配的文档或命令' : ''}
              </span>
              {query.trim() && !scanning && (
                <button
                  type="button"
                  className="nb-btn nb-btn-soft"
                  onClick={() => {
                    setOpen(false);
                    useLocalSearchStore.getState().setOpen(true);
                  }}
                  style={{ alignSelf: 'flex-start', fontSize: 12 }}
                >
                  打开本地文件搜索（可配置索引位置）
                </button>
              )}
            </div>
          )}

          {items.map((item, index) => {
            const active = index === activeIndex;
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                role="option"
                aria-selected={active}
                onMouseMove={() => setActiveIndex(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  execute(index);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 14px',
                  cursor: 'pointer',
                  background: active ? 'var(--toolbar-hover)' : 'transparent',
                  borderBottom: index === items.length - 1 ? 'none' : '1px solid var(--editor-border)',
                }}
              >
                <Icon size={15} color="var(--accent-strong)" style={{ flexShrink: 0 }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, color: 'var(--editor-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div style={{ fontSize: 11, color: 'var(--editor-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.subtitle}
                    </div>
                  )}
                </div>
                <span style={{ fontSize: 10, color: 'var(--editor-text-muted)' }}>{item.group}</span>
                {active && <CornerDownLeft size={13} color="var(--accent-strong)" />}
              </div>
            );
          })}
        </div>

        <div
          style={{
            padding: '7px 14px',
            borderTop: '1px solid var(--editor-border)',
            fontSize: 11,
            color: 'var(--editor-text-muted)',
            display: 'flex',
            gap: 12,
          }}
        >
          <span>↑↓ 选择</span>
          <span>Enter 执行</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>
  );
}
