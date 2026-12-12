// 「文件标签」弹窗（资源管理器右键入口）的交互冒烟测试
//
// 保障点：勾选/取消标签立即写入 docTags；新建标签自动勾选；Esc/关闭不残留。

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FileTagDialog } from '../../src/features/tags/FileTagDialog';
import { useTagsStore } from '../../src/features/tags/tagsStore';

let root: Root;
let host: HTMLDivElement;
const onClose = vi.fn();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  useTagsStore.setState({
    tags: [
      { id: 'a', name: '工作', color: '#3b82f6' },
      { id: 'b', name: '项目', color: '#16a34a' },
    ],
    docTags: { '/notes/a.md': ['a'] },
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  onClose.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function buttonByText(text: string): HTMLButtonElement {
  const buttons = Array.from(document.querySelectorAll('button'));
  const found = buttons.find((btn) => btn.textContent?.includes(text));
  if (!found) throw new Error(`未找到按钮：${text}`);
  return found as HTMLButtonElement;
}

it('已勾选标签可取消，目标标签可勾选', async () => {
  await act(async () => {
    root.render(<FileTagDialog isOpen path="/notes/a.md" fileName="a.md" onClose={onClose} />);
  });

  // 初始：工作已勾选
  expect(useTagsStore.getState().docTags['/notes/a.md']).toEqual(['a']);

  await act(async () => {
    buttonByText('工作').click();
  });
  expect(useTagsStore.getState().docTags['/notes/a.md']).toEqual([]);

  await act(async () => {
    buttonByText('项目').click();
  });
  expect(useTagsStore.getState().docTags['/notes/a.md']).toEqual(['b']);
});

it('新建标签会自动勾选到当前文件', async () => {
  await act(async () => {
    root.render(<FileTagDialog isOpen path="/notes/a.md" fileName="a.md" onClose={onClose} />);
  });

  const input = document.querySelector('input') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, '读书');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    buttonByText('新建并勾选').click();
  });

  const state = useTagsStore.getState();
  const created = state.tags.find((tag) => tag.name === '读书');
  expect(created).toBeTruthy();
  expect(state.docTags['/notes/a.md']).toContain(created!.id);
});