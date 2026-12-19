// NoteBoard WelcomeScreen
// 无 tab 时的欢迎页：直接展示的新建格式卡片 + 更多格式展开（布局由设置「全局 → 新建入口」配置）
// 详见 docs/07-UI布局与交互规范.md §11

import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles, FolderSync, LayoutDashboard } from 'lucide-react';
import { useSyncStore } from '../stores/syncStore';
import { useTasksStore } from '../features/tasks/tasksStore';
import { useCalendarStore } from '../features/calendar/calendarStore';
import { getCreateFormat, type CreateFormatId } from '../features/welcome/createFormats';
import { useCreateFormats } from '../features/welcome/useCreateFormats';
import { useLayoutStore } from '../stores/layoutStore';
import { Tooltip } from './Tooltip';
import { CodeBadge } from './CodeBadge';
import { getStreakDays, getTodayChars } from '../features/stats/writingStats';
import { DashboardWidgets } from '../features/dashboard/DashboardWidgets';

const HOME_MAX_WIDTH = 880;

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

  // 写作统计：今日净新增字数与连续天数（只在本机累计）
  const [writing, setWriting] = useState<{ chars: number; streak: number }>({ chars: 0, streak: 0 });
  useEffect(() => {
    setWriting({ chars: getTodayChars(), streak: getStreakDays() });
  }, []);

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
          maxWidth: HOME_MAX_WIDTH,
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

      {/* 第二部分：横在中间的“更多格式”折叠通栏按钮（没有收进更多的格式时不渲染） */}
      {moreFormats.length > 0 && (
      <div
        style={{
          width: '100%',
          maxWidth: HOME_MAX_WIDTH,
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
            maxWidth: HOME_MAX_WIDTH,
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

      {/* 仪表盘：统一网格 + 专属配色（靛蓝 / 青蓝，与主题表面混合自适应） */}
      {(() => {
        const openTasks = () => useTasksStore.getState().setPanelOpen(true);
        const openCalendar = () => useCalendarStore.getState().setOpen(true);
        return (
          <div
            style={
              {
                width: '100%',
                maxWidth: HOME_MAX_WIDTH,
                marginTop: 16,
                padding: compact ? 10 : 14,
                boxSizing: 'border-box',
                borderRadius: 'calc(var(--radius-md) + 4px)',
                border: '1px solid color-mix(in srgb, #6366f1 22%, var(--editor-border))',
                background:
                  'linear-gradient(135deg, color-mix(in srgb, #6366f1 6%, var(--editor-bg)), color-mix(in srgb, #0ea5e9 4%, var(--editor-bg)))',
                boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(15, 16, 18, 0.05))',
                '--dash-accent': 'color-mix(in srgb, #6366f1 80%, var(--editor-text))',
                '--dash-accent-2': 'color-mix(in srgb, #0ea5e9 82%, var(--editor-text))',
                '--dash-border': 'color-mix(in srgb, #6366f1 18%, var(--editor-border))',
                '--dash-surface': 'color-mix(in srgb, #6366f1 3%, var(--editor-surface))',
                '--dash-stat-bg': 'color-mix(in srgb, #6366f1 6%, var(--editor-bg))',
              } as React.CSSProperties
            }
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 10,
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  background: 'linear-gradient(135deg, #6366f1, #0ea5e9)',
                  boxShadow: '0 6px 14px -6px color-mix(in srgb, #6366f1 65%, transparent)',
                }}
              >
                <LayoutDashboard size={16} />
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--editor-text)', letterSpacing: '0.01em' }}>仪表盘</span>
                <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>今日状态、写作与知识入口</span>
              </div>
              <span
                style={{
                  marginLeft: 'auto',
                  fontSize: 10,
                  color: 'var(--editor-text-muted)',
                  padding: '2px 10px',
                  borderRadius: 999,
                  border: '1px solid var(--dash-border, var(--editor-border))',
                  background: 'var(--dash-stat-bg, var(--editor-bg))',
                  whiteSpace: 'nowrap',
                }}
              >
                个性化布局
              </span>
            </div>
            <DashboardWidgets onOpenTasks={openTasks} onOpenCalendar={openCalendar} />
          </div>
        );
      })()}

      {/* 今日写作统计：只在本机有记录时显示 */}
      {writing.chars > 0 && (
        <div
          style={{
            width: '100%',
            maxWidth: HOME_MAX_WIDTH,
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

      {/* 打开同步文件夹（设置了同步文件夹时显示） */}
      {syncRoot && onOpenSyncFolder && (
        <button
          type="button"
          className="nb-btn-card"
          onClick={onOpenSyncFolder}
          style={{
            width: '100%',
            maxWidth: HOME_MAX_WIDTH,
            marginTop: 12,
            display: 'flex',
            alignItems: 'center',
            gap: compact ? 8 : 12,
            padding: compact ? '8px 10px' : '10px 14px',
            minWidth: 0,
            border: '1px solid color-mix(in srgb, #0ea5e9 22%, var(--editor-border))',
            borderRadius: 'var(--radius-md)',
            background: 'color-mix(in srgb, #0ea5e9 5%, var(--editor-surface))',
            cursor: 'pointer',
            fontSize: 13,
            color: 'var(--editor-text)',
            boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0, 0, 0, 0.03))',
            transition: 'all var(--transition-fast, 150ms ease)',
            textAlign: 'left',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'color-mix(in srgb, #0ea5e9 10%, var(--editor-surface))';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'color-mix(in srgb, #0ea5e9 5%, var(--editor-surface))';
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 'var(--radius-sm)',
              background: 'color-mix(in srgb, #0ea5e9 12%, var(--editor-surface))',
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
      )}
    </div>
  );
}

