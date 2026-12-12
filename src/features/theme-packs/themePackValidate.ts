// 主题包校验：schema / id / scheme / 134 token 完整性 / 值白名单 / 对比度
// 对比度复用 core/theme 的 TEXT_PAIRS、UI_PAIRS 与 contrastRatio，与内置主题同一把尺

import { TEXT_PAIRS, UI_PAIRS, REQUIRED_TOKENS } from '../../core/theme/tokens';
import { contrastRatio } from '../../core/theme/contrast';
import { THEMES } from '../../core/theme/themes';
import { THEME_PACK_SCHEMA, type ThemePackFile, type ThemePackIssue, type ThemePackValidation } from './themePackTypes';

const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
const TOKEN_NAME_RE = /^--[a-z0-9-]+$/;
// preview 必须是真的颜色（菜单圆点要能画出来）
const COLOR_RE = /^#[0-9a-fA-F]{3,8}$|^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/;
// token 值：允许颜色、transparent、rgb 三元组、var(--x) 与 box-shadow 这类纯本地取值，
// 但禁止任何可外联/可执行/可越界的写法（url、@import、expression、javascript:、分号、花括号、注释）
const UNSAFE_RE = /url\s*\(|@import|expression\s*\(|javascript:|[;{}]|\/\*|<\s*script/i;
const SAFE_VALUE_RE = /^[#a-zA-Z0-9(),.%\s/-]+$/;

/** 主题包可覆盖的版式变量白名单：只开放圆角、字体、阴影 */
const STYLE_KEYS = new Set([
  '--radius-sm',
  '--radius-md',
  '--radius-lg',
  '--radius-xl',
  '--ui-font-family',
  '--content-font-family',
  '--shadow-sm',
  '--shadow-md',
  '--shadow-lg',
  '--format-icon-mix',
  // 代码块 / 行内代码 / 引用 / 表格 / 链接 / 分割线等版式细节
  '--code-block-radius',
  '--code-block-border-width',
  '--code-block-border-color',
  // 注意：代码块顶栏底色归「高亮包」(code-block-bg) 所有，主题不再开放该键
  '--inline-code-radius',
  '--blockquote-bar-width',
  '--blockquote-bar-color',
  '--table-header-bg',
  '--link-decoration',
  '--hr-color',
]);
const RADIUS_RE = /^(0|[0-9]{1,2}(?:\.[0-9])?)(px|rem)$/;
const FONT_RE = /^[A-Za-z0-9\u4e00-\u9fa5 ,'._-]+$/;
const SHADOW_RE = /^(none|[-#a-zA-Z0-9(),.%\s/]+)$/;
const PERCENT_RE = /^[0-9]{1,3}%$/;
/** 颜色类版式值：hex / rgb(a) / transparent / var(--x) */
const COLOR_VAR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\)|transparent|var\(--[a-z0-9-]+\))$/;
const BORDER_WIDTH_RE = /^(0|1|2|3|4|5)px$/;
const LINK_DECORATION_RE = /^(none|underline)$/;

/** 颜色类版式值（不允许 url / 表达式等） */
function isColorVarValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 64 && COLOR_VAR_RE.test(trimmed) && !UNSAFE_RE.test(trimmed);
}

function isBorderWidthValue(value: string): boolean {
  return BORDER_WIDTH_RE.test(value.trim());
}

function isPercentValue(value: string): boolean {
  const trimmed = value.trim();
  return PERCENT_RE.test(trimmed) && Number.parseInt(trimmed, 10) <= 100;
}

function isRadiusValue(value: string): boolean {
  const matched = RADIUS_RE.exec(value.trim());
  if (!matched) return false;
  const number = Number(matched[1]);
  return matched[2] === 'px' ? number <= 24 : number <= 1.5;
}

function isFontValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 160 && FONT_RE.test(trimmed);
}

function isShadowValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 && SHADOW_RE.test(trimmed) && !UNSAFE_RE.test(trimmed);
}

/** 校验可选 style 段；非法键与非法值都汇总成一条 issue */
function validateStyle(style: unknown, issues: ThemePackIssue[]): Record<string, string> {
  if (style === undefined) return {};
  if (!style || typeof style !== 'object' || Array.isArray(style)) {
    issues.push(issue('style-invalid', 'style 必须是对象'));
    return {};
  }

  const result: Record<string, string> = {};
  const unknownKeys: string[] = [];
  const badValues: string[] = [];

  for (const [key, raw] of Object.entries(style as Record<string, unknown>)) {
    if (!STYLE_KEYS.has(key)) {
      unknownKeys.push(key);
      continue;
    }
    if (typeof raw !== 'string') {
      badValues.push(`${key}（不是字符串）`);
      continue;
    }
    const valid = key.startsWith('--radius') || key.endsWith('-radius')
      ? isRadiusValue(raw)
      : key.endsWith('-border-width') || key.endsWith('-bar-width')
        ? isBorderWidthValue(raw)
        : key === '--link-decoration'
          ? LINK_DECORATION_RE.test(raw.trim())
          : key.includes('font')
            ? isFontValue(raw)
            : key === '--format-icon-mix'
              ? isPercentValue(raw)
              : key.endsWith('-color') || key.endsWith('-bg') || key === '--hr-color'
                ? isColorVarValue(raw)
                : isShadowValue(raw);
    if (!valid) {
      badValues.push(`${key}=${raw}`);
      continue;
    }
    result[key] = raw.trim();
  }

  if (unknownKeys.length) {
    issues.push(issue('style-invalid', `style 含不支持的键：${unknownKeys.join('、')}`, unknownKeys));
  }
  if (badValues.length) {
    issues.push(issue('style-invalid', `style 值不合法：${badValues.join('、')}`, badValues));
  }
  return result;
}

/** preview 用：必须是合法颜色 */
export function isValidColorValue(value: unknown): value is string {
  return typeof value === 'string' && COLOR_RE.test(value.trim());
}

/** token 值用：安全且可落进 CSS 变量 */
export function isSafeThemeTokenValue(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (UNSAFE_RE.test(trimmed)) return false;
  return SAFE_VALUE_RE.test(trimmed);
}

function issue(code: ThemePackIssue['code'], message: string, items?: string[]): ThemePackIssue {
  return { code, message, items };
}

/**
 * 校验一个已解析的 JSON 对象。
 * 该函数是纯函数：不读写 DOM、不落盘，可直接单测。
 */
export function validateThemePack(raw: unknown, filePath: string): ThemePackValidation {
  const issues: ThemePackIssue[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, issues: [issue('json', '主题包内容不是一个 JSON 对象')] };
  }
  const pack = raw as Partial<ThemePackFile>;

  if (pack.schema !== THEME_PACK_SCHEMA) {
    issues.push(issue('schema', `schema 必须为 ${THEME_PACK_SCHEMA}，当前为 ${String(pack.schema)}`));
  }

  const id = typeof pack.id === 'string' ? pack.id.trim() : '';
  if (!ID_RE.test(id)) {
    issues.push(issue('id', 'id 只允许小写字母、数字与连字符，长度 2–32'));
  } else if (id in THEMES) {
    issues.push(issue('id', `id「${id}」与内置主题冲突`));
  }

  const name = typeof pack.name === 'string' ? pack.name.trim() : '';
  if (!name) issues.push(issue('name', 'name 不能为空'));

  const scheme = pack.scheme;
  if (scheme !== 'light' && scheme !== 'dark') {
    issues.push(issue('scheme', 'scheme 只能是 light 或 dark'));
  }

  const preview = pack.preview;
  if (!preview || typeof preview !== 'object' || !isValidColorValue(preview.bg) || !isValidColorValue(preview.accent)) {
    issues.push(issue('preview', 'preview.bg 与 preview.accent 必须是合法颜色'));
  }

  const styleVars = validateStyle(pack.style, issues);

  const tokens = pack.tokens;
  if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) {
    issues.push(issue('tokens-missing', '缺少 tokens 对象'));
  } else {
    const keys = Object.keys(tokens);
    const missing = REQUIRED_TOKENS.filter((token) => !(token in tokens));
    if (missing.length) {
      issues.push(issue('tokens-missing', `缺少 ${missing.length} 个必需 token`, missing));
    }

    const badName = keys.filter((key) => !TOKEN_NAME_RE.test(key));
    if (badName.length) {
      issues.push(issue('tokens-extra', `${badName.length} 个键名不合法`, badName));
    }

    const badValue = keys.filter((key) => !isSafeThemeTokenValue((tokens as Record<string, unknown>)[key]));
    if (badValue.length) {
      issues.push(
        issue('value-invalid', `${badValue.length} 个值超出安全范围（禁止 url()/@import/表达式/分号/花括号）`, badValue),
      );
    }

    // 对比度：只有双方都合法时才计算，避免把「值非法」重复报成「对比度不足」
    if (!missing.length && !badValue.length) {
      const failedText: string[] = [];
      for (const [fg, bg] of TEXT_PAIRS) {
        try {
          const ratio = contrastRatio(tokens[fg], tokens[bg]);
          if (ratio < 4.5) failedText.push(`${fg} / ${bg} = ${ratio.toFixed(2)}（需 ≥4.5）`);
        } catch {
          failedText.push(`${fg} / ${bg} 无法计算`);
        }
      }
      if (failedText.length) {
        issues.push(issue('contrast', `${failedText.length} 组正文对比度不达标`, failedText));
      }

      const failedUi: string[] = [];
      for (const [fg, bg] of UI_PAIRS) {
        try {
          const ratio = contrastRatio(tokens[fg], tokens[bg]);
          if (ratio < 3) failedUi.push(`${fg} / ${bg} = ${ratio.toFixed(2)}（需 ≥3.0）`);
        } catch {
          failedUi.push(`${fg} / ${bg} 无法计算`);
        }
      }
      if (failedUi.length) {
        issues.push(issue('contrast', `${failedUi.length} 组指示器对比度不达标`, failedUi));
      }
    }
  }

  if (issues.length) return { ok: false, issues };

  return {
    ok: true,
    issues: [],
    pack: {
      selectionId: `pack:${id}`,
      id,
      name,
      description: typeof pack.description === 'string' ? pack.description : '',
      author: typeof pack.author === 'string' ? pack.author : '',
      version: typeof pack.version === 'string' ? pack.version : '',
      scheme: scheme as 'light' | 'dark',
      preview: { bg: preview!.bg.trim(), accent: preview!.accent.trim() },
      tokens: { ...(tokens as Record<string, string>) },
      style: styleVars,
      filePath,
    },
  };
}

/** 解析文本并校验；JSON 语法错误单独归类 */
export function parseAndValidateThemePack(text: string, filePath: string): ThemePackValidation {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      issues: [issue('json', `不是合法 JSON：${error instanceof Error ? error.message : String(error)}`)],
    };
  }
  return validateThemePack(raw, filePath);
}
