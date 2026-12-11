// 最近文档：复用 Board 的 Rust 端最近记录（list_recent），避免与本地记录重复造轮子

import * as ipc from '../../core/ipc/commands';

export interface RecentDoc {
  path: string;
  name: string;
  /** 展示用的目录 */
  dir: string;
  isDir: boolean;
}

interface RecentRaw {
  files?: Array<{ path: string; is_dir?: boolean; opened_at?: number }>;
  dirs?: Array<{ path: string; is_dir?: boolean; opened_at?: number }>;
}

function toDoc(path: string, isDir: boolean): RecentDoc {
  const normalized = path.replace(/[\\/]/g, '/');
  const index = normalized.lastIndexOf('/');
  return {
    path,
    isDir,
    name: index >= 0 ? normalized.slice(index + 1) : normalized,
    dir: index >= 0 ? normalized.slice(0, index) : '',
  };
}

/** 读取最近记录（文件在前，目录在后），最多 20 条 */
export async function loadRecentDocs(limit = 20): Promise<RecentDoc[]> {
  try {
    const list = (await ipc.listRecent()) as unknown as RecentRaw | null;
    const files = (list?.files ?? []).map((entry) => toDoc(entry.path, !!entry.is_dir));
    const dirs = (list?.dirs ?? []).map((entry) => toDoc(entry.path, !!entry.is_dir));
    return [...files, ...dirs].slice(0, limit);
  } catch {
    return [];
  }
}
