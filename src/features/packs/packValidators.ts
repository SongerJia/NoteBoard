// 声明式扩展包的通用校验：排版预设 / 代码高亮 / 画布风格 / 文档模板

import { isSafeThemeTokenValue } from '../theme-packs/themePackValidate';
import type { PackCategory, PackIssue, PackValidation } from './packTypes';

const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;

/** 排版字段白名单（与 core/ipc/types 的 TypographySettings 对齐） */
const TYPOGRAPHY_KEYS = new Set([
  'contentFontFamily',
  'contentFontFamilyZh',
  'monoFontFamily',
  'monoFontFamilyZh',
  'contentFontSize',
  'monoFontSize',
  'contentLineHeight',
  'contentParagraphSpacing',
  'monoLineHeight',
  'contentWidth',
  'monoContentWidth',
  'monoPaddingY',
  'monoPaddingX',
  'explorerFontFamily',
  'explorerFontFamilyZh',
  'explorerFontSize',
  'explorerLineHeight',
  'uiFontFamily',
  'uiFontFamilyZh',
  'uiFontSize',
]);

const FONT_KEYS = new Set([
  'contentFontFamily',
  'contentFontFamilyZh',
  'monoFontFamily',
  'monoFontFamilyZh',
  'explorerFontFamily',
  'explorerFontFamilyZh',
  'uiFontFamily',
  'uiFontFamilyZh',
]);

const WIDTH_KEYS = new Set(['contentWidth', 'monoContentWidth']);

const NUMBER_KEYS = new Set([
  'contentFontSize',
  'monoFontSize',
  'contentLineHeight',
  'contentParagraphSpacing',
  'monoLineHeight',
  'monoPaddingY',
  'monoPaddingX',
  'explorerFontSize',
  'explorerLineHeight',
  'uiFontSize',
]);

const CONTENT_WIDTH_VALUES = ['wide', 'standard', 'full'];

/** 代码高亮方案：代码块、编辑器、diff 相关 token */
const HIGHLIGHT_KEYS = new Set([
  '--code-inline-bg',
  '--code-inline-text',
  '--code-block-bg',
  '--code-block-container-bg',
  '--code-block-text',
  '--cm-gutter-bg',
  '--cm-gutter-text',
  '--cm-gutter-active-text',
  '--cm-active-line-bg',
  '--cm-selection-bg',
  '--cm-cursor',
  '--cm-bracket-bg',
  '--cm-bracket-outline',
  '--cm-search-match-bg',
  '--cm-search-active-bg',
  '--cm-indent-guide',
  '--cm-fold-placeholder-bg',
  '--cm-lint-warning',
  '--cm-lint-error',
  '--hljs-comment',
  '--hljs-keyword',
  '--hljs-string',
  '--hljs-number',
  '--hljs-title',
  '--hljs-function',
  '--hljs-params',
  '--hljs-variable',
  '--hljs-class',
  '--hljs-meta',
  '--hljs-addition',
  '--hljs-deletion',
  '--hljs-regexp',
  '--hljs-selector-class',
  '--hljs-selector-id',
  '--hljs-link',
  '--hljs-attr',
  '--diff-insert-bg',
  '--diff-insert-text',
  '--diff-insert-border',
  '--diff-delete-bg',
  '--diff-delete-text',
  '--diff-delete-border',
  '--diff-modify-bg',
  '--diff-modify-border',
  '--diff-focus-ring',
]);

/** 画布风格：白板 / Drawio / 脑图相关 token */
const CANVAS_KEYS = new Set([
  '--board-canvas-bg',
  '--board-panel-bg',
  '--board-panel-border',
  '--board-icon-fg',
  '--board-button-hover-bg',
  '--board-button-active-bg',
  '--board-selection-outline',
  '--board-grid-line',
  '--board-draw-stroke',
  '--board-draw-fill',
]);

function issue(code: PackIssue['code'], message: string, items?: string[]): PackIssue {
  return { code, message, items };
}

function commonChecks(raw: unknown, category: PackCategory, issues: PackIssue[]): Record<string, unknown> {
  const pack = raw as Record<string, unknown>;
  if (pack.schema !== 1) issues.push(issue('schema', 'schema 必须为 1'));
  const id = typeof pack.id === 'string' ? pack.id.trim() : '';
  if (!ID_RE.test(id)) issues.push(issue('id', 'id 只允许小写字母、数字与连字符，长度 2–32'));
  const name = typeof pack.name === 'string' ? pack.name.trim() : '';
  if (!name) issues.push(issue('name', 'name 不能为空'));
  if (pack.description != null && typeof pack.description !== 'string') {
    issues.push(issue('desc', 'description 必须是字符串'));
  }
  return { ...pack, _category: category, _id: id, _name: name };
}

function validateColorMap(
  value: unknown,
  allowedKeys: Set<string>,
  issues: PackIssue[],
  field: string,
): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.push(issue('key-invalid', `${field} 必须是对象`));
    return {};
  }
  const entries = value as Record<string, unknown>;
  const unknownKeys = Object.keys(entries).filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length) {
    issues.push(issue('key-invalid', `${field} 含不支持的键：${unknownKeys.join('、')}`, unknownKeys));
  }
  const badValues = Object.entries(entries)
    .filter(([, v]) => !isSafeThemeTokenValue(v))
    .map(([k]) => k);
  if (badValues.length) {
    issues.push(
      issue('value-invalid', `${field} 值不合法：${badValues.join('、')}`, badValues),
    );
  }
  return Object.fromEntries(
    Object.entries(entries).filter(([, v]) => isSafeThemeTokenValue(v)),
  ) as Record<string, string>;
}

