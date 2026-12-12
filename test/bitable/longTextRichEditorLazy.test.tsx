// 多维表格 Markdown 长文本编辑器「按需加载」边界测试（docs/performance/S21）
//
// 保障点：
// 1. 弹层里的富文本编辑器是 React.lazy 边界：模块解析前显示同高占位，解析后渲染真实组件；
// 2. 非 Markdown 长文本仍走轻量 textarea，不触发富文本链路；
// 3. 加载器幂等。
//
// 说明：真实富文本编辑器依赖 TipTap 的 DOM 能力，在 jsdom 下无法完整挂载，
//      因此这里用替身组件验证「惰性边界与占位切换」这一层，真实编辑能力由
//      test/bitable/longTextEditor.test.ts 与真机验收覆盖。

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/components/Tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/features/bitable/BitableRichTextEditor', () => ({
  BitableRichTextEditor: (props: { value?: string }) => (
    <div data-testid="rich-editor" data-value={props.value ?? ''} />
  ),
  buildLongTextExtensions: () => [],
}));

import { BitableLongTextPopover } from '@/features/bitable/BitableLongTextPopover';
import { loadBitableRichText } from '@/features/bitable/bitableRichTextLoader';

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** 反复让出一轮宏任务，驱动 React 处理已解析的 lazy 模块 */
async function flushUntil(check: () => boolean, rounds = 20): Promise<void> {
  for (let i = 0; i < rounds && !check(); i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

it('Markdown 长文本：先显示占位，模块解析后渲染编辑组件', async () => {
  await act(async () => {
    root.render(
      <BitableLongTextPopover
        column={{ id: 'note', key: 'note', name: '备注', type: 'longText' }}
        value="原草稿"
        config={{ displayMode: 'full', markdown: true }}
        onCommit={() => {}}
        onClose={() => {}}
      />,
    );
  });

  await flushUntil(() => document.querySelector('[data-testid="rich-editor"]') !== null);

  const editor = document.querySelector('[data-testid="rich-editor"]');
  expect(editor).not.toBeNull();
  expect(editor?.getAttribute('data-value')).toBe('原草稿');
  // 解析完成后占位应移除
  expect(document.querySelector('[aria-busy="true"]')).toBeNull();
});

it('非 Markdown 长文本：走 textarea，不渲染富文本组件', async () => {
  await act(async () => {
    root.render(
      <BitableLongTextPopover
        column={{ id: 'plain', key: 'plain', name: '备注', type: 'longText' }}
        value="纯文本"
        config={{ displayMode: 'full', markdown: false }}
        onCommit={() => {}}
        onClose={() => {}}
      />,
    );
  });

  expect(document.querySelector('textarea')).not.toBeNull();
  expect(document.querySelector('[data-testid="rich-editor"]')).toBeNull();
});

it('加载器幂等：重复调用返回同一模块', async () => {
  const first = await loadBitableRichText();
  const second = await loadBitableRichText();
  expect(second).toBe(first);
  expect(typeof first.BitableRichTextEditor).toBe('function');
});