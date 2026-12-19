import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PASTE_COMPRESSION,
  readCompressionSettings,
  shouldCompressByMeta,
} from '../../src/features/editor-md/compressPastedImage';

function file(type: string, name: string, size: number) {
  return { type, name, size } as File;
}

describe('shouldCompressByMeta', () => {
  it('开关关闭时不压缩', () => {
    const f = file('image/png', 'a.png', 2 * 1024 * 1024);
    expect(shouldCompressByMeta(f, { enabled: false, maxEdge: 1920, quality: 0.82 })).toBe(false);
  });

  it('gif / svg / apng 不压缩', () => {
    const s = { enabled: true, maxEdge: 1920, quality: 0.82 };
    expect(shouldCompressByMeta(file('image/gif', 'a.gif', 3 * 1024 * 1024), s)).toBe(false);
    expect(shouldCompressByMeta(file('image/svg+xml', 'a.svg', 3 * 1024 * 1024), s)).toBe(false);
    expect(shouldCompressByMeta(file('image/apng', 'a.apng', 3 * 1024 * 1024), s)).toBe(false);
  });

  it('位图且超过体积阈值才压缩', () => {
    const s = { enabled: true, maxEdge: 1920, quality: 0.82, minBytes: 200 * 1024 };
    expect(shouldCompressByMeta(file('image/png', 'a.png', 3 * 1024 * 1024), s)).toBe(true);
    expect(shouldCompressByMeta(file('image/png', 'a.png', 100 * 1024), s)).toBe(false);
  });

  it('按扩展名兜底判断', () => {
    const s = { enabled: true, maxEdge: 1920, quality: 0.82 };
    expect(shouldCompressByMeta(file('', 'a.jpg', 5 * 1024 * 1024), s)).toBe(true);
    expect(shouldCompressByMeta(file('', 'a.bmp', 5 * 1024 * 1024), s)).toBe(true);
  });
});

describe('readCompressionSettings', () => {
  it('缺省时使用默认策略', () => {
    expect(readCompressionSettings({})).toEqual({
      enabled: true,
      maxEdge: DEFAULT_PASTE_COMPRESSION.maxEdge,
      quality: DEFAULT_PASTE_COMPRESSION.quality,
    });
  });

  it('修正非法配置', () => {
    const result = readCompressionSettings({ imagePasteCompress: false, imagePasteMaxEdge: 10, imagePasteQuality: 3 });
    expect(result.enabled).toBe(false);
    expect(result.maxEdge).toBe(DEFAULT_PASTE_COMPRESSION.maxEdge);
    expect(result.quality).toBe(DEFAULT_PASTE_COMPRESSION.quality);
  });

  it('合法配置原样生效', () => {
    const result = readCompressionSettings({ imagePasteCompress: true, imagePasteMaxEdge: 2000, imagePasteQuality: 0.7 });
    expect(result.maxEdge).toBe(2000);
    expect(result.quality).toBe(0.7);
  });
});