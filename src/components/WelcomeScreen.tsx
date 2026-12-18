// NoteBoard WelcomeScreen
// 无 tab 时的欢迎页：直接展示的新建格式卡片 + 更多格式展开（布局由设置「全局 → 新建入口」配置）
// 详见 docs/07-UI布局与交互规范.md §11

import React, { useEffect, useState } from 'react';
import {
  FolderOpen,
  FileSearch,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Archive,
  Star,
  FolderSync,
  Clock,
  LayoutDashboard,
} from 'lucide-react';
import { useSyncStore } from '../stores/syncStore';
import { useTasksStore } from '../features/tasks/tasksStore';
import { useCalendarStore } from '../features/calendar/calendarStore';
import { formatShortcut } from '../core/shortcuts';
import { getCreateFormat, type CreateFormatId } from '../features/welcome/createFormats';
import { useCreateFormats } from '../features/welcome/useCreateFormats';
import { useLayoutStore } from '../stores/layoutStore';
import { Tooltip } from './Tooltip';
import { CodeBadge } from './CodeBadge';
import { openDocument } from '../features/editor-code/orchestration/openDocument';
import { loadRecentDocs, type RecentDoc } from '../features/recent/recentDocs';
import { getStreakDays, getTodayChars } from '../features/stats/writingStats';
import { DashboardWidgets } from '../features/dashboard/DashboardWidgets';

interface WelcomeScreenProps {
  onOpenFile?: () => void;
  onOpenFolder?: () => void;
  onOpenStaging?: () => void;
  onOpenFavorites?: () => void;
  onNewMarkdown?: () => void;
  onNewText?: () => void;
  onNewMindmap?: () => void;
  onTextDiff?: () => void;
  onNewBoard?: () => void;
  onNewDrawio?: () => void;
  onNewBitable?: () => void;
  onNewMermaid?: () => void;
  onNewPlantUml?: () => void;
  onNewInfographic?: () => void;
  onNewJson?: () => void;
  onNewSql?: () => void;
  /** 打开多端同步文件夹（设置了同步文件夹时显示入口） */
  onOpenSyncFolder?: () => void;
}

// 卡片内名称居左、徽标靠右同处一行：固定一行高度并允许换行、裁掉第二行，
// 空间不足时徽标整体换到被裁掉的第二行而隐藏，不会被挤成「.」，名称优先完整显示
const LABEL_ROW_STYLE: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  columnGap: 12,
  height: 18,
  overflow: 'hidden',
};

// 名称：单独占满一行时仍超宽则省略号截断
const LABEL_TEXT_STYLE: React.CSSProperties = {
  minWidth: 0,
  maxWidth: '100%',
  fontWeight: 500,
  lineHeight: '18px',
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
  overflow: 'hidden',
};

