// 快捷键注册表可枚举（速查浮层数据来源）

import { afterEach, describe, expect, it } from 'vitest';
import { getShortcutList, registerShortcut } from '../../src/core/shortcuts';

const disposers: Array<() => void> = [];

afterEach(() => {
  while (disposers.length) disposers.pop()?.();
});

describe('getShortcutList', () => {
  it('包含已注册的快捷键与描述', () => {
    disposers.push(
      registerShortcut({ key: 'Ctrl+Shift+9', action: () => {}, scope: 'global', description: '测试用快捷键' }),
    );
    const list = getShortcutList();
    const hit = list.find((item) => item.key === 'Ctrl+Shift+9');
    expect(hit).toMatchObject({ description: '测试用快捷键', scope: 'global' });
  });

  it('注销后从列表移除', () => {
    const dispose = registerShortcut({ key: 'Ctrl+Shift+8', action: () => {}, scope: 'editor', description: '临时' });
    expect(getShortcutList().some((item) => item.key === 'Ctrl+Shift+8')).toBe(true);
    dispose();
    expect(getShortcutList().some((item) => item.key === 'Ctrl+Shift+8')).toBe(false);
  });

  it('返回副本，不影响注册表内部结构', () => {
    disposers.push(registerShortcut({ key: 'Ctrl+Shift+7', action: () => {}, scope: 'global', description: '只读' }));
    const list = getShortcutList();
    const first = list.find((item) => item.key === 'Ctrl+Shift+7')!;
    first.description = '被篡改';
    expect(getShortcutList().find((item) => item.key === 'Ctrl+Shift+7')?.description).toBe('只读');
  });
});