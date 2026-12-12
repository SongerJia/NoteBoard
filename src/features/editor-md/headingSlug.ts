// 标题 slug（TOC 锚点用）
//
// 只保留字母/数字/空白/连字符（\p{L} 覆盖中文），空白转连字符，其余标点去掉。

export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s\u3000]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}