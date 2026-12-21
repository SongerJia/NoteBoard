// 写作统计记录回归测试：常规保存（手动 / 自动）必须把净新增字数写入 nb.stats.daily。
// 背景：此前只有「另存为」路径调用 recordWriting，常规保存只更新基线不记录，
//      导致写作热力图、今日字数、连续天数始终为 0（数据一直是空的）。

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  registerEditorCapabilities,
  resetEditorRegistryForTest,
  bumpDocumentRevision,
} from '@/core/editor/editorRegistry';
import type { EditorCapabilities } from '@/core/editor/editorTypes';
import { saveDocument } from '@/features/editor-code/orchestration/saveDocument';
import { queuedAutoSave } from '@/features/session/documentSession';
import { getBaseline } from '@/features/editor-md/serialize';
import { useDocumentStore } from '@/stores/documentStore';
import { useWindowStore } from '@/stores/windowStore';
import * as ipc from '@/core/ipc/commands';
import { countNonSpaceChars, getTodayChars } from '@/features/stats/writingStats';

vi.mock('@/core/ipc/commands', () => ({
  writeDocument: vi.fn(),
  setDocumentDirty: vi.fn().mockResolvedValue(undefined),
  stashDocuments: vi.fn(),
  deleteStagedFile: vi.fn().mockResolvedValue(undefined),
  registerDocument: vi.fn().mockResolvedValue({ type: 'ok' }),
  unregisterDocument: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ label: 'nb-main' }),
}));

const KEY = 'C:\\t\\stats.md';

/** 可编程的假编辑器能力：flush 返回指定内容/版本 */
function installFakeCaps(docKey: string, initialContent: string, revision = 0) {
  let content = initialContent;
  let rev = revision;
  const caps: EditorCapabilities = {
    docKey,
    instanceId: 'fake-stats',
    getRevision: () => rev,
    flush: async () => {
      const snapshot = { docKey, instanceId: 'fake-stats', revision: rev, content };
      return snapshot;
    },
    focus: () => {},
    getSelectedText: () => '',
    canSuspend: () => false,
  };
  const dispose = registerEditorCapabilities(caps);
  return {
    dispose,
    edit(newContent: string) {
      content = newContent;
      rev = bumpDocumentRevision(docKey);
    },
  };
}

function seedDocument(content: string, savePolicy: 'auto' | 'manual' = 'manual'): void {
  useDocumentStore.getState().upsertFromPayload({
    key: KEY,
    displayName: 'stats.md',
    dirPath: 'C:\\t',
    kind: 'markdown',
    language: 'markdown',
    content,
    encoding: 'utf8',
    eol: 'lf',
    size: content.length,
    mtime: 0,
    readonly: false,
  });
  const doc = useDocumentStore.getState().getDocument(KEY);
  if (doc && doc.savePolicy !== savePolicy) {
    useDocumentStore.setState((s) => ({
      documents: new Map(s.documents.set(KEY, { ...doc, savePolicy })),
    }));
  }
  getBaseline(KEY).updateBaseline(content);
}

describe('常规保存记录写作统计', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useWindowStore.setState({ tabs: [], activeKey: null });
    useDocumentStore.setState({ documents: new Map() });
    resetEditorRegistryForTest();
  });

  it('手动保存（Ctrl+S → saveDocument）记录净新增字数', async () => {
    seedDocument('旧内容abc');
    const fake = installFakeCaps(KEY, '旧内容abc新增的很多内容');
    try {
      vi.mocked(ipc.writeDocument).mockResolvedValue({ ok: true, mtime: 1, size: 0, error: null });
      const ok = await saveDocument(KEY);
      expect(ok).toBe(true);
      const expected =
        countNonSpaceChars('旧内容abc新增的很多内容') - countNonSpaceChars('旧内容abc');
      expect(getTodayChars()).toBe(expected);
    } finally {
      fake.dispose();
    }
  });

  it('自动保存（queuedAutoSave）记录净新增字数', async () => {
    seedDocument('旧内容abc', 'auto');
    const fake = installFakeCaps(KEY, '旧内容abc新增内容');
    try {
      vi.mocked(ipc.writeDocument).mockResolvedValue({ ok: true, mtime: 1, size: 0, error: null });
      await queuedAutoSave(KEY, '旧内容abc新增内容');
      const expected =
        countNonSpaceChars('旧内容abc新增内容') - countNonSpaceChars('旧内容abc');
      expect(getTodayChars()).toBe(expected);
    } finally {
      fake.dispose();
    }
  });

  it('保存内容与基线一致（净增量为 0）时不记录', async () => {
    seedDocument('abc');
    const fake = installFakeCaps(KEY, 'abc');
    try {
      vi.mocked(ipc.writeDocument).mockResolvedValue({ ok: true, mtime: 1, size: 0, error: null });
      await saveDocument(KEY);
      expect(getTodayChars()).toBe(0);
    } finally {
      fake.dispose();
    }
  });
});