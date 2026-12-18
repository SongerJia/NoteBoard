// NoteBoard frontmatter 属性（键值）解析与编辑
// 只处理 Markdown 顶部 `--- ... ---` 里最简单的 `key: value` 与 `key:\n  - item` 列表；
// 更复杂的嵌套 YAML 原样保留为文本，避免破坏用户手写的结构。

export interface FrontmatterProp {
  key: string;
  /** 显示值：列表以 ', ' 连接 */
  value: string;
  /** 原值是否为列表 */
  isList: boolean;
  /** 原始行块（供原样回写） */
  raw: string[];
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function stripQuotes(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

/** 把 frontmatter 文本解析为属性列表（保持顺序） */
export function parseFrontmatterProps(fmText: string): FrontmatterProp[] {
  const lines = fmText.split(/\r?\n/);
  const props: FrontmatterProp[] = [];
  let current: FrontmatterProp | null = null;
  const flush = () => {
    if (current) {
      const items: string[] = [];
      const raw = current.raw.slice(1);
      const firstRaw = current.raw[0].replace(/^[^:]*:\s?/, '').trim();
      let inlineArray = false;
      if (firstRaw.startsWith('[') && firstRaw.endsWith(']')) {
        inlineArray = true;
        const inner = firstRaw.slice(1, -1).trim();
        if (inner) items.push(...inner.split(',').map((s) => stripQuotes(s)).filter(Boolean));
      } else if (firstRaw) {
        items.push(stripQuotes(firstRaw));
      }
      for (const line of raw) {
        const m = /^\s*-\s+(.*)$/.exec(line);
        if (m) items.push(stripQuotes(m[1]));
      }
      current.isList = inlineArray || (items.length > 0 && !firstRaw);
      current.value = items.join(', ');
      props.push(current);
      current = null;
    }
  };
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s*-\s+/.test(line) && current) {
      current.raw.push(line);
      continue;
    }
    const m = /^([^:#][^:]*):\s*(.*)$/.exec(line);
    if (m) {
      flush();
      current = { key: m[1].trim(), value: stripQuotes(m[2]), isList: false, raw: [line] };
      continue;
    }
    if (current) current.raw.push(line);
  }
  flush();
  return props;
}

/** 从完整 Markdown 文本解析 frontmatter 属性；没有 frontmatter 返回空数组 */
export function parseDocProperties(text: string): FrontmatterProp[] {
  const m = FRONTMATTER_RE.exec(text ?? '');
  if (!m) return [];
  return parseFrontmatterProps(m[1]);
}

function splitDoc(text: string): { fm: string; body: string; has: boolean; nl: string } {
  const m = FRONTMATTER_RE.exec(text ?? '');
  if (!m) return { fm: '', body: text ?? '', has: false, nl: '\n' };
  const nl = /\r\n/.test(text) ? '\r\n' : '\n';
  return { fm: m[1], body: text.slice(m[0].length), has: true, nl };
}

/** 把属性值序列化：含 `,` 或 `[` 开头的按内联数组写法，否则纯文本 */
function formatValue(value: string): string {
  const v = value.trim();
  if (v.startsWith('[') || v.includes('\n')) return v;
  return v;
}

/**
 * 写入/更新/删除一个 frontmatter 属性。
 * @param value 传 null 表示删除该键
 * 返回新的完整 Markdown 文本（未变化时返回原文）。
 */
export function setFrontmatterProp(text: string, key: string, value: string | null): string {
  const k = key.trim();
  if (!k) return text;
  const { fm, body, has, nl } = splitDoc(text);
  const lines = has ? fm.split(/\r?\n/) : [];
  const isThisKey = (line: string) => {
    const m = /^([^:#][^:]*):/.exec(line);
    return m ? m[1].trim() === k : false;
  };

  // 找到该键的行块（自身行 + 后续的缩进/列表行）
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (isThisKey(lines[i])) { start = i; break; }
  }
  let blockEnd = start;
  if (start >= 0) {
    blockEnd = start + 1;
    while (blockEnd < lines.length && (/^\s+\S/.test(lines[blockEnd]) || /^\s*-\s+/.test(lines[blockEnd]))) blockEnd++;
  }

  const next: string[] = [...lines];
  if (value === null) {
    if (start >= 0) next.splice(start, blockEnd - start);
  } else {
    const newLine = `${k}: ${formatValue(value)}`;
    if (start >= 0) next.splice(start, blockEnd - start, newLine);
    else next.push(newLine);
  }

  if (next.length === 0) {
    // 删空了 → 去掉整个 frontmatter 块
    return body;
  }
  const fmOut = next.join(nl);
  return `---${nl}${fmOut}${nl}---${nl}${body}`;
}

/** 属性名合法性（避免冒号/换行破坏 frontmatter） */
export function isValidPropKey(key: string): boolean {
  const k = key.trim();
  return k.length > 0 && !/[:#\r\n]/.test(k);
}