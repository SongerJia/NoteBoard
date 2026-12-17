// 标签体系（名字为键）——纯解析与树构建，零副作用，供 store / 索引 / UI 复用。
//
// 规则对齐主流笔记产品：
//  - 行内 `#tag` / `#父/子`（`/` 表示层级），标签不预先创建，出现即存在；
//  - frontmatter `tags:`（数组 / 行内逗号 / 列表式）与行内标签取并集去重；
//  - 代码块、行内代码、`#fff` 颜色、`# ` 标题 不算标签；
//  - 大小写不敏感归并，展示保留首次写法。

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/** 分离 frontmatter 与正文（无 frontmatter 时 fm 为空串）。 */
export function splitFrontmatter(text: string): { fm: string; body: string } {
  const m = FRONTMATTER_RE.exec(text ?? '');
  if (!m) return { fm: '', body: text ?? '' };
  return { fm: m[1], body: text.slice(m[0].length) };
}

const TAG_CHAR = /[\p{L}\p{N}_/\-]/u;

/** 去掉围栏代码块与行内代码，避免代码里的 `#` 被当标签。 */
function stripCode(body: string): string {
  let out = body.replace(/```[\s\S]*?```/g, ' ').replace(/~~~[\s\S]*?~~~/g, ' ');
  out = out.replace(/`[^`\n]*`/g, ' ');
  return out;
}

function normalizeName(raw: string): string {
  return raw.replace(/^#+/, '').trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
}

function isHexColor(name: string): boolean {
  return /^[0-9a-fA-F]{3,8}$/.test(name);
}

function isValidTag(name: string): boolean {
  if (!name) return false;
  if (name.includes(' ')) return false;
  if (isHexColor(name)) return false;
  return [...name].every((c) => TAG_CHAR.test(c));
}

/** 从正文解析行内 `#tag`（不处理 frontmatter）。返回归一化标签名（保留原大小写）。 */
export function parseInlineTags(body: string): string[] {
  const text = stripCode(body);
  const re = /#([\p{L}\p{N}_/\-]+)/gu;
  const seen = new Set<string>();
  const result: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index;
    const prev = start > 0 ? text[start - 1] : '';
    // `#` 前若仍是 ASCII 字母/数字/_/-/ 或 `#`/`&`（URL fragment、C#、实体），不是新标签起点。
    // 中文/标点/空格/行首作为边界是允许的：中文正文里「话题#标签」也应识别为标签。
    if (prev && (/[A-Za-z0-9_\/\-]/.test(prev) || prev === '#' || prev === '&')) continue;
    const name = normalizeName(m[1]);
    if (!isValidTag(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

/** 在纯文本中定位行内 `#tag` 的区间（用于正文 chip 装饰）。from/to 为相对文本偏移。 */
export interface InlineTagRange { from: number; to: number; name: string }
export function findInlineTagRanges(text: string): InlineTagRange[] {
  const re = /#([\p{L}\p{N}_/\-]+)/gu;
  const out: InlineTagRange[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index;
    const prev = start > 0 ? text[start - 1] : '';
    if (prev && (/[A-Za-z0-9_/\\-]/.test(prev) || prev === '#' || prev === '&')) continue;
    const name = normalizeName(m[1]);
    if (!isValidTag(name)) continue;
    out.push({ from: start, to: start + m[0].length, name });
  }
  return out;
}

/** 从文档源码中移除某个标签引用（正文精确 `#name` + frontmatter 的 tags 项）。返回是否改动。 */
export function removeTagFromMarkdown(text: string, name: string): { content: string; changed: boolean } {
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  if (!lower) return { content: text, changed: false };
  let changed = false;
  const { fm, body } = splitFrontmatter(text);
  const esc = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const inlineRe = new RegExp(`#${esc}(?![\\p{L}\\p{N}_/\\-])`, 'gu');
  const newBody = body.replace(inlineRe, () => { changed = true; return ''; });
  let newFm = fm;
  const nl = fm.includes('\r\n') ? '\r\n' : '\n';
  if (fm) {
    const lines = fm.split(/\r?\n/);
    const out: string[] = [];
    let inTagsList = false;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const inline = /^(\s*tags?\s*:\s*)(.*)$/i.exec(line);
      if (inline) {
        const prefix = inline[1];
        let val = inline[2].trim();
        if (val.startsWith('[')) {
          let buf = val; let j = i;
          while (!buf.includes(']') && j + 1 < lines.length) { j += 1; buf += ' ' + lines[j].trim(); }
          const inner = buf.replace(/^\[/, '').replace(/\].*$/, '');
          const items = inner.split(',').map((s) => s.trim()).filter(Boolean);
          const kept = items.filter((it) => it.replace(/^["']|["']$/g, '').trim().toLowerCase() !== lower);
          if (kept.length !== items.length) changed = true;
          out.push(`${prefix}[${kept.join(', ')}]`);
          i = j;
        } else if (val) {
          const items = val.split(',').map((s) => s.trim()).filter(Boolean);
          const kept = items.filter((it) => it.toLowerCase() !== lower);
          if (kept.length !== items.length) changed = true;
          out.push(`${prefix}${kept.join(', ')}`);
        } else {
          out.push(line);
          inTagsList = true;
        }
        continue;
      }
      if (inTagsList) {
        const item = /^\s*-\s*(.+)$/.exec(line);
        if (item) {
          if (item[1].replace(/^["']|["']$/g, '').trim().toLowerCase() === lower) { changed = true; continue; }
          out.push(line); continue;
        }
        inTagsList = false;
      }
      out.push(line);
    }
    newFm = out.join(nl);
  }
  if (!changed) return { content: text, changed: false };
  return { content: fm ? `---${nl}${newFm}${nl}---${nl}${newBody}` : newBody, changed: true };
}

/** 解析 frontmatter 的 `tags:`（支持 `[a, b]` / `a, b` / `- a` 列表）。 */
export function parseFrontmatterTags(fm: string): string[] {
  if (!fm) return [];
  const lines = fm.split(/\r?\n/);
  const result: string[] = [];
  const seen = new Set<string>();
  const push = (n: string) => {
    const name = normalizeName(n.replace(/^["']|["']$/g, '').trim());
    if (!isValidTag(name)) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(name);
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const inline = /^tags?\s*:\s*(.*)$/i.exec(line);
    if (!inline) continue;
    let rest = inline[1].trim();
    if (rest.startsWith('[')) {
      // 行内数组（可能跨行，简单累积到闭合 ]）
      let buf = rest;
      let j = i;
      while (!buf.includes(']') && j + 1 < lines.length) { j += 1; buf += ' ' + lines[j].trim(); }
      rest = buf.replace(/^\[/, '').replace(/\].*$/, '');
      rest.split(',').forEach(push);
    } else if (rest.length > 0) {
      rest.split(',').forEach(push);
    } else {
      // 列表式：后续以 `- ` 或缩进的项目
      let j = i + 1;
      while (j < lines.length) {
        const item = /^\s*-\s*(.+)$/.exec(lines[j]);
        if (!item) break;
        push(item[1]);
        j += 1;
      }
    }
  }
  return result;
}

/** 文档标签 = frontmatter tags ∪ 行内 #tag（去重，保留首次写法）。 */
export function extractDocTags(text: string): string[] {
  const { fm, body } = splitFrontmatter(text ?? '');
  const out: string[] = [];
  const seen = new Set<string>();
  for (const name of [...parseFrontmatterTags(fm), ...parseInlineTags(body)]) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export interface TagTreeNode {
  name: string;      // 当前段名
  full: string;      // 全路径（a/b/c）
  count: number;     // 直接命中该标签的文档数
  total: number;     // 含子级汇总
  children: TagTreeNode[];
}

/** 由「标签名 + 命中数」构建层级树（按 `/` 分段），child 计数向上汇总。 */
export function buildTagTree(entries: Array<{ name: string; count: number }>): TagTreeNode[] {
  const roots: TagTreeNode[] = [];
  const index = new Map<string, TagTreeNode>();
  // 先按名字排序，保证同级稳定
  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));
  for (const { name, count } of sorted) {
    const parts = name.split('/').filter(Boolean);
    let parentList = roots;
    let prefix = '';
    for (let i = 0; i < parts.length; i += 1) {
      const seg = parts[i];
      prefix = prefix ? `${prefix}/${seg}` : seg;
      let node = index.get(prefix);
      if (!node) {
        node = { name: seg, full: prefix, count: 0, total: 0, children: [] };
        index.set(prefix, node);
        parentList.push(node);
      }
      if (i === parts.length - 1) node.count += count;
      parentList = node.children;
    }
  }
  const rollup = (nodes: TagTreeNode[]): number => {
    let sum = 0;
    for (const n of nodes) {
      n.total = n.count + rollup(n.children);
      sum += n.total;
    }
    return sum;
  };
  rollup(roots);
  return roots;
}