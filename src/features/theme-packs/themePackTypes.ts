// 主题包（Theme Pack）类型定义
// 主题包是纯声明式 JSON，不执行任何代码；详见 docs/主题插件通道设计.md

import type { ThemePackId } from '../../core/ipc/types';

export const THEME_PACK_SCHEMA = 1;
export const THEME_PACK_FILE_SUFFIX = '.nbtheme.json';

/** 磁盘上的主题包文件结构 */
export interface ThemePackFile {
  schema: number;
  id: string;
  name: string;
  description?: string;
  author?: string;
  version?: string;
  scheme: 'light' | 'dark';
  preview: { bg: string; accent: string };
  /** 键必须为 --kebab-case；值只允许颜色 */
  tokens: Record<string, string>;
  /** 可选：版式类变量（圆角、阴影、字体），键必须在白名单内 */
  style?: Record<string, string>;
}

/** 校验失败条目 */
export interface ThemePackIssue {
  code:
    | 'json'
    | 'schema'
    | 'id'
    | 'name'
    | 'scheme'
    | 'preview'
    | 'tokens-missing'
    | 'tokens-extra'
    | 'value-invalid'
    | 'style-invalid'
    | 'contrast'
    | 'duplicate';
  message: string;
  items?: string[];
}

/** 通过校验的主题包 */
export interface ValidatedThemePack {
  /** data-theme 上使用的完整选择值：pack:<id> */
  selectionId: ThemePackId;
  id: string;
  name: string;
  description: string;
  author: string;
  version: string;
  scheme: 'light' | 'dark';
  preview: { bg: string; accent: string };
  tokens: Record<string, string>;
  /** 版式类变量（圆角/阴影/字体），可为空 */
  style: Record<string, string>;
  filePath: string;
}

export interface ThemePackValidation {
  ok: boolean;
  pack?: ValidatedThemePack;
  issues: ThemePackIssue[];
}

export interface ThemePackScanResult {
  dir: string | null;
  packs: ValidatedThemePack[];
  failures: Array<{ filePath: string; issues: ThemePackIssue[] }>;
  scannedAt: number;
}