export function validateTypographyPack(raw: unknown, filePath: string): PackValidation {
  const issues: PackIssue[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, issues: [issue('json', '内容不是 JSON 对象')] };
  }
  const pack = commonChecks(raw, 'typography', issues);
  const typography = pack.typography;
  if (!typography || typeof typography !== 'object' || Array.isArray(typography)) {
    issues.push(issue('key-invalid', '缺少 typography 对象'));
  } else {
    const entries = typography as Record<string, unknown>;
    const unknownKeys = Object.keys(entries).filter((key) => !TYPOGRAPHY_KEYS.has(key));
    if (unknownKeys.length) {
      issues.push(issue('key-invalid', `typography 含不支持的键：${unknownKeys.join('、')}`, unknownKeys));
    }
    const bad = Object.entries(entries)
      .filter(([key, value]) => {
        if (FONT_KEYS.has(key)) {
          return typeof value !== 'string' || !/^[A-Za-z0-9\u4e00-\u9fa5 ,'._-]+$/.test(String(value).trim()) || String(value).trim().length > 160;
        }
        if (WIDTH_KEYS.has(key)) {
          return value !== 'wide' && value !== 'standard' && value !== 'full';
        }
        if (NUMBER_KEYS.has(key)) {
          const num = Number(value);
          return !Number.isFinite(num) || num <= 0 || num > 1000;
        }
        return true;
      })
      .map(([key]) => key);
    if (bad.length) issues.push(issue('value-invalid', `typography 值不合法：${bad.join('、')}`, bad));
  }
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    issues: [],
    pack: {
      id: String(pack._id),
      name: String(pack._name),
      description: typeof pack.description === 'string' ? pack.description : '',
      author: typeof pack.author === 'string' ? pack.author : '',
      version: typeof pack.version === 'string' ? pack.version : '1.0.0',
      filePath,
      category: 'typography',
      data: (typography as Record<string, unknown>) ?? {},
    },
  };
}

export function validateHighlightPack(raw: unknown, filePath: string): PackValidation {
  const issues: PackIssue[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, issues: [issue('json', '内容不是 JSON 对象')] };
  }
  const pack = commonChecks(raw, 'highlight', issues);
  const colors = validateColorMap(pack.colors, HIGHLIGHT_KEYS, issues, 'colors');
  if (Object.keys(colors).length === 0 && !issues.some((item) => item.code === 'key-invalid' && item.message.includes('colors'))) {
    issues.push(issue('key-invalid', '缺少 colors 对象或内容为空'));
  }
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    issues: [],
    pack: {
      id: String(pack._id),
      name: String(pack._name),
      description: typeof pack.description === 'string' ? pack.description : '',
      author: typeof pack.author === 'string' ? pack.author : '',
      version: typeof pack.version === 'string' ? pack.version : '1.0.0',
      filePath,
      category: 'highlight',
      data: { colors },
    },
  };
}

export function validateCanvasPack(raw: unknown, filePath: string): PackValidation {
  const issues: PackIssue[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, issues: [issue('json', '内容不是 JSON 对象')] };
  }
  const pack = commonChecks(raw, 'canvas', issues);
  const colors = validateColorMap(pack.colors, CANVAS_KEYS, issues, 'colors');
  if (Object.keys(colors).length === 0 && !issues.some((item) => item.code === 'key-invalid' && item.message.includes('colors'))) {
    issues.push(issue('key-invalid', '缺少 colors 对象或内容为空'));
  }
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    issues: [],
    pack: {
      id: String(pack._id),
      name: String(pack._name),
      description: typeof pack.description === 'string' ? pack.description : '',
      author: typeof pack.author === 'string' ? pack.author : '',
      version: typeof pack.version === 'string' ? pack.version : '1.0.0',
      filePath,
      category: 'canvas',
      data: { colors },
    },
  };
}

const PLACEHOLDER_RE = /\{\{\s*[a-zA-Z0-9_]+?\s*\}\}/g;

export function validateTemplatePack(raw: unknown, filePath: string): PackValidation {
  const issues: PackIssue[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, issues: [issue('json', '内容不是 JSON 对象')] };
  }
  const pack = commonChecks(raw, 'template', issues);
  const template = pack.template;
  if (typeof template !== 'string' || !template.trim()) {
    issues.push(issue('key-invalid', 'template 必须是非空字符串'));
  } else if (template.length > 50_000) {
    issues.push(issue('key-invalid', 'template 过大（>50 KB），不适合作为模板'));
  } else if (!PLACEHOLDER_RE.test(template)) {
    issues.push(issue('key-invalid', '建议包含至少一个占位符，如 {{title}}、{{date}}'));
  }
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    issues: [],
    pack: {
      id: String(pack._id),
      name: String(pack._name),
      description: typeof pack.description === 'string' ? pack.description : '',
      author: typeof pack.author === 'string' ? pack.author : '',
      version: typeof pack.version === 'string' ? pack.version : '1.0.0',
      filePath,
      category: 'template',
      data: { template },
    },
  };
}
