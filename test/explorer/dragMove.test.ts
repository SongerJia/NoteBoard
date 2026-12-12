// 拖拽移动的目标合法性（纯逻辑）

import { describe, expect, it } from 'vitest';
import { isValidMoveTarget, type DragSource } from '../../src/features/explorer/dragMoveStore';

const fileSource: DragSource = { path: 'C:/notes/a.md', name: 'a.md', isDir: false, parent: 'C:/notes' };
const dirSource: DragSource = { path: 'C:/notes/sub', name: 'sub', isDir: true, parent: 'C:/notes' };

describe('isValidMoveTarget', () => {
  it('不能落在原父目录（原地）', () => {
    expect(isValidMoveTarget(fileSource, 'C:/notes')).toBe(false);
    expect(isValidMoveTarget(dirSource, 'C:/notes')).toBe(false);
  });

  it('文件可以落到任意其它目录', () => {
    expect(isValidMoveTarget(fileSource, 'C:/notes/archive')).toBe(true);
    expect(isValidMoveTarget(fileSource, 'D:/other')).toBe(true);
  });

  it('文件夹不能落到自身或子目录', () => {
    expect(isValidMoveTarget(dirSource, 'C:/notes/sub')).toBe(false);
    expect(isValidMoveTarget(dirSource, 'C:/notes/sub/deep')).toBe(false);
  });

  it('文件夹可以落到同级或其它目录', () => {
    expect(isValidMoveTarget(dirSource, 'C:/notes/archive')).toBe(true);
    expect(isValidMoveTarget(dirSource, 'C:/other')).toBe(true);
  });

  it('兼容反斜杠与末尾斜杠', () => {
    expect(isValidMoveTarget(dirSource, 'C:\\notes\\archive\\')).toBe(true);
    expect(isValidMoveTarget(dirSource, 'C:\\notes\\sub\\deep')).toBe(false);
  });

  it('空目标不合法', () => {
    expect(isValidMoveTarget(fileSource, '')).toBe(false);
  });
});