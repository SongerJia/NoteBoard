// 标签体系 store（名字为键）：文档→标签索引 + 层级树 + 颜色槽 + 改名/合并/删除 + 按标签取文档。
// 颜色：按分配顺序写入持久化槽位，唯一且稳定；改名迁移不变色；删除后再重建得到新槽（换色）。
// 说明：不兼容旧「id + 按路径 docTags + 旧 localStorage」结构。
import { create } from 'zustand';
import { buildTagTree, type TagTreeNode } from './tagIndex';
import { paletteFromName, paletteFromSlot, type TagPalette } from './tagColors';

const DOCS_KEY = 'nb.tags.v2';
const COLORS_KEY = 'nb.tags.colors.v1';

type DocsMap = Record<string, string[]>;

function loadDocs(): DocsMap {
  try { const raw = localStorage.getItem(DOCS_KEY); if (!raw) return {}; const p = JSON.parse(raw); return p && typeof p === 'object' ? p : {}; } catch { return {}; }
}
function loadColors(): { colors: Record<string, TagPalette>; nextSlot: number } {
  try {
    const raw = localStorage.getItem(COLORS_KEY);
    if (!raw) return { colors: {}, nextSlot: 0 };
    const p = JSON.parse(raw);
    return {
      colors: p?.colors && typeof p.colors === 'object' ? p.colors : {},
      nextSlot: typeof p?.nextSlot === 'number' ? p.nextSlot : 0,
    };
  } catch { return { colors: {}, nextSlot: 0 }; }
}
function persistDocs(docs: DocsMap) { try { localStorage.setItem(DOCS_KEY, JSON.stringify(docs)); } catch { /* ignore */ } }
function persistColors(colors: Record<string, TagPalette>, nextSlot: number) { try { localStorage.setItem(COLORS_KEY, JSON.stringify({ colors, nextSlot })); } catch { /* ignore */ } }

function dedupe(names: string[]): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const name of names) { const t = (name ?? '').trim(); if (!t) continue; const k = t.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(t); }
  return out;
}
function dedupeMap(next: DocsMap): DocsMap { const out: DocsMap = {}; for (const [p, names] of Object.entries(next ?? {})) out[p] = dedupe(Array.isArray(names) ? names : []); return out; }

/** 依据当前 docs 里的标签名，补分配缺失颜色、清理已不存在的颜色；并下移 nextSlot。 */
function syncColors(docs: DocsMap, colors: Record<string, TagPalette>, nextSlot: number): { colors: Record<string, TagPalette>; nextSlot: number; changed: boolean } {
  const present = new Set<string>();
  for (const names of Object.values(docs)) for (const n of names) present.add(n.toLowerCase());
  const nextColors: Record<string, TagPalette> = {};
  let slot = nextSlot; let changed = false;
  for (const key of present) {
    if (colors[key]) nextColors[key] = colors[key];
    else { nextColors[key] = paletteFromSlot(slot); slot += 1; changed = true; }
  }
  // 被清理掉的（标签已不存在）颜色不保留：保证“删除后重建”能换到新槽
  if (Object.keys(nextColors).length !== Object.keys(colors).length) changed = true;
  return { colors: nextColors, nextSlot: slot, changed };
}

function replaceTagName(name: string, from: string, to: string): string {
  if (name.toLowerCase() === from.toLowerCase()) return to;
  if (name.toLowerCase().startsWith(from.toLowerCase() + '/')) return to + name.slice(from.length);
  return name;
}

interface TagsState {
  docs: DocsMap;
  colors: Record<string, TagPalette>;
  nextSlot: number;
  managerOpen: boolean;
  browseOpen: boolean;
  setManagerOpen: (open: boolean) => void;
  setBrowseOpen: (open: boolean) => void;
  setDocsIndex: (next: DocsMap) => void;
  setDocTags: (path: string, names: string[]) => void;
  removeDoc: (path: string) => void;
  renameTag: (from: string, to: string) => void;
  mergeTags: (from: string, to: string) => void;
  purgeTag: (name: string) => void;
  getDocsForTag: (name: string, includeChildren?: boolean) => string[];
  getDocsForTags: (names: string[], mode?: 'and' | 'or') => string[];
  getTagEntries: () => Array<{ name: string; count: number }>;
  getTagTree: () => TagTreeNode[];
  colorFor: (name: string) => TagPalette;
}

