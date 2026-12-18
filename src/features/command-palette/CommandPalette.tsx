// 命令面板界面：一个入口完成「搜文档 / 新建 / 打开 / 切换主题 / 进设置 / 执行常用命令」
// 键盘：↑↓ 选择，Enter 执行，Esc 关闭
//
// 体验要点（S23）：
// 1. 命令支持「首字母 / 全拼 / 字面」三种匹配（本地紧凑拼音表，见 paletteMatching）；
// 2. 结果按匹配质量排序，命中更准的排前面；
// 3. 空查询时优先展示「最近使用」的命令；
// 4. 常用命令直接给快捷键提示，与全局快捷键一致。

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  FileText,
  FilePlus2,
  FolderOpen,
  Palette,
  Settings,
  CornerDownLeft,
  X,
  Tag,
  CheckSquare,
  Save,
  ArrowLeftRight,
History,
  Download,
  FileDown,
  FileCode2,
  Focus,
  MoveVertical,
  HardDrive,
  Info,
  Keyboard,
  ListTree,
  CalendarDays,
  FolderSearch,
  NotebookPen,
} from 'lucide-react';
import * as ipc from '../../core/ipc/commands';
import type { LocalSearchNameHit } from '../../core/ipc/types';
import { openSearchResult } from '../localSearch/openResult';
import { openFileDialog, openFolderDialog, newMarkdown, newText, newBoard, newMindmap } from '../welcome/welcomeActions';
import { useSettingsStore } from '../../stores/settingsStore';
import { useLayoutStore } from '../../stores/layoutStore';
import { useLocalSearchStore } from '../localSearch/localSearchStore';
import { useSmartFoldersStore } from '../localSearch/smartFoldersStore';
import { useTagsStore } from '../tags/tagsStore';
import { useTasksStore } from '../tasks/tasksStore';
import { useCalendarStore } from '../calendar/calendarStore';
import { openJournal } from '../calendar/journal';
import { toDateKey } from '../calendar/calendarCore';
import { useTemplatePickerStore } from '../templates/templatePickerStore';
import { useDocumentPropertiesStore } from '../documentInfo/documentPropertiesStore';
import { useAttachmentManagerStore } from '../attachments/attachmentManagerStore';
import { useHealthCheckStore } from '../health/healthCheckStore';
import { useShortcutCheatSheetStore } from '../help/shortcutCheatSheetStore';
import { insertTableOfContents } from '../editor-md/tocInsert';
import { showToast } from '../../stores/toastStore';
import { useWindowStore } from '../../stores/windowStore';
import { useSearchStore } from '../../stores/searchStore';
import { getEditorCapabilities } from '../../core/editor/editorRegistry';
import { emit } from '../../core/emitter';
import { saveDocument } from '../editor-code/orchestration/saveDocument';
import { loadRecentDocs, type RecentDoc } from '../recent/recentDocs';
import { useCommandPaletteStore } from './commandPaletteStore';
import { getAllThemes } from '../../core/theme/themes';
import { reopenLastClosedTab } from '../session/reopenClosedTab';
import { exportHtmlForTab, exportMarkdownPdfForTab, exportNoteArchiveForTab } from '../export/markdownExportActions';
import { rankByQuery } from './paletteMatching';
import { loadRecentCommandIds, pushRecentCommandId } from './paletteRecents';

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: typeof FileText;
  keywords: string;
  /** 右侧展示的快捷键（仅提示，不参与匹配） */
  shortcut?: string;
  /** 动作类条目参与「最近使用」记忆 */
  source?: 'action';
  run: () => void | Promise<void>;
}

/** 在当前活动文档里打开查找/替换（与 Ctrl+F / Ctrl+H 行为一致） */
function openInDocumentSearch(mode: 'search' | 'replace'): void {
  const currentTab = useWindowStore.getState().activeTab();
  if (!currentTab) return;
  const capabilities = getEditorCapabilities(currentTab.key);
  // 画板/思维导图/表格等无文本搜索能力的编辑器不打开搜索栏
  if (!capabilities?.search) return;
  const selected = capabilities.getSelectedText();
  useSearchStore.getState().openSearch(selected.trim() ? selected : undefined, mode);
}

