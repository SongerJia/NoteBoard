// 任务自然语言录入解析：规则解析，不依赖大模型
import { describe, expect, it } from 'vitest';
import { parseTaskInput } from '../../src/features/tasks/taskCapture';

const now = new Date('2026-12-24T10:00:00'); // 周四

describe('parseTaskInput', () => {
  it('完整样例：今天 评审发布清单 15:30 1h #工作 P1', () => {
    const r = parseTaskInput('今天 评审发布清单 15:30 1h #工作 P1', now);
    expect(r.title).toBe('评审发布清单');
    expect(r.dueDate).toBe('2026-12-24');
    expect(r.remindTime).toBe('15:30');
    expect(r.durationMs).toBe(60 * 60 * 1000);
    expect(r.priority).toBe('high');
    expect(r.tags).toEqual(['工作']);
  });

  it('日期关键词：明天 / 后天 / 大后天', () => {
    expect(parseTaskInput('明天交报告', now).dueDate).toBe('2026-12-25');
    expect(parseTaskInput('后天开会', now).dueDate).toBe('2026-12-26');
    expect(parseTaskInput('大后天回传', now).dueDate).toBe('2026-12-27');
  });

  it('周几与下周：未来方向推算', () => {
    // 2026-12-24 是周四，下周三 = 2026-12-30
    expect(parseTaskInput('下周三评审', now).dueDate).toBe('2026-12-30');
    // 本周六 = 2026-12-26
    expect(parseTaskInput('周六团建', now).dueDate).toBe('2026-12-26');
  });

  it('具体日期：2027-01-15 与 1月15日', () => {
    expect(parseTaskInput('2027-01-15 写方案', now).dueDate).toBe('2027-01-15');
    // 2027-01-15 已过今年(12-24 为今年)，按明年
    expect(parseTaskInput('1月15日 写方案', now).dueDate).toBe('2027-01-15');
  });

  it('时间：中文点分、下午/晚上 12 小时制修正', () => {
    expect(parseTaskInput('下午3点开会', now).remindTime).toBe('15:00');
    expect(parseTaskInput('晚上8点评审', now).remindTime).toBe('20:00');
    expect(parseTaskInput('上午9点早会', now).remindTime).toBe('09:00');
    expect(parseTaskInput('3点半对齐', now).remindTime).toBe('03:30');
  });

  it('时长：分钟 / 小时 / h / 半天 / 全天', () => {
    expect(parseTaskInput('准备 30分钟', now).durationMs).toBe(30 * 60 * 1000);
    expect(parseTaskInput('准备 2小时', now).durationMs).toBe(2 * 60 * 60 * 1000);
    expect(parseTaskInput('准备 1h', now).durationMs).toBe(60 * 60 * 1000);
    expect(parseTaskInput('整理半天', now).durationMs).toBe(180 * 60 * 1000);
    expect(parseTaskInput('整理全天', now).durationMs).toBe(8 * 60 * 60 * 1000);
  });

  it('优先级：高/中/低、重要、P0-P3', () => {
    expect(parseTaskInput('写周报 高', now).priority).toBe('high');
    expect(parseTaskInput('写周报 P0', now).priority).toBe('high');
    expect(parseTaskInput('写周报 P1', now).priority).toBe('high');
    expect(parseTaskInput('写周报 P2', now).priority).toBe('normal');
    expect(parseTaskInput('写周报 P3', now).priority).toBe('low');
    expect(parseTaskInput('写周报 低', now).priority).toBe('low');
  });

  it('多个标签与标题保留剩余文字', () => {
    const r = parseTaskInput('今天 #工作 #学习 复习八股', now);
    expect(r.title).toBe('复习八股');
    expect(r.tags).toEqual(['工作', '学习']);
    expect(r.dueDate).toBe('2026-12-24');
  });

  it('无法解析出标题时返回空标题，由调用方回退', () => {
    expect(parseTaskInput('15:30 1h', now).title).toBe('');
  });
});
