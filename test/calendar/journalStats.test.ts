import { beforeEach, describe, expect, it } from 'vitest';
import {
  journalDayCount,
  journalDays,
  journalStreak,
  isJournalDay,
  recordJournalDay,
  recentJournalDays,
} from '../../src/features/calendar/journalStats';

beforeEach(() => {
  localStorage.clear();
});

function ymd(y: number, m: number, d: number): string {
  const mm = `${m}`.padStart(2, '0');
  const dd = `${d}`.padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

describe('日记统计', () => {
  it('记录与查询', () => {
    recordJournalDay(ymd(2026, 12, 1));
    recordJournalDay(ymd(2026, 12, 1)); // 重复不增
    expect(isJournalDay(ymd(2026, 12, 1))).toBe(true);
    expect(isJournalDay(ymd(2026, 12, 2))).toBe(false);
    expect(journalDayCount()).toBe(1);
  });

it('连续天数：今天写则连续，没写则从昨天算', () => {
    const today = new Date(2026, 11, 18);
    recordJournalDay(ymd(2026, 12, 16));
    recordJournalDay(ymd(2026, 12, 17));
    recordJournalDay(ymd(2026, 12, 18));
    expect(journalStreak(today)).toBe(3);

    // 今天没写：从昨天(17)往前连续 16、17
    localStorage.clear();
    recordJournalDay(ymd(2026, 12, 14));
    recordJournalDay(ymd(2026, 12, 16));
    recordJournalDay(ymd(2026, 12, 17));
    expect(journalStreak(today)).toBe(2);
  });

  it('最近日记倒序', () => {
    recordJournalDay(ymd(2026, 12, 1));
    recordJournalDay(ymd(2026, 12, 5));
    expect(recentJournalDays(5)).toEqual([ymd(2026, 12, 5), ymd(2026, 12, 1)]);
    expect(journalDays()).toEqual([ymd(2026, 12, 1), ymd(2026, 12, 5)]);
  });
});