/** 空查询时展示的固定动作 */
function buildActions(): PaletteItem[] {
  const setThemeMode = useSettingsStore.getState().setThemeMode;
  return [
    { id: 'new-markdown', group: '新建', title: '新建 Markdown 文档', icon: FilePlus2, keywords: '新建 markdown 文档 create', source: 'action', run: newMarkdown },
    { id: 'new-from-template', group: '新建', title: '从模板新建笔记', subtitle: '使用 模板/ 目录下的 md 模板', icon: FileText, keywords: '模板 模板新建 template 新建', source: 'action', run: () => useTemplatePickerStore.getState().setOpen(true) },
    { id: 'new-journal-today', group: '新建', title: '写今天的日记', subtitle: '在 日记/ 目录创建或打开今天的日记', icon: NotebookPen, keywords: '日记 journal 今日日记 daily', source: 'action', run: async () => { await openJournal(toDateKey(new Date())); } },
    { id: 'new-text', group: '新建', title: '新建纯文本文档', icon: FilePlus2, keywords: '新建 文本 txt', source: 'action', run: newText },
    { id: 'new-board', group: '新建', title: '新建画板', icon: FilePlus2, keywords: '新建 画板 白板 excalidraw', source: 'action', run: newBoard },
    { id: 'new-mindmap', group: '新建', title: '新建思维导图', icon: FilePlus2, keywords: '新建 脑图 思维导图', source: 'action', run: newMindmap },
    { id: 'open-file', group: '打开', title: '打开文件…', icon: FolderOpen, keywords: '打开 文件 选择', source: 'action', run: openFileDialog },
    { id: 'open-folder', group: '打开', title: '打开文件夹…', icon: FolderOpen, keywords: '打开 文件夹 目录', source: 'action', run: openFolderDialog },

    {
      id: 'save-active',
      group: '文档',
      title: '保存当前文档',
      icon: Save,
      keywords: '保存 save 写盘',
      shortcut: 'Ctrl+S',
      source: 'action',
      run: () => {
        const cur = useWindowStore.getState().activeKey;
        if (cur) void saveDocument(cur);
      },
    },
    {
      id: 'close-tab',
      group: '文档',
      title: '关闭当前标签页',
      icon: X,
      keywords: '关闭 标签 tab close',
      shortcut: 'Ctrl+W',
      source: 'action',
      run: () => {
        const cur = useWindowStore.getState().activeKey;
        if (cur) useWindowStore.getState().requestCloseTab(cur);
      },
    },
{
      id: 'reopen-closed',
      group: '文档',
      title: '重开最近关闭的标签页',
      icon: History,
      keywords: '重开 恢复 关闭 tab reopen restore',
      shortcut: 'Ctrl+Shift+T',
      source: 'action',
      run: () => {
        void reopenLastClosedTab();
      },
    },
    {
      id: 'toggle-md-mode',
      group: '文档',
      title: '切换 Markdown 可视化 / 源码',
      icon: ArrowLeftRight,
      keywords: '切换 视图 模式 源码 可视化 source visual',
      shortcut: 'Ctrl+/',
      source: 'action',
      run: () => {
        const cur = useWindowStore.getState().activeKey;
        if (cur) emit('toggle-md-view-mode', { key: cur });
      },
    },
{
      id: 'insert-toc',
      group: '文档',
      title: '插入目录（按标题生成）',
      icon: ListTree,
      keywords: '目录 toc 大纲 插入 锚点',
      source: 'action',
      run: () => {
        const tab = useWindowStore.getState().activeTab();
        if (!tab || tab.kind !== 'markdown') {
          showToast('仅 Markdown 文档支持插入目录', 'info');
          return;
        }
        const count = insertTableOfContents(tab.key);
        if (count === 0) {
          showToast('未找到 1~4 级标题，或编辑器尚未就绪', 'info');
        } else {
          showToast(`已插入目录（${count} 个标题）`, 'success');
        }
      },
    },
    {
      id: 'toggle-focus-mode',
      group: '文档',
      title: '切换专注写作模式',
      icon: Focus,
      keywords: '专注 focus 沉浸 写作 全屏',
      shortcut: 'F10',
      source: 'action',
      run: () => {
        const state = useLayoutStore.getState();
        state.setFocusMode(!state.focusMode);
      },
    },
    {
      id: 'toggle-typewriter',
      group: '文档',
      title: '切换打字机滚动（专注模式）',
      icon: MoveVertical,
      keywords: '打字机 typewriter 光标 居中 滚动',
      source: 'action',
      run: () => {
        const state = useLayoutStore.getState();
        state.setTypewriterMode(!state.typewriterMode);
        if (!state.focusMode) state.setFocusMode(true);
      },
    },
    {
      id: 'shortcut-cheatsheet',
      group: '设置',
      title: '快捷键速查',
      icon: Keyboard,
      keywords: '快捷键 速查 帮助 键盘 shortcut help',
      shortcut: 'F1',
      source: 'action',
      run: () => useShortcutCheatSheetStore.getState().setOpen(true),
    },
    {
      id: 'doc-properties',
      group: '文档',
      title: '文档属性',
      icon: Info,
      keywords: '属性 信息 统计 字数 编码 properties info',
      source: 'action',
      run: () => useDocumentPropertiesStore.getState().setOpen(true),
    },
    {
      id: 'attachments',
      group: '设置',
      title: '附件占用与清理',
      icon: HardDrive,
      keywords: '附件 图片 占用 清理 孤儿 orphan storage',
      source: 'action',
      run: () => useAttachmentManagerStore.getState().setOpen(true),
    },
    {
      id: 'workspace-health',
      group: '设置',
      title: '工作区健康检查',
      icon: HardDrive,
      keywords: '健康 检查 断链 重复 空文件 损坏 json 超长 超大 health',
      source: 'action',
      run: () => useHealthCheckStore.getState().setOpen(true),
    },
    {
      id: 'export-archive',
      group: '文档',
      title: '导出当前文档（Markdown 包）',
      icon: Download,
      keywords: '导出 打包 markdown zip archive export',
      source: 'action',
      run: () => {
        const tab = useWindowStore.getState().activeTab();
        if (tab?.kind === 'markdown') void exportNoteArchiveForTab(tab);
      },
    },
    {
      id: 'export-pdf',
      group: '文档',
      title: '导出当前文档为 PDF',
      icon: FileDown,
      keywords: '导出 pdf 打印 print',
      source: 'action',
      run: () => {
        const tab = useWindowStore.getState().activeTab();
        if (tab?.kind === 'markdown') void exportMarkdownPdfForTab(tab);
      },
    },
    {
      id: 'export-html',
      group: '文档',
      title: '导出当前文档为 HTML',
      icon: FileCode2,
      keywords: '导出 html 网页 单文件 share',
      source: 'action',
      run: () => {
        const tab = useWindowStore.getState().activeTab();
        if (tab?.kind === 'markdown') void exportHtmlForTab(tab);
      },
    },
    {
      id: 'find-in-doc',
      group: '文档',
      title: '在当前文档中查找',
      icon: Search,
      keywords: '查找 搜索 find search',
      shortcut: 'Ctrl+F',
      source: 'action',
      run: () => openInDocumentSearch('search'),
    },
    {
      id: 'replace-in-doc',
      group: '文档',
      title: '在当前文档中替换',
      icon: Search,
      keywords: '替换 replace 批量',
      shortcut: 'Ctrl+H',
      source: 'action',
      run: () => openInDocumentSearch('replace'),
    },

    ...getAllThemes().map((meta) => ({
      id: `theme-${meta.id}`,
      group: '主题',
      title: `切换主题：${meta.displayName}`,
      subtitle: meta.description ?? undefined,
      icon: Palette,
      keywords: `主题 配色 ${meta.displayName} ${meta.id} theme`,
      source: 'action' as const,
      run: () => {
        void setThemeMode(meta.id);
      },
    })),
    { id: 'open-settings', group: '设置', title: '打开设置', icon: Settings, keywords: '设置 偏好 外观', source: 'action', run: () => useLayoutStore.getState().setSettingsModalVisible(true) },
    { id: 'open-local-search', group: '设置', title: '打开本地文件搜索', subtitle: '在索引目录中按名称检索', icon: Search, keywords: '搜索 文件 全盘 索引', shortcut: 'Ctrl+Shift+F', source: 'action', run: () => useLocalSearchStore.getState().setOpen(true) },
    { id: 'open-smart-folders', group: '组织', title: '智能文件夹', subtitle: '已保存的搜索：一键重放查询与过滤', icon: FolderSearch, keywords: '智能文件夹 保存 搜索 过滤 smart folder', source: 'action', run: () => useSmartFoldersStore.getState().setOpen(true) },
    { id: 'open-tags', group: '组织', title: '管理标签', subtitle: '给文档打标签、整理标签', icon: Tag, keywords: '标签 tag 管理', source: 'action', run: () => useTagsStore.getState().setManagerOpen(true) },
    { id: 'browse-tags', group: '组织', title: '按标签浏览文档', subtitle: '按标签聚合、点击即打开', icon: Tag, keywords: '标签 tag 浏览 文档', source: 'action', run: () => useTagsStore.getState().setBrowseOpen(true) },
    { id: 'open-tasks', group: '组织', title: '打开任务中心', icon: CheckSquare, keywords: '任务 待办 todo 清单', source: 'action', run: () => useTasksStore.getState().setPanelOpen(true) },
    { id: 'open-calendar', group: '组织', title: '打开日历', subtitle: '月历：任务到期与日记', icon: CalendarDays, keywords: '日历 日程 月历 日记 calendar', source: 'action', run: () => useCalendarStore.getState().setOpen(true) },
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
  const [recentCommandIds, setRecentCommandIds] = useState<string[]>([]);
  // 已打开的标签页：供面板直接跳转（含未命名草稿）
  const openTabs = useWindowStore((s) => s.tabs);

  // 打开时聚焦输入框、清空查询、读取最近使用
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setDocs([]);
    setActiveIndex(0);
    setRecentCommandIds(loadRecentCommandIds());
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

    // 已打开标签页（本地状态，支持名称/路径/拼音）
    const tabItems: PaletteItem[] = openTabs.map((tab) => ({
      id: `tab-${tab.key}`,
      group: '已打开',
      title: tab.displayName,
      subtitle: tab.isDirty ? `未保存 · ${tab.path ?? '未命名'}` : (tab.path ?? '未命名'),
      icon: FileText,
      keywords: `${tab.displayName} ${tab.path ?? ''} 标签页 tab`,
      run: () => {
        const state = useWindowStore.getState();
        state.activateTab(tab.key);
        // 预览态标签被主动选中后转为常驻
        if (tab.isPreview) state.setTabPreview(tab.key, false);
      },
    }));

    if (!text) {
      // 最近使用：仅动作类命令，按 id 还原成条目
      const byId = new Map(actions.map((item) => [item.id, item]));
      const recentCommands: PaletteItem[] = recentCommandIds
        .map((id) => byId.get(id))
        .filter((item): item is PaletteItem => Boolean(item))
        .map((item) => ({ ...item, id: `recentcmd-${item.id}`, group: '最近使用' }));
      const recentIds = new Set(recentCommandIds);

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

      const restActions = actions.filter((item) => !recentIds.has(item.id));
      return [...recentCommands, ...tabItems.slice(0, 8), ...recentItems, ...restActions];
    }

    // 已打开标签页：按匹配分排序，排在文档与命令之前（它们最可能是当前目标）
    const rankedTabs = rankByQuery(tabItems, text).map((entry) => entry.item);
    // 命令：按匹配分排序（字面 > 关键词 > 拼音首字母 > 拼音全拼）
    const rankedActions = rankByQuery(actions, text).map((entry) => entry.item);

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

    return [...rankedTabs, ...docItems, ...rankedActions];
  }, [query, actions, docs, recentDocs, recentCommandIds, openTabs]);

  useEffect(() => {
    if (activeIndex >= items.length) setActiveIndex(Math.max(0, items.length - 1));
  }, [items.length, activeIndex]);

  const execute = (index: number) => {
    const item = items[index];
    if (!item) return;
    setOpen(false);
    if (item.source === 'action') {
      // 最近使用统一记录原始命令 id（渲染用的 recentcmd-* 只是展示副本）
      pushRecentCommandId(item.id.replace(/^recentcmd-/, ''));
    }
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
            placeholder="搜索文档、执行命令（支持拼音首字母）…"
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
                {item.shortcut && (
                  <span
                    style={{
                      fontSize: 10,
                      padding: '1px 5px',
                      borderRadius: 4,
                      border: '1px solid var(--editor-border)',
                      color: 'var(--editor-text-muted)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.shortcut}
                  </span>
                )}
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
          <span style={{ marginLeft: 'auto' }}>支持 dksz / 全拼 / 中文</span>
        </div>
      </div>
    </div>
  );
}