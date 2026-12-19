// 粘贴/导入图片压缩
//
// 默认策略：只对体积或尺寸超标的位图（png/jpeg/webp/bmp）做 WebP 压缩；
// 跳过 gif（动画）与 svg（矢量），小图不压，压缩结果不如原文件大时保留原文件。

export interface PasteCompressionSettings {
  enabled: boolean;
  maxEdge: number;
  quality: number;
  /** 小于该体积不压缩，避免小图白压 */
  minBytes?: number;
}

export const DEFAULT_PASTE_COMPRESSION: PasteCompressionSettings = {
  enabled: true,
  maxEdge: 1920,
  quality: 0.82,
  minBytes: 200 * 1024,
};

/** 压缩后输出的目标格式（WebP 首选，异常时回退 JPEG） */
export type CompressedFormat = 'webp' | 'jpeg';

/**
 * 依据文件元信息判断是否值得压缩：开关关闭、格式不支持、太小都返回 false。
 * 不依赖 DOM，便于单测。
 */
export function shouldCompressByMeta(file: Pick<File, 'type' | 'name' | 'size'>, settings: PasteCompressionSettings): boolean {
  if (!settings.enabled) return false;
  const type = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  if (type.includes('gif') || type.includes('svg') || type.includes('apng')) return false;
  if (!type.startsWith('image/') && !['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) return false;
  if (typeof file.size === 'number' && file.size > 0 && file.size < (settings.minBytes ?? 0)) return false;
  return true;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  // JPEG 不支持透明通道：透明区域先铺白底，避免变黑
  const off = document.createElement('canvas');
  off.width = canvas.width;
  off.height = canvas.height;
  const offCtx = off.getContext('2d');
  if (offCtx) {
    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, off.width, off.height);
    offCtx.drawImage(canvas, 0, 0);
  }
  return canvasToBlob(off, 'image/jpeg', quality);
}

/**
 * 用 Canvas 压缩图片：超长边缩放到 maxEdge，输出 WebP（保留透明）。
 * WebP 不可用或结果不更小，返回 null 表示保留原文件。
 */
export async function compressImageBlob(
  blob: Blob,
  settings: PasteCompressionSettings,
): Promise<{ blob: Blob; format: CompressedFormat; bytes: Uint8Array } | null> {
  try {
    if (typeof createImageBitmap !== 'function') return null;
    const bitmap = await createImageBitmap(blob);
    const maxEdge = Math.max(1, Math.floor(settings.maxEdge));
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const webp = await canvasToBlob(canvas, 'image/webp', settings.quality);
    if (webp) {
      if (webp.size < blob.size * 0.9) {
        return { blob: webp, format: 'webp', bytes: new Uint8Array(await webp.arrayBuffer()) };
      }
    }
    const jpeg = await encodeJpeg(canvas, settings.quality);
    if (jpeg && jpeg.size < blob.size * 0.9) {
      return { blob: jpeg, format: 'jpeg', bytes: new Uint8Array(await jpeg.arrayBuffer()) };
    }
    return null;
  } catch {
    return null;
  }
}

/** 从设置里读取压缩参数，缺省使用默认策略 */
export function readCompressionSettings(file: {
  imagePasteCompress?: boolean;
  imagePasteMaxEdge?: number;
  imagePasteQuality?: number;
}): PasteCompressionSettings {
  return {
    enabled: file.imagePasteCompress !== false,
    maxEdge: file.imagePasteMaxEdge && file.imagePasteMaxEdge >= 200 ? Math.floor(file.imagePasteMaxEdge) : DEFAULT_PASTE_COMPRESSION.maxEdge,
    quality:
      file.imagePasteQuality && file.imagePasteQuality > 0.3 && file.imagePasteQuality <= 1
        ? Math.min(0.95, Math.max(0.5, file.imagePasteQuality))
        : DEFAULT_PASTE_COMPRESSION.quality,
  };
}