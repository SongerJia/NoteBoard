// NoteBoard 导出校验清单：导出 ZIP 内附 export-manifest.sha256.txt，导出后可逐文件核对 SHA-256
//
// manifest 每行格式：`<sha256hex>  <size>  <name>`（name 为归档内相对路径）

import JSZip from 'jszip';

export interface ManifestEntry {
  sha256: string;
  size: number;
  name: string;
}

export const MANIFEST_PREFIX = 'export-manifest';
export const MANIFEST_SUFFIX = '.sha256.txt';
export const LAST_EXPORT_KEY = 'nb.export.lastAt';

/** SHA-256（hex）。WebView/浏览器 secure context 下可用 Web Crypto */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 生成 manifest 文本 */
export function buildManifestText(entries: ManifestEntry[]): string {
  const lines = entries.map((e) => `${e.sha256}  ${e.size}  ${e.name}`);
  return `${lines.join('\n')}\n`;
}

export function parseManifestText(text: string): ManifestEntry[] {
  const out: ManifestEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+(\d+)\s+(.+)$/.exec(line);
    if (m) out.push({ sha256: m[1], size: Number(m[2]), name: m[3] });
  }
  return out;
}

export interface VerifyResult {
  ok: boolean;
  total: number;
  mismatches: string[];
}

/** 对刚导出的 ZIP blob 做校验：找到 manifest，逐文件重算 SHA-256 比对 */
export async function verifyArchiveBlob(blob: Blob): Promise<VerifyResult> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const manifestFile = Object.values(zip.files).find(
    (f) => !f.dir && f.name.startsWith(MANIFEST_PREFIX) && f.name.endsWith(MANIFEST_SUFFIX),
  );
  if (!manifestFile) return { ok: false, total: 0, mismatches: ['缺少校验清单'] };
  const entries = parseManifestText(await manifestFile.async('string'));
  const mismatches: string[] = [];
  for (const entry of entries) {
    const f = zip.file(entry.name);
    if (!f) { mismatches.push(`${entry.name}（缺失）`); continue; }
    const bytes = await f.async('uint8array');
    const hex = await sha256Hex(bytes);
    if (hex !== entry.sha256) mismatches.push(entry.name);
  }
  return { ok: mismatches.length === 0, total: entries.length, mismatches };
}

/** 记录上次成功导出的时间（周期导出提醒用） */
export function markExportDone(): void {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

/** 距上次导出已过多少天；从未导出返回 null */
export function daysSinceLastExport(now = Date.now()): number | null {
  try {
    const raw = localStorage.getItem(LAST_EXPORT_KEY);
    if (!raw) return null;
    const at = Number(raw);
    if (!Number.isFinite(at) || at <= 0) return null;
    return Math.floor((now - at) / 86_400_000);
  } catch {
    return null;
  }
}