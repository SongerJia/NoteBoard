// 附件占用：字节格式化口径

import { describe, expect, it } from 'vitest';
import { formatBytes } from '../../src/features/attachments/AttachmentManagerDialog';

describe('formatBytes', () => {
  it('按 B / KB / MB / GB 分级', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
    expect(formatBytes(2.5 * 1024 * 1024 * 1024)).toBe('2.50 GB');
  });
});