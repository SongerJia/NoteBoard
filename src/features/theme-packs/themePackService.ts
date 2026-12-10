// 主题包文件访问：选目录、列文件、读文本
// 复用现有 ipc（read_dir / read_preview_file），不新增 Rust 命令

import { open } from '@tauri-apps/plugin-dialog';
import * as ipc from '../../core/ipc/commands';
import { THEME_PACK_FILE_SUFFIX } from './themePackTypes';

export interface ThemePackSourceFile {
  path: string;
  name: string;
  text: string;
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

/**
 * 读取目录下所有 *.nbtheme.json 的文本内容。
 * 单个文件读失败不影响其余文件，失败以 error 字段返回，由调用方汇总展示。
 */
export async function listThemePackFiles(
  dir: string,
): Promise<Array<ThemePackSourceFile | { path: string; name: string; error: string }>> {
  const nodes = await ipc.readDir(dir, false);
  const targets = nodes.filter(
    (node) => !node.isDir && node.name.toLowerCase().endsWith(THEME_PACK_FILE_SUFFIX),
  );

  const results: Array<ThemePackSourceFile | { path: string; name: string; error: string }> = [];
  for (const node of targets) {
    try {
      const text = await readThemePackText(node.path);
      results.push({ path: node.path, name: node.name, text });
    } catch (error) {
      results.push({
        path: node.path,
        name: node.name,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}
