// 正文待办写回：复选框定位（纯函数部分）
//
// 说明：真正的源码/可视化写回依赖编辑器实例，在 jsdom 下不便完整挂载；
// 这里守住最容易出错的「从一行 Markdown 里定位复选框字符」逻辑。

import { describe, expect, it } from 'vitest';
import { locateCheckbox } from '../../src/features/tasks/toggleDocTask';

describe('locateCheckbox', () => {
  it('未完成任务返回要写入的 x 与字符偏移', () => {
    expect(locateCheckbox('- [ ] 写周报')).toEqual({ index: 3, next: 'x' });
  });

  it('已完成任务（大小写）返回要写入的空格', () => {
    expect(locateCheckbox('- [x] 回邮件')).toEqual({ index: 3, next: ' ' });
    expect(locateCheckbox('1. [X] 已处理')).toEqual({ index: 4, next: ' ' });
  });

  it('缩进/有序列表也按实际位置定位', () => {
    expect(locateCheckbox('    - [ ] 嵌套项')).toEqual({ index: 7, next: 'x' });
    expect(locateCheckbox('  2. [x] 子项')).toEqual({ index: 6, next: ' ' });
  });

  it('没有复选框时返回 null', () => {
    expect(locateCheckbox('- 普通条目')).toBeNull();
    expect(locateCheckbox('正文 [链接](x)')).toBeNull();
  });
});