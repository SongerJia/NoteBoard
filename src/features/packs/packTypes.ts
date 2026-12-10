// 声明式扩展包的通用类型（与主题包同构，但按类别区分）

export type PackCategory = 'typography' | 'highlight' | 'canvas' | 'template';

export interface PackMeta {
  id: string;
  name: string;
  description: string;
  author: string;
  version: string;
  filePath: string;
  category: PackCategory;
}

export type PackIssueCode =
  | 'json'
  | 'schema'
  | 'id'
  | 'name'
  | 'desc'
  | 'value-invalid'
  | 'key-invalid'
  | 'contrast';

export interface PackIssue {
  code: PackIssueCode;
  message: string;
  items?: string[];
}

export interface PackValidation {
  ok: boolean;
  pack?: PackMeta & { /** 类型化内容，按类别而定 */ data: Record<string, unknown> };
  issues: PackIssue[];
}

export type LoadedPack = PackMeta & { data: Record<string, unknown> };

export interface PackScanResult {
  category: PackCategory;
  dir: string | null;
  packs: LoadedPack[];
  failures: Array<{ filePath: string; issues: PackIssue[] }>;
  scannedAt: number;
}

export interface PackSourceFile {
  path: string;
  name: string;
  text: string;
}

export interface PackCategorySpec {
  category: PackCategory;
  label: string;
  description: string;
  suffix: string;
  /** 校验器：解析并校验单个包 */
  validate: (raw: unknown, filePath: string) => PackValidation;
  /** 需要注入 CSS 的类别：返回 CSS 文本；:root 或 data-theme 由各类别决定 */
  buildCss?: (pack: PackMeta & { data: Record<string, unknown> }) => string | null;
  /** CSS 注入用的选择器（缺省按数据包类别推断） */
  cssSelector?: () => string;
}

export type PackListener = (result: PackScanResult & { scanning: boolean }) => void;
