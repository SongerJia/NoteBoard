// 批量标签弹窗：全部已带则整体移除，否则整体补齐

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
    docTags: { '/n/a.md': ['a'], '/n/b.md': [] },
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

function clickText(text: string): void {
  const button = Array.from(document.querySelectorAll('button')).find((btn) => btn.textContent?.includes(text));
  if (!button) throw new Error(`未找到按钮：${text}`);
  button.click();
}

it('部分已带时点击补齐到全部文件', async () => {
  await act(async () => {
    root.render(<FileTagDialog isOpen paths={['/n/a.md', '/n/b.md']} onClose={onClose} />);
  });

  await act(async () => clickText('工作'));

  const state = useTagsStore.getState();
  expect(state.docTags['/n/a.md']).toEqual(['a']);
  expect(state.docTags['/n/b.md']).toEqual(['a']);
});

it('全部已带时再次点击整体移除', async () => {
  useTagsStore.setState({ docTags: { '/n/a.md': ['a'], '/n/b.md': ['a'] } });
  await act(async () => {
    root.render(<FileTagDialog isOpen paths={['/n/a.md', '/n/b.md']} onClose={onClose} />);
  });

  await act(async () => clickText('工作'));

  const state = useTagsStore.getState();
  expect(state.docTags['/n/a.md']).toEqual([]);
  expect(state.docTags['/n/b.md']).toEqual([]);
});

it('新建标签会应用到全部文件', async () => {
  await act(async () => {
    root.render(<FileTagDialog isOpen paths={['/n/a.md', '/n/b.md']} onClose={onClose} />);
  });

  const input = document.querySelector('input') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, '读书');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => clickText('新建并应用到全部'));

  const state = useTagsStore.getState();
  const created = state.tags.find((tag) => tag.name === '读书');
  expect(created).toBeTruthy();
  expect(state.docTags['/n/a.md']).toContain(created!.id);
  expect(state.docTags['/n/b.md']).toContain(created!.id);
});