const initialDocs = loadDocs();
const initialColors = loadColors();
const synced = syncColors(initialDocs, initialColors.colors, initialColors.nextSlot);
if (synced.changed) persistColors(synced.colors, synced.nextSlot);

export const useTagsStore = create<TagsState>((set, get) => {
  const applyDocs = (docs: DocsMap) => {
    const s = syncColors(docs, get().colors, get().nextSlot);
    persistDocs(docs); persistColors(s.colors, s.nextSlot);
    set({ docs, colors: s.colors, nextSlot: s.nextSlot });
  };
  const applyColors = (colors: Record<string, TagPalette>, nextSlot: number) => {
    persistColors(colors, nextSlot); set({ colors, nextSlot });
  };

  return {
    docs: initialDocs,
    colors: synced.colors,
    nextSlot: synced.nextSlot,
    managerOpen: false,
    browseOpen: false,
    setManagerOpen: (open) => set({ managerOpen: open }),
    setBrowseOpen: (open) => set({ browseOpen: open }),

    setDocsIndex: (next) => applyDocs(dedupeMap(next)),
    setDocTags: (path, names) => applyDocs({ ...get().docs, [path]: dedupe(names) }),
    removeDoc: (path) => { if (!get().docs[path]) return; const d = { ...get().docs }; delete d[path]; applyDocs(d); },

    renameTag: (from, to) => {
      const cf = from.trim(); const ct = to.trim();
      if (!cf || !ct || cf.toLowerCase() === ct.toLowerCase()) return;
      const docs: DocsMap = {};
      for (const [p, names] of Object.entries(get().docs)) docs[p] = dedupe(names.map((n) => replaceTagName(n, cf, ct)));
      // 颜色随名字迁移（含子级前缀），保证改名不变色
      const moved: Record<string, TagPalette> = {};
      const oldLower = cf.toLowerCase();
      for (const [key, color] of Object.entries(get().colors)) {
        if (key === oldLower) moved[ct.toLowerCase()] = color;
        else if (key.startsWith(oldLower + '/')) moved[ct.toLowerCase() + key.slice(oldLower.length)] = color;
        else moved[key] = color;
      }
      applyColors(moved, get().nextSlot);
      applyDocs(docs);
    },

    mergeTags: (from, to) => {
      const cf = from.trim(); const ct = to.trim();
      if (!cf || !ct || cf.toLowerCase() === ct.toLowerCase()) return;
      const docs: DocsMap = {};
      for (const [p, names] of Object.entries(get().docs)) docs[p] = dedupe(names.map((n) => (n.toLowerCase() === cf.toLowerCase() ? ct : n)));
      const colors = { ...get().colors }; delete colors[cf.toLowerCase()];
      applyColors(colors, get().nextSlot);
      applyDocs(docs);
    },

    purgeTag: (name) => {
      const lower = name.trim().toLowerCase();
      if (!lower) return;
      const docs: DocsMap = {};
      for (const [p, names] of Object.entries(get().docs)) docs[p] = names.filter((n) => n.toLowerCase() !== lower);
      applyDocs(docs);
    },

    getDocsForTag: (name, includeChildren = false) => {
      const lower = name.trim().toLowerCase(); const result: string[] = [];
      for (const [p, names] of Object.entries(get().docs)) {
        if (names.some((n) => { const ln = n.toLowerCase(); return ln === lower || (includeChildren && ln.startsWith(lower + '/')); })) result.push(p);
      }
      return result;
    },
    getDocsForTags: (names, mode = 'and') => {
      const lowered = names.map((n) => n.trim().toLowerCase()).filter(Boolean);
      if (!lowered.length) return [];
      const result: string[] = [];
      for (const [p, docNames] of Object.entries(get().docs)) {
        const set = new Set(docNames.map((n) => n.toLowerCase()));
        const ok = mode === 'and' ? lowered.every((n) => set.has(n)) : lowered.some((n) => set.has(n));
        if (ok) result.push(p);
      }
      return result;
    },
    getTagEntries: () => {
      const counts = new Map<string, { name: string; count: number }>();
      for (const names of Object.values(get().docs)) {
        const seen = new Set<string>();
        for (const name of names) { const k = name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); const e = counts.get(k); if (e) e.count += 1; else counts.set(k, { name, count: 1 }); }
      }
      return [...counts.values()];
    },
    getTagTree: () => buildTagTree(get().getTagEntries()),
    colorFor: (name) => get().colors[name.toLowerCase()] ?? paletteFromName(name),
  };
});