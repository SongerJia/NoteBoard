// 标签管理：标签定义 + 文档标签归属（本地持久化，避免动 Rust 设置模型）

import { create } from 'zustand';

export interface Tag {
  id: string;
  name: string;
  color: string;
}

const STORE_KEY = 'nb.tags';

function load(): { tags: Tag[]; docTags: Record<string, string[]> } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { tags: [], docTags: {} };
    const parsed = JSON.parse(raw);
    return {
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      docTags: parsed.docTags && typeof parsed.docTags === 'object' ? parsed.docTags : {},
    };
  } catch {
    return { tags: [], docTags: {} };
  }
}

function save(state: { tags: Tag[]; docTags: Record<string, string[]> }) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

interface TagsState {
  tags: Tag[];
  docTags: Record<string, string[]>;
  managerOpen: boolean;
  /** 按标签浏览面板开关 */
  browseOpen: boolean;
  addTag: (name: string, color: string) => Tag;
  updateTag: (id: string, patch: Partial<Omit<Tag, 'id'>>) => void;
  removeTag: (id: string) => void;
  setDocTags: (path: string, tagIds: string[]) => void;
  getDocTags: (path: string) => Tag[];
  /** 合并标签：把 source 的全部文档归属转移到 target，并删除 source */
  mergeTags: (sourceId: string, targetId: string) => void;
  setManagerOpen: (open: boolean) => void;
  setBrowseOpen: (open: boolean) => void;
}

function createTag(name: string, color: string): Tag {
  return {
    id: `tag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    color,
  };
}

const initial = load();

export const useTagsStore = create<TagsState>((set, get) => ({
  tags: initial.tags,
  docTags: initial.docTags,
  managerOpen: false,
  browseOpen: false,

  setManagerOpen: (open) => set({ managerOpen: open }),
  setBrowseOpen: (open) => set({ browseOpen: open }),

  addTag: (name, color) => {
    const tag = createTag(name.trim(), color);
    set((state) => {
      const next = { ...state, tags: [...state.tags, tag] };
      save(next);
      return next;
    });
    return tag;
  },

  updateTag: (id, patch) => {
    set((state) => {
      const tags = state.tags.map((tag) => (tag.id === id ? { ...tag, ...patch } : tag));
      const next = { ...state, tags };
      save(next);
      return next;
    });
  },

  removeTag: (id) => {
    set((state) => {
      const tags = state.tags.filter((tag) => tag.id !== id);
      const docTags = Object.fromEntries(
        Object.entries(state.docTags).map(([path, ids]) => [path, ids.filter((tagId) => tagId !== id)]),
      );
      const next = { tags, docTags };
      save(next);
      return next;
    });
  },

  setDocTags: (path, tagIds) => {
    set((state) => {
      const next = { ...state, docTags: { ...state.docTags, [path]: tagIds } };
      save(next);
      return next;
    });
  },

mergeTags: (sourceId, targetId) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    set((state) => {
      const tags = state.tags.filter((tag) => tag.id !== sourceId);
      const docTags: Record<string, string[]> = {};
      for (const [path, ids] of Object.entries(state.docTags)) {
        if (!ids.includes(sourceId)) {
          docTags[path] = ids;
          continue;
        }
        // 合并：去掉源标签、补上目标标签，并去重
        docTags[path] = Array.from(new Set([...ids.filter((id) => id !== sourceId), targetId]));
      }
      save({ tags, docTags });
      return { tags, docTags };
    });
  },

  getDocTags: (path) =>
    get().docTags[path]?.map((id) => get().tags.find((tag) => tag.id === id)).filter(Boolean) as Tag[],
}));