export function WelcomeScreen({
  onOpenFile,
  onOpenFolder,
  onOpenStaging,
  onOpenFavorites,
  onNewMarkdown,
  onNewText,
  onNewMindmap,
  onTextDiff,
  onNewBoard,
  onNewDrawio,
  onNewBitable,
  onNewMermaid,
  onNewPlantUml,
  onNewInfographic,
  onNewJson,
  onNewSql,
  onOpenSyncFolder,
}: WelcomeScreenProps) {
  const [showMoreFormats, setShowMoreFormats] = useState(false);
  // 极窄模式：新建卡片改为图标在上的紧凑三列，描述移入 Tooltip，打开类卡片隐藏快捷键徽标
  const compact = useLayoutStore((s) => s.compactMode);
  // 设置了同步文件夹时显示入口
  const syncRoot = useSyncStore((s) => s.config?.sync.rootDir?.trim() || null);

  // 仅展示新建入口不代表用户要打开编辑器；实际新建/打开动作仍会与读文件并行预取目标内核。

  // 新建格式布局与「+」菜单共用一份设置：直接展示的排入核心卡片网格，其余收进「更多格式」
  const createFormats = useCreateFormats();
  const createHandlers: Record<CreateFormatId, (() => void) | undefined> = {
    markdown: onNewMarkdown,
    text: onNewText,
    bitable: onNewBitable,
    board: onNewBoard,
    mindmap: onNewMindmap,
    textdiff: onTextDiff,
    drawio: onNewDrawio,
    infographic: onNewInfographic,
    mermaid: onNewMermaid,
    plantuml: onNewPlantUml,
    json: onNewJson,
    sql: onNewSql,
  };
  const toCreateAction = (id: CreateFormatId) => {
    const meta = getCreateFormat(id);
    return {
      id,
      icon: meta.icon,
      name: meta.name,
      ext: meta.ext,
      desc: meta.desc,
      color: `color-mix(in srgb, ${meta.color} var(--format-icon-mix, 78%), var(--editor-text))`,
      onClick: createHandlers[id],
    };
  };

  // 常用新建操作列表（直接展示的格式，排入 3 列网格）
  const primaryCreateActions = createFormats.primary.map(toCreateAction);

  // 最近文档：欢迎页顶部快速继续上次的工作（读取 Rust 侧最近记录）
  const [recent, setRecent] = useState<RecentDoc[]>([]);
  // 写作统计：今日净新增字数与连续天数（只在本机累计）
  const [writing, setWriting] = useState<{ chars: number; streak: number }>({ chars: 0, streak: 0 });
  useEffect(() => {
void loadRecentDocs(12).then(setRecent);
  }, []);

  useEffect(() => {
    setWriting({ chars: getTodayChars(), streak: getStreakDays() });
  }, []);

  // 打开与常用操作列表（4 个操作，2x2 网格）
  // 颜色全部从主题变量派生：切换主题时这一屏会跟着变，不再写死色值
  const mix = (token: string, percent: number) =>
    `color-mix(in srgb, var(${token}) ${percent}%, var(--editor-surface))`;
  const openActions = [
    {
      icon: FileSearch,
      label: '打开文件',
      shortcut: 'Ctrl+O',
      color: 'var(--accent-strong)',
      bg: mix('--accent-strong', 6),
      border: mix('--accent-strong', 18),
      hoverBg: mix('--accent-strong', 11),
      hoverBorder: mix('--accent-strong', 42),
      iconBg: mix('--accent-strong', 11),
      badgeTint: 'var(--accent-strong)',
      onClick: onOpenFile,
    },
    {
      icon: FolderOpen,
      label: '打开文件夹',
      shortcut: 'Ctrl+Shift+O',
      color: 'var(--primary-600)',
      bg: mix('--primary-600', 6),
      border: mix('--primary-600', 18),
      hoverBg: mix('--primary-600', 11),
      hoverBorder: mix('--primary-600', 42),
      iconBg: mix('--primary-600', 11),
      badgeTint: 'var(--primary-600)',
      onClick: onOpenFolder,
    },
    {
      icon: Star,
      iconFill: 'var(--warning-500)',
      label: '打开收藏夹',
      shortcut: '',
      color: 'var(--warning-500)',
      bg: mix('--warning-500', 6),
      border: mix('--warning-500', 18),
      hoverBg: mix('--warning-500', 11),
      hoverBorder: mix('--warning-500', 42),
      iconBg: mix('--warning-500', 11),
      badgeTint: 'var(--warning-500)',
      onClick: onOpenFavorites,
    },
    {
      icon: Archive,
      label: '打开暂存区',
      shortcut: '',
      color: 'var(--accent-600)',
      bg: mix('--accent-600', 6),
      border: mix('--accent-600', 18),
      hoverBg: mix('--accent-600', 11),
      hoverBorder: mix('--accent-600', 42),
      iconBg: mix('--accent-600', 11),
      badgeTint: 'var(--accent-600)',
      onClick: onOpenStaging,
    },
  ];

  // 更多格式列表（收进「更多」的格式）
  const moreFormats = createFormats.more.map(toCreateAction);

  return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          // 顶部留出标题栏（拖动条 + 主行）的高度 + 间距，整体下移，避免顶部被菜单栏遮挡
          paddingTop: 56,
          paddingLeft: compact ? 14 : 24,
          paddingRight: compact ? 14 : 24,
          paddingBottom: 32,
          boxSizing: 'border-box',
          background: 'var(--editor-bg)',
          color: 'var(--editor-text)',
          fontFamily: 'var(--content-font-family)',
          overflowY: 'auto',
        }}
      >
      {/* 顶部 Logo 与名称 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: compact ? 8 : 12,
          marginBottom: compact ? 18 : 26,
        }}
      >
        <img
          src="/logo.ico"
          alt="NoteBoard"
          width={compact ? 44 : 64}
          height={compact ? 44 : 64}
          style={{ filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.12))' }}
        />
        <h1
          style={{
            fontSize: compact ? 20 : 26,
            fontWeight: 600,
            color: 'var(--editor-heading)',
            margin: 0,
            letterSpacing: '-0.02em',
          }}
        >
          NoteBoard
        </h1>
      </div>

      {/* 第一部分：常用新建核心卡片区（3 列网格；全部收进更多时不渲染） */}
      {primaryCreateActions.length > 0 && (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: compact ? 8 : 12,
          width: '100%',
          maxWidth: 840,
        }}
      >
        {primaryCreateActions.map((action) => (
          <Tooltip key={action.id} content={action.desc} disabled={!compact} side="bottom" sideOffset={6}>
          <button
            type="button"
            className="nb-btn-card"
            onClick={action.onClick ?? (() => {})}
            style={{
              display: 'flex',
              flexDirection: compact ? 'column' : 'row',
              alignItems: 'center',
              gap: compact ? 6 : 12,
              padding: compact ? '10px 6px 8px' : '10px 14px',
              // 去掉描述后保持原有卡片高度
              minHeight: compact ? undefined : 57,
              minWidth: 0,
              border: '1px solid var(--control-border)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--editor-surface)',
              cursor: 'pointer',
              fontSize: 13,
              color: 'var(--editor-text)',
              boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.04))',
              transition: 'all var(--transition-fast, 150ms ease)',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'var(--toolbar-hover)';
              e.currentTarget.style.borderColor = 'var(--editor-border-focus)';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'var(--editor-surface)';
              e.currentTarget.style.borderColor = 'var(--control-border)';
              e.currentTarget.style.transform = 'translateY(0)';
            }}
            onMouseDown={(e) => {
              e.currentTarget.style.transform = 'scale(0.98)';
            }}
            onMouseUp={(e) => {
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
          >
            {/* 图标容器 */}
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--editor-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <action.icon size={18} color={action.color} />
            </div>
            {/* 名称 + 扩展名徽标（极窄模式只保留居中名称） */}
            <div style={compact ? { ...LABEL_ROW_STYLE, flex: 'none', width: '100%', justifyContent: 'center' } : LABEL_ROW_STYLE}>
              <span style={compact ? { ...LABEL_TEXT_STYLE, fontSize: 12 } : LABEL_TEXT_STYLE}>{action.name}</span>
              {action.ext && !compact && <CodeBadge>{action.ext}</CodeBadge>}
            </div>
          </button>
          </Tooltip>
        ))}
      </div>
      )}

      {/* 最近文档：打开过的文档，点击即可继续 */}
      {/* 今日写作统计：只在本机有记录时显示 */}
      {writing.chars > 0 && (
        <div
          style={{
            width: '100%',
            maxWidth: 840,
            marginTop: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: 'var(--editor-text-muted)',
          }}
        >
          <Sparkles size={13} color="var(--accent-strong)" />
          <span>
            今日写作 {writing.chars.toLocaleString()} 字
            {writing.streak > 1 && <> · 已连续 {writing.streak} 天</>}
          </span>
        </div>
      )}

      {recent.length > 0 && (
        <div
          style={{
            width: '100%',
            maxWidth: 840,
            marginTop: primaryCreateActions.length > 0 ? 12 : 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <Clock size={14} color="var(--editor-text-muted)" />
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>最近文档</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 6 }}>
            {recent.slice(0, 8).map((doc) => (
              <Tooltip key={doc.path} content={doc.dir || '根目录'} side="top" sideOffset={4}>
                <button
                  type="button"
                  onClick={() => void openDocument(doc.path)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 10px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--editor-border)',
                    background: 'var(--editor-surface)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <FileSearch size={13} color="var(--editor-text-muted)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: 'var(--editor-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {doc.name}
                  </span>
                </button>
              </Tooltip>
            ))}
          </div>
        </div>
      )}

      {/* 仪表盘：按设置配置的 widget，按内容差异化布局 */}
      {(() => {
        const openTasks = () => useTasksStore.getState().setPanelOpen(true);
        const openCalendar = () => useCalendarStore.getState().setOpen(true);
        return (
          <div
            style={{
              width: '100%',
              maxWidth: 880,
              marginTop: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <LayoutDashboard size={14} color="var(--accent-strong)" />
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--editor-text-secondary)' }}>仪表盘</span>
              <button type="button" className="nb-btn nb-btn-soft" onClick={openCalendar} style={{ fontSize: 11, marginLeft: 'auto' }}>
                打开日历
              </button>
            </div>
            <DashboardWidgets onOpenTasks={openTasks} onOpenCalendar={openCalendar} />
          </div>
        );
      })()}

      {/* 第二部分：横在中间的“更多格式”折叠通栏按钮（没有收进更多的格式时不渲染） */}
      {moreFormats.length > 0 && (
      <div
        style={{
          width: '100%',
          maxWidth: 840,
          marginTop: primaryCreateActions.length > 0 ? 12 : 0,
        }}
      >
        <button
          type="button"
          onClick={() => setShowMoreFormats((prev) => !prev)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '8px 16px',
            border: showMoreFormats ? '1px solid var(--editor-border-focus)' : '1px solid var(--editor-border)',
            borderRadius: 'var(--radius-md)',
            background: showMoreFormats ? 'var(--toolbar-hover)' : 'var(--editor-surface)',
            cursor: 'pointer',
            fontSize: 12,
            color: 'var(--editor-text)',
            transition: 'all var(--transition-fast, 150ms ease)',
            boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.03))',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'var(--toolbar-hover)';
            e.currentTarget.style.borderColor = 'var(--editor-border-focus)';
            e.currentTarget.style.transform = 'translateY(-0.5px)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = showMoreFormats ? 'var(--toolbar-hover)' : 'var(--editor-surface)';
            e.currentTarget.style.borderColor = showMoreFormats ? 'var(--editor-border-focus)' : 'var(--editor-border)';
            e.currentTarget.style.transform = 'translateY(0)';
          }}
          onMouseDown={(e) => {
            e.currentTarget.style.transform = 'scale(0.99)';
          }}
          onMouseUp={(e) => {
            e.currentTarget.style.transform = 'scale(1)';
          }}
        >
          <Sparkles size={14} color="var(--editor-accent, #3b82f6)" />
          <span style={{ fontWeight: 500 }}>
            {showMoreFormats ? '收起更多格式' : '更多格式新建'}
          </span>
          {showMoreFormats ? (
            <ChevronUp size={14} color="var(--editor-text-muted)" />
          ) : (
            <ChevronDown size={14} color="var(--editor-text-muted)" />
          )}
        </button>
      </div>
      )}

      {/* 第三部分：展开的更多格式卡片区（3 列网格） */}
      {showMoreFormats && moreFormats.length > 0 && (
        <div
          style={{
            marginTop: 10,
            width: '100%',
            maxWidth: 840,
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: compact ? 6 : 10,
            padding: compact ? 8 : 12,
            background: 'var(--editor-surface)',
            border: '1px solid var(--editor-border)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-sm)',
            boxSizing: 'border-box',
          }}
        >
          {moreFormats.map((fmt) => (
            <Tooltip key={fmt.id} content={fmt.desc} disabled={!compact} side="bottom" sideOffset={6}>
            <button
              type="button"
              onClick={fmt.onClick ?? (() => {})}
              style={{
                display: 'flex',
                flexDirection: compact ? 'column' : 'row',
                alignItems: 'center',
                gap: compact ? 4 : 10,
                padding: compact ? '8px 4px 6px' : '8px 12px',
                // 去掉描述后保持原有卡片高度
                minHeight: compact ? undefined : 52,
                minWidth: 0,
                border: '1px solid var(--control-border)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--editor-bg)',
                cursor: 'pointer',
                fontSize: 12,
                color: 'var(--editor-text)',
                textAlign: 'left',
                transition: 'all var(--transition-fast, 150ms ease)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--toolbar-hover)';
                e.currentTarget.style.borderColor = 'var(--editor-border-focus)';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'var(--editor-bg)';
                e.currentTarget.style.borderColor = 'var(--control-border)';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
              onMouseDown={(e) => {
                e.currentTarget.style.transform = 'scale(0.98)';
              }}
              onMouseUp={(e) => {
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
            >
              <fmt.icon size={16} color={fmt.color} style={{ flexShrink: 0 }} />
              {/* 名称 + 扩展名徽标（极窄模式只保留居中名称） */}
              <div style={compact ? { ...LABEL_ROW_STYLE, flex: 'none', width: '100%', justifyContent: 'center' } : LABEL_ROW_STYLE}>
                <span style={LABEL_TEXT_STYLE}>{fmt.name}</span>
                {fmt.ext && !compact && <CodeBadge>{fmt.ext}</CodeBadge>}
              </div>
            </button>
            </Tooltip>
          ))}
        </div>
      )}

      {/* 第四部分：打开与常用操作区（2x2 网格，整齐 2 行 2 列，专属微色调背景） */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: compact ? 8 : 12,
          width: '100%',
          maxWidth: 840,
          marginTop: compact ? 8 : 12,
        }}
      >
        {openActions.map((action, i) => (
          <button
            key={i}
            type="button"
            className="nb-btn-card"
            onClick={action.onClick ?? (() => {})}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: compact ? 8 : 12,
              padding: compact ? '8px 10px' : '10px 14px',
              // 去掉描述后保持原有卡片高度
              minHeight: compact ? undefined : 57,
              minWidth: 0,
              border: `1px solid ${action.border}`,
              borderRadius: 'var(--radius-md)',
              background: action.bg,
              cursor: 'pointer',
              fontSize: 13,
              color: 'var(--editor-text)',
              boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.03))',
              transition: 'all var(--transition-fast, 150ms ease)',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = action.hoverBg;
              e.currentTarget.style.borderColor = action.hoverBorder;
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = action.bg;
              e.currentTarget.style.borderColor = action.border;
              e.currentTarget.style.transform = 'translateY(0)';
            }}
            onMouseDown={(e) => {
              e.currentTarget.style.transform = 'scale(0.98)';
            }}
            onMouseUp={(e) => {
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
          >
            {/* 图标容器（带主题协调的轻底色） */}
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-sm)',
                background: action.iconBg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <action.icon
                size={18}
                color={action.color}
                fill={action.iconFill || 'none'}
              />
            </div>
            {/* 标题 + 靠右的快捷键徽标（放不下时徽标隐藏，标题优先完整） */}
            <div style={LABEL_ROW_STYLE}>
              <span style={LABEL_TEXT_STYLE}>{action.label}</span>
              {action.shortcut && !compact ? (
                <CodeBadge color={action.badgeTint}>{formatShortcut(action.shortcut)}</CodeBadge>
              ) : null}
            </div>
          </button>
        ))}

        {/* 设置了同步文件夹时显示：横跨两列 */}
        {syncRoot && onOpenSyncFolder ? (
          <button
            type="button"
            className="nb-btn-card"
            onClick={onOpenSyncFolder}
            style={{
              gridColumn: '1 / -1',
              display: 'flex',
              alignItems: 'center',
              gap: compact ? 8 : 12,
              padding: compact ? '8px 10px' : '10px 14px',
              // 去掉描述后保持原有卡片高度
              minHeight: compact ? undefined : 57,
              minWidth: 0,
              border: '1px solid rgba(14, 165, 233, 0.18)',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(14, 165, 233, 0.05)',
              cursor: 'pointer',
              fontSize: 13,
              color: 'var(--editor-text)',
              boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.03))',
              transition: 'all var(--transition-fast, 150ms ease)',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(14, 165, 233, 0.10)';
              e.currentTarget.style.borderColor = 'rgba(14, 165, 233, 0.38)';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(14, 165, 233, 0.05)';
              e.currentTarget.style.borderColor = 'rgba(14, 165, 233, 0.18)';
              e.currentTarget.style.transform = 'translateY(0)';
            }}
            onMouseDown={(e) => {
              e.currentTarget.style.transform = 'scale(0.99)';
            }}
            onMouseUp={(e) => {
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(14, 165, 233, 0.10)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <FolderSync size={18} color="#0ea5e9" />
            </div>
            <div style={{ flex: 1, minWidth: 0, fontWeight: 500, lineHeight: 1.3, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
              打开同步文件夹
            </div>
          </button>
        ) : null}
      </div>
    </div>
  );
}

