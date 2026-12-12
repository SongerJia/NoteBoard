// 写作统计（今日字数 / 连续天数 / 增量口径）

import { beforeEach, describe, expect, it } from 'vitest';
import {
  countNonSpaceChars,
  getStreakDays,
  getTodayChars,
  recordWriting,
} from '../../src/features/stats/writingStats';

const day = (d: number) => new Date(2026, 11, d);

beforeEach(() => {
  localStorage.clear();
});

describe('recordWriting / getTodayChars', () => {
  it('按天累计净新增，只记正数', () => {
    recordWriting(120, day(12));
    recordWriting(30, day(12));
    recordWriting(-5, day(12));
    expect(getTodayChars(day(12))).toBe(150);
    expect(getTodayChars(day(13))).toBe(0);
  });

  it('忽略非数字', () => {
    recordWriting(Number.NaN, day(12));
    expect(getTodayChars(day(12))).toBe(0);
  });
});

describe('getStreakDays', () => {
  it('连续天数从今天往前数', () => {
    recordWriting(10, day(10));
    recordWriting(10, day(11));
    recordWriting(10, day(12));
    expect(getStreakDays(day(12))).toBe(3);
  });

  it('今天还没写时允许从昨天开始计算', () => {
    recordWriting(10, day(10));
    recordWriting(10, day(11));
    expect(getStreakDays(day(12))).toBe(2);
  });

  it('中间断档只算最近一段', () => {
    recordWriting(10, day(8));
    recordWriting(10, day(11));
    recordWriting(10, day(12));
    expect(getStreakDays(day(12))).toBe(2);
  });
});

describe('countNonSpaceChars', () => {
  it('与状态栏字数口径一致（去空白）', () => {
    expect(countNonSpaceChars('你好 世界\n第二行')).toBe(7);
    expect(countNonSpaceChars('  \n\t ')).toBe(0);
  });
});