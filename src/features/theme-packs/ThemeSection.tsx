// 外观设置里的「主题」区：内置主题 + 运行时主题包统一渲染
// 独立成文件，避免上游改设置页时反复冲突；SettingsModal 只挂一行

import { Check } from 'lucide-react';
import { Tooltip } from '../../components/Tooltip';
import { useSettingsStore } from '../../stores/settingsStore';
import { getAllThemes, getThemeMeta } from '../../core/theme/themes';
import { ThemePackSection } from './ThemePackSection';
import { groupThemes } from './themeGroups';

function ThemeCard({
  title,
  desc,
  bg,
  accent,
  codeBg,
  codeColor,
selected,
  onClick,
  styleVars,
}: {
  title: string;
  desc: string;
  bg: string;
  accent: string;
  codeBg: string;
  codeColor: string;
  selected: boolean;
  onClick: () => void;
  styleVars?: Record<string, string>;
}) {
  return (
    <div
      onClick={onClick}
      style={{
        padding: '14px 16px',
        borderRadius: 'var(--radius-md)',
        border: selected ? '2px solid var(--accent-strong)' : '1px solid var(--editor-border)',
        background: 'var(--editor-surface)',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        boxShadow: selected ? 'var(--shadow-sm)' : 'none',
        transition: 'all var(--transition-fast)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = selected ? 'var(--accent-strong)' : 'var(--editor-border-focus)';
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = 'var(--shadow-md)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = selected ? 'var(--accent-strong)' : 'var(--editor-border)';
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.boxShadow = selected ? 'var(--shadow-sm)' : 'none';
      }}
      onMouseDown={(e) => {
        e.currentTarget.style.transform = 'translateY(0) scale(0.98)';
        e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
      }}
      onMouseUp={(e) => {
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = 'var(--shadow-md)';
      }}
    >
{/* 整卡预览：标题 / 正文 / 代码块，使用该主题的真实颜色与形制 */}
      <div
        style={{
          borderRadius: styleVars?.['--radius-md'] ?? '8px',
          background: bg,
          border: '1px solid rgba(128,128,128,.35)',
          boxShadow: styleVars?.['--shadow-md'] ?? 'none',
          padding: '8px 9px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div style={{ height: 6, width: '42%', borderRadius: 3, background: accent }} />
        <div style={{ height: 4, width: '96%', borderRadius: 2, background: 'rgba(128,128,128,.45)' }} />
        <div style={{ height: 4, width: '82%', borderRadius: 2, background: 'rgba(128,128,128,.32)' }} />
        <div
          style={{
            marginTop: 2,
            background: codeBg,
            color: codeColor,
            borderRadius: 3,
            padding: '3px 5px',
            fontFamily: "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace",
            fontSize: 9,
            lineHeight: 1.4,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
          }}
        >
          const theme = &apos;note&apos;;
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 600, fontSize: 13 }}>{title}</span>
        {selected && <Check size={14} color="var(--accent-strong)" />}
      </div>
      <span style={{ fontSize: 11, color: 'var(--editor-text-muted)' }}>{desc}</span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
        <Tooltip content="背景色" side="top" sideOffset={4}>
          <div style={{ width: 22, height: 22, borderRadius: '50%', background: bg, border: '1px solid var(--editor-border)', cursor: 'default' }} />
        </Tooltip>
        <Tooltip content="强调色" side="top" sideOffset={4}>
          <div style={{ width: 22, height: 22, borderRadius: '50%', background: accent, border: '1px solid transparent', cursor: 'default' }} />
        </Tooltip>
        <Tooltip content="代码块色" side="top" sideOffset={4}>
          <div
            style={{
              width: 22,
              height: 22,
              borderRadius: '50%',
              background: codeBg,
              border: '1px solid var(--editor-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: codeColor,
              fontSize: 9,
              fontWeight: 'bold',
              cursor: 'default',
            }}
          >
            &lt;&gt;
          </div>
        </Tooltip>
      </div>
    </div>
  );
}

/**
 * 主题配色 / 主题包区块。
 * packsOnly=true 时跳过「基础」组（跟随系统与内置主题已由上游 AppearancePanel 承担），只展示主题包。
 */
export function ThemeSection({ packsOnly = false }: { packsOnly?: boolean } = {}) {
  const { settings, resolvedTheme, setThemeMode } = useSettingsStore();
  const currentMode = settings.appearance.themeMode;

return (
    <>
      <div>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
          {packsOnly ? '主题包' : '主题配色方案'}
        </h3>
      </div>

      {(() => {
        const gridStyle: React.CSSProperties = {
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 16,
        };
        const groupLabelStyle: React.CSSProperties = {
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: '.04em',
          color: 'var(--editor-text-muted)',
          margin: '14px 0 8px',
        };
        const groups = groupThemes(getAllThemes());
        const basic = packsOnly ? [] : (groups.find((group) => group.id === 'basic')?.items ?? []);
        const rest = groups.filter((group) => group.id !== 'basic');

        return (
          <>
            {!packsOnly && (
            <div data-setting-id="theme">
              <div style={groupLabelStyle}>基础</div>
              <div style={gridStyle}>
                <ThemeCard
                  title="跟随系统"
                  desc={`当前生效: ${getThemeMeta(resolvedTheme)?.displayName ?? resolvedTheme}`}
                  bg="linear-gradient(135deg, #ffffff 50%, #111113 50%)"
                  accent="#8b5cf6"
                  codeBg="#f1f5f9"
                  codeColor="#475569"
                  selected={currentMode === 'system'}
                  onClick={() => void setThemeMode('system')}
                />
                {basic.map((meta) => (
                  <ThemeCard
                    key={meta.id}
                    title={meta.displayName}
                    desc={meta.description ?? (meta.scheme === 'dark' ? '深色主题' : '浅色主题')}
                    bg={meta.preview[0]}
                    accent={meta.preview[1]}
                    codeBg={meta.previewCode?.[0] ?? meta.preview[0]}
                    codeColor={meta.previewCode?.[1] ?? meta.preview[1]}
                    selected={currentMode === meta.id}
                    onClick={() => void setThemeMode(meta.id)}
                  />
                ))}
              </div>
            </div>
            )}

            {rest.map((group) => (
              <div key={group.id}>
                <div style={groupLabelStyle}>{group.label}</div>
                <div style={gridStyle}>
                  {group.items.map((meta) => (
                    <ThemeCard
                      key={meta.id}
                      title={meta.displayName}
                      desc={meta.description ?? (meta.scheme === 'dark' ? '深色主题' : '浅色主题')}
                      bg={meta.preview[0]}
                      accent={meta.preview[1]}
                      codeBg={meta.previewCode?.[0] ?? meta.preview[0]}
                      codeColor={meta.previewCode?.[1] ?? meta.preview[1]}
                      selected={currentMode === meta.id}
                      onClick={() => void setThemeMode(meta.id)}
                      styleVars={meta.style}
                    />
                  ))}
                </div>
              </div>
            ))}
          </>
        );
      })()}

      <ThemePackSection />
    </>
  );
}
