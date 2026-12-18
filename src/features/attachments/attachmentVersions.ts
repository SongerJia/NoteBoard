// NoteBoard 附件版本
//
// 把附件当前字节另存一份（<工作区>/.nb-attachment-versions/<pathHash>/<时间戳>_<文件名>），
// 记录在 localStorage；可在附件管理里「存档版本」并恢复任一旧版本。
// 只读原件字节后写副本，不改附件本身；恢复时把旧版本字节写回原路径。

import * as ipc from '../../core/ipc/commands';
import { useExplorerStore } from '../explorer/explorerStore';
import { joinPath, normalizePath } from '../explorer/pathUtils';

const STORE_KEY = 'nb.attachments.versions.v1';
export const ATTACHMENT_VERSIONS_DIR = '.nb-attachment-versions';

export interface AttachmentVersion {
  id: string;
  at: number;
  size: number;
  /** 存档副本的磁盘路径 */
  file: string;
}

function loadAll(): Record<string, AttachmentVersion[]> {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AttachmentVersion[]>) : {};
  } catch {
    return {};
  }
}

function saveAll(map: Record<string, AttachmentVersion[]>): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

/** 简单字符串散列（输出版本目录名，不要求密码学强度） */
function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

export function listAttachmentVersions(path: string): AttachmentVersion[] {
  return loadAll()[normalizePath(path)] ?? [];
}

/** 把附件当前内容存为一个新版本；返回版本记录 */
export async function snapshotAttachment(path: string): Promise<AttachmentVersion> {
  const root = useExplorerStore.getState().root;
  if (!root) throw new Error('请先打开一个工作区（文件夹）');
  const bytes = await ipc.readPreviewFile(path);
  const dir = joinPath(joinPath(root, ATTACHMENT_VERSIONS_DIR), hashString(normalizePath(path)));
  const name = path.split(/[\\/]/).pop() || 'file';
  const file = joinPath(dir, `${Date.now()}_${name}`);
  await ipc.saveBinaryFile(file, bytes);
  const version: AttachmentVersion = { id: `av_${Date.now().toString(36)}`, at: Date.now(), size: bytes.length, file };
  const all = loadAll();
  const key = normalizePath(path);
  all[key] = [...(all[key] ?? []), version];
  saveAll(all);
  return version;
}

/** 把指定版本的内容写回附件原路径（恢复前自动存档当前版本） */
export async function restoreAttachmentVersion(path: string, versionId: string): Promise<boolean> {
  const versions = listAttachmentVersions(path);
  const target = versions.find((v) => v.id === versionId);
  if (!target) return false;
  try {
    // 恢复前先把当前内容也存一版，避免恢复后悔
    await snapshotAttachment(path).catch(() => undefined);
    const bytes = await ipc.readPreviewFile(target.file);
    await ipc.saveBinaryFile(path, bytes);
    return true;
  } catch (e) {
    console.error('恢复附件版本失败:', e);
    return false;
  }
}