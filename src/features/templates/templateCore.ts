// NoteBoard 模板变量渲染（纯函数）
//
// 支持变量：{{date}}、{{date:YYYY-MM-DD}}、{{time}}、{{time:HH:mm}}、{{datetime}}、
//           {{title}}（新建文档时的标题/模板名）、{{clipboard}}（当前剪贴板，可缺省）。
// 其它未知 {{xxx}} 原样保留，不误伤用户正文。

export interface TemplateContext {
  title?: string;
  date?: Date;
  clipboard?: string;
}

const pad = (n: number) => `${n}`.padStart(2, '0');

/** 简单的日期格式化：YYYY MM DD HH mm ss */
export function formatDate(date: Date, pattern: string): string {
  return pattern
    .replace(/YYYY/g, `${date.getFullYear()}`)
    .replace(/MM/g, pad(date.getMonth() + 1))
    .replace(/DD/g, pad(date.getDate()))
    .replace(/HH/g, pad(date.getHours()))
    .replace(/mm/g, pad(date.getMinutes()))
    .replace(/ss/g, pad(date.getSeconds()));
}

export function renderTemplate(text: string, ctx: TemplateContext = {}): string {
  const date = ctx.date ?? new Date();
  const values: Record<string, string> = {
    title: ctx.title ?? '',
    clipboard: ctx.clipboard ?? '',
    date: formatDate(date, 'YYYY-MM-DD'),
    time: formatDate(date, 'HH:mm'),
    datetime: formatDate(date, 'YYYY-MM-DD HH:mm'),
  };
  return text.replace(/\{\{\s*([a-zA-Z]+)(?::([^}]+))?\s*\}\}/g, (match, name: string, pattern?: string) => {
    const key = name.toLowerCase();
    if (key !== 'date' && key !== 'time' && key !== 'datetime' && key !== 'title' && key !== 'clipboard') return match;
    if (pattern && (key === 'date' || key === 'time' || key === 'datetime')) return formatDate(date, pattern);
    return values[key];
  });
}