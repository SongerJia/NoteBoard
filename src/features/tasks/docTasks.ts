// 从 Markdown 正文提取任务清单项（`- [ ]` / `- [x]`，含有序列表与缩进）
//
// 用途：任务中心「来自当前文档」分区 + 点击定位；只读解析，不改写正文。

export interface DocTaskItem {
  /** 1 起始的行号（源码模式可直接跳转） */
  line: number;
  /** 任务文本（去掉列表标记与复选框） */
  text: string;
  /** 是否已完成 */
  done: boolean;
  /** 缩进宽度（用于显示层级） */
  indent: number;
}

const TASK_LINE = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/;

/** 提取正文中的任务项；忽略空文本项与代码块内的伪任务行 */
export function extractDocTasks(markdown: string): DocTaskItem[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const result: DocTaskItem[] = [];
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // 代码围栏：``` 或 ~~~ 成对出现，中间内容不是任务
    const fenceMatch = /^\s*(```+|~~~+)/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence !== null) continue;

    const match = TASK_LINE.exec(line);
    if (!match) continue;
    const text = match[3].trim();
    if (!text) continue;
    result.push({
      line: i + 1,
      text,
      done: match[2].toLowerCase() === 'x',
      indent: match[1].replace(/\t/g, '    ').length,
    });
  }
  return result;
}

/** 统计：未完成数量（供状态栏/面板标题用） */
export function countOpenDocTasks(items: DocTaskItem[]): number {
  return items.filter((item) => !item.done).length;
}