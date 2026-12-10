// 主题包文件访问：默认目录、选目录、导入、列文件、读文本
// 默认目录与导入走通用包命令（pack_dir / pack_import，category=theme），其余复用现有 ipc

import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import * as ipc from '../../core/ipc/commands';
import { THEME_PACK_FILE_SUFFIX } from './themePackTypes';

export interface ThemePackSourceFile {
  path: string;
  name: string;
  text: string;
}

export interface ThemePackImportResult {
  /** 成功复制到主题包目录的绝对路径 */
  copied: string[];
  /** 与目录中已有文件同名的条目（overwrite=false 时只返回、不写入） */
  conflicts: string[];
}

/** 应用数据目录下的固定主题包目录（不存在时由 Rust 侧创建） */
export async function defaultThemePackDir(): Promise<string> {
  return invoke<string>('pack_dir', { category: 'theme' });
}

/** 选择 .nbtheme.json 文件（可多选） */
export async function pickThemePackFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true,
    title: '导入主题包',
    filters: [{ name: 'NoteBoard 主题包', extensions: ['json'] }],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

/**
 * 把选中的主题包复制进固定目录。
 * overwrite=false 时若存在同名文件，只返回 conflicts，不覆盖任何文件。
 */
export async function importThemePackFiles(
  paths: string[],
  overwrite = false,
): Promise<ThemePackImportResult> {
  return invoke<ThemePackImportResult>('pack_import', { category: 'theme', paths, overwrite });
}

/** 选择一个存放主题包的目录（本机对话框） */
export async function pickThemePackDir(): Promise<string | null> {
  const selected = await open({ directory: true, multiple: false, title: '选择主题包目录' });
  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

const decoder = new TextDecoder('utf-8');

/** 把主题包移入应用回收站（可恢复），不直接物理删除 */
export async function trashThemePackFile(path: string): Promise<void> {
  await ipc.moveToTrash(path);
}

/**
 * 读取单个主题包文本。
 * 注意：不能用 read_preview_file —— 它只服务插件查看的文档类型，.json 会被拒绝；
 * read_document 走文档读取通道，能按文本返回 .json 内容。
 */
async function readThemePackText(path: string): Promise<string> {
  const doc = await ipc.readDocument(path);
  if (typeof doc.content === 'string') return doc.content;
  const bytes = await ipc.readPreviewFile(path).catch(() => null);
  if (!bytes) throw new Error('文件内容为空或不是文本');
  return decoder.decode(bytes);
}

export interface ThemePackListing {
  /** 目录指纹：文件名 + 大小 + 修改时间，用于跳过无变化的重扫 */
  signature: string;
  items: Array<ThemePackSourceFile | { path: string; name: string; error: string }>;
}

/**
 * 读取目录下所有 *.nbtheme.json 的文本内容。
 * 单个文件读失败不影响其余文件，失败以 error 字段返回，由调用方汇总展示。
 */
export async function listThemePackFiles(dir: string): Promise<ThemePackListing> {
  const nodes = await ipc.readDir(dir, false);
  const targets = nodes.filter(
    (node) => !node.isDir && node.name.toLowerCase().endsWith(THEME_PACK_FILE_SUFFIX),
  );

  const signature = targets
    .map((node) => `${node.name}:${node.size ?? 0}:${node.mtime ?? 0}`)
    .sort()
    .join('|');

  const items: ThemePackListing['items'] = [];
  for (const node of targets) {
    try {
      const text = await readThemePackText(node.path);
      items.push({ path: node.path, name: node.name, text });
    } catch (error) {
      items.push({
        path: node.path,
        name: node.name,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { signature, items };
}
