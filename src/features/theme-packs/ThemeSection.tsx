// 外观设置里的「主题」区：内置主题 + 运行时主题包统一渲染
// 独立成文件，避免上游改设置页时反复冲突；SettingsModal 只挂一行

import { Check } from 'lucide-react';
import { Tooltip } from '../../components/Tooltip';
import { useSettingsStore } from '../../stores/settingsStore';
import { getAllThemes, getThemeMeta } from '../../core/theme/themes';
import { ThemePackSection } from './ThemePackSection';

function ThemeCard({
  title,
  desc,
  bg,
  accent,
  codeBg,
  codeColor,
  selected,
  onClick,
}: {
  title: string;
  desc: string;
  bg: string;
  accent: string;
  codeBg: string;
  codeColor: string;
  selected: boolean;
  onClick: () => void;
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

export function ThemeSection() {
  const { settings, resolvedTheme, setThemeMode } = useSettingsStore();
  const currentMode = settings.appearance.themeMode;

  return (
    <>
      <div>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>主题配色方案</h3>
      </div>

      <div data-setting-id="theme" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
        {getAllThemes().map((meta) => (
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
        {/* 跟随系统 */}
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
      </div>

      <ThemePackSection />
    </>
  );
}
