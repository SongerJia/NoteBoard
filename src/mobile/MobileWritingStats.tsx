// 移动端写作统计：热力图 + 今日/本月字数与连续天数。
// 数据与桌面仪表盘同源（writingStats 的 localStorage），回到前台时自动刷新。

import { useEffect, useState } from 'react';
import { Grid3x3 } from 'lucide-react';
import { getMonthChars, getRecentDaily, getStreakDays, getTodayChars } from '../features/stats/writingStats';

const WEEKS = 12;
const DAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

/** 移动端首页「统计」分页：写作热力图（近 12 周） */
export function MobileWritingStats() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((value) => value + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  // tick 仅用于触发重算，数据本身来自 localStorage
  void tick;

  const daily = getRecentDaily(WEEKS * 7);
  const max = Math.max(1, ...daily.map((d) => d.chars));
  const total = daily.reduce((sum, d) => sum + d.chars, 0);
  const activeDays = daily.filter((d) => d.chars > 0).length;
  const firstWeekday = daily.length > 0 ? (new Date(`${daily[0].date}T00:00:00`).getDay() + 6) % 7 : 0;
  const cells: Array<{ date: string; chars: number } | null> = [...Array<null>(firstWeekday).fill(null), ...daily];
  const weekCount = Math.ceil(cells.length / 7);
  const shade = (chars: number) =>
    chars > 0
      ? `color-mix(in srgb, var(--accent-strong) ${Math.min(100, 14 + (chars / max) * 86)}%, var(--editor-surface))`
      : 'color-mix(in srgb, var(--accent-strong) 8%, var(--editor-surface))';

  const now = new Date();
  const stat = (value: number, label: string) => (
    <div className="nb-m-stats-tile" key={label}>
      <b>{value.toLocaleString()}</b>
      <span>{label}</span>
    </div>
  );

  return (
    <div className="nb-m-stats">
      <div className="nb-m-stats-head">
        <Grid3x3 size={16} />
        <span>写作热力图</span>
        <span className="nb-m-stats-sub">近 {WEEKS} 周</span>
      </div>

      <div className="nb-m-stats-summary">
        {stat(getTodayChars(), '今日字数')}
        {stat(getMonthChars(now.getFullYear(), now.getMonth() + 1), '本月字数')}
        {stat(getStreakDays(), '连续天数')}
      </div>

      <div className="nb-m-heatmap">
        <div className="nb-m-heatmap-labels">
          {DAY_LABELS.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div className="nb-m-heatmap-grid">
          {Array.from({ length: weekCount * 7 }, (_, index) => {
            const day = cells[index] ?? null;
            return (
              <div
                key={index}
                className="nb-m-heatmap-cell"
                title={day ? `${day.date}：${day.chars} 字` : undefined}
                style={{ background: day ? shade(day.chars) : 'transparent' }}
              />
            );
          })}
        </div>
      </div>

      <div className="nb-m-stats-foot">
        <span>合计 <b>{total.toLocaleString()}</b> 字 · 活跃 {activeDays} 天</span>
        <span className="nb-m-stats-legend">
          少
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
            <span
              key={ratio}
              style={{
                background: ratio === 0
                  ? 'color-mix(in srgb, var(--accent-strong) 8%, var(--editor-surface))'
                  : `color-mix(in srgb, var(--accent-strong) ${Math.round(18 + ratio * 72)}%, var(--editor-surface))`,
              }}
            />
          ))}
          多
        </span>
      </div>
      <div className="nb-m-stats-hint">写作数据来自本机保存记录，桌面端与移动端共用同一套统计。</div>
    </div>
  );
}