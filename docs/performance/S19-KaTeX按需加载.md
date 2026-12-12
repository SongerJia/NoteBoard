# S19 · KaTeX 按需加载（首次 Markdown −255 KiB）

日期：2026-12-12。分支：`feature/theme-packs`。前置：S17 统计发现 KaTeX 进入 Markdown 静态闭包。

## 1 问题与根因

S17 实测「首次 Markdown」新增 2057.5 KiB，其中 `katex-*.js` 占 261.5 KiB。计划文档要求「KaTeX 仅在相应节点需要时进入」，但构建里它是静态依赖。

根因不是 `import('katex')`（那本来就是动态的），而是 **静态 CSS 导入**：

```ts
// katexExtensions.tsx / BitableMarkdown.tsx
import 'katex/dist/katex.min.css';
```

Vite 构建把该 CSS 归属到 katex 的 JS chunk（`katex-*.js` 的 `css: [katex-*.css]`），于是**任何静态引入这份 CSS 的 chunk，都会静态 import 整个 katex JS chunk**——即使文档里一个公式都没有。

## 2 改动

| 文件 | 动作 |
| --- | --- |
| `src/features/editor-md/katexLoader.ts` | 新增。统一按需加载器：`Promise.all([import('katex'), import('katex/dist/katex.min.css')])`，失败可重试；导出 `loadKatex()` / `getLoadedKatex()`。 |
| `src/features/editor-md/katexExtensions.tsx` | 删除静态 CSS 导入与私有 `loadKatex`，改用共享 loader。 |
| `src/features/bitable/BitableMarkdown.tsx` | 同上（该文件此前也静态导入同一份 CSS 并自带 loader）。 |

行为不变：公式首次进入视口（沿用既有 `viewportActivation` + 调度器 + LRU 200 缓存）才拉取运行时与样式；加载前显示源码、加载后替换为排版结果。

## 3 验证

| 项目 | 结果 |
| --- | --- |
| `pnpm typecheck` | 通过 |
| `pnpm build` | 通过（14s） |
| `pnpm gate:budget` | 通过：壳 831.3 KiB / 190 KiB 上限 |
| 构建归属 | Markdown 闭包中 `katex-*` 文件数 **0**；`katex-*.js`(261,495 B) 与 `katex-*.css`(28,934 B) 仍产出，由 `import()` 动态引用 |
| 回归 | `vitest` 公式/多维表格相关 18 文件 224 用例全过；全量 3470 用例全过 |

### 闭包前后对比（`node scripts/report-editor-closures.mjs`）

| 目标 | 改造前新增 JS | 改造后新增 JS | 变化 | CSS 变化 |
| --- | ---: | ---: | ---: | ---: |
| 首次 Markdown | 2057.5 KiB | **1802.4 KiB** | −255.1 KiB（−12.4%） | 96.7 → 68.5 KiB |
| 首次多维表格 | 1842.3 KiB | **1586.9 KiB** | −255.4 KiB | 97.4 → 69.1 KiB |

## 4 多维表格的进一步空间（本次只核查，未改）

多维表格首次打开仍为 1586.9 KiB，构成（`dist/.vite/manifest.json` + `.module-sources.json`）：

| 项 | 体积 | 说明 |
| --- | ---: | --- |
| 应用共享 chunk | 655.6 KiB | 入口共享模块（与壳重复，属并集内固有成本） |
| TipTap 扩展块 | 377.3 KiB | `@tiptap/{starter-kit,markdown,extension-*}` |
| `imageCore` 共享块 | 256.7 KiB | `@tiptap/core` + prosemirror-view/keymap/commands + marked |
| BitableEditor 本体 | 214.9 KiB | 表格/看板/甘特视图逻辑 |
| BitableMarkdown | 150.7 KiB | markdown-it 等（单元格 Markdown 渲染） |

**候选**：`BitableRichTextEditor`（长文本单元格的 TipTap 富文本编辑）目前随 `BitableEditor` 静态加载，导致「只浏览表格、不编辑长文本」也要付约 634 KiB 的 TipTap 成本。若把它改成按「进入长文本编辑」时再 `lazy` 挂载，预计多维表格首次打开可再降 ~600 KiB。

风险与前提：需要保证首次点击长文本单元格时无可见卡顿（可预取模块），以及富文本编辑器的选区/滚动/撤销在懒挂载后不退化；`test/bitable/editorState.test.tsx`（36 例）等需全绿。**建议作为独立一轮实施。**

## 5 复跑

```bash
pnpm build
node scripts/report-editor-closures.mjs
pnpm gate:budget
```