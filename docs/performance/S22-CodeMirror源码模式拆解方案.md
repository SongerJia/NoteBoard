# S22 · Markdown 源码模式 CodeMirror 拆解方案（未实施）

日期：2026-12-12。分支建议：`feature/md-source-lazy`（从 `feature/theme-packs` 拉出，或在本分支单独提交序列）。
前置结论：首次 Markdown 现在 1751.1 KiB（壳 831.4 + 新增 919.7），其中 **CodeMirror 系约 610 KiB**，但**可视模式下完全用不到**——只有切到源码模式才需要。

---

## 0 结论（TL;DR）

| 方案 | 内容 | 预期收益 | 工作量 | 风险 |
| --- | --- | ---: | --- | --- |
| **A（先做）** | 只把 `@codemirror/lang-markdown` + 其依赖 `lang-html` 改为按需加载 | **−180 ~ −207 KiB** | 0.5 轮 | 低 |
| **B（再做）** | 源码内核（视图/扩展/主题/命令/能力）整体拆成惰性分包 | **−450 ~ −600 KiB**（净） | 3–4 轮 | 中高 |

建议：**先 A 落地观察，再评估 B**。A 只动「语言包何时加载」，不改任何编辑语义；B 要动 25 处直读视图、6 个下游模块和整个能力层，值得单独起一轮并配真机验收。

---

## 1 现状测量（构建事实）

首次 Markdown 静态闭包中的 CodeMirror 相关分块：

| 分块 | 体积 | 内容 | 被谁静态引入 |
| --- | ---: | --- | --- |
| `index-DEtViAMc.js` | 234.0 KiB | `@codemirror/state` + `@codemirror/view` | `TipTapEditor.tsx`、`editor-code/setup.ts` |
| `index-B0ZXvjhA.js` | 137.7 KiB | `@codemirror/lang-html/css/javascript` + `@lezer/*` | `@codemirror/lang-markdown` 的硬依赖 |
| `index-CZNp6RAZ.js` | 71.4 KiB | `@codemirror/language` + `@lezer/common` + `@lezer/highlight` | `setup.ts`、源码装饰 |
| `index-9yJWXuIv.js` | 43.3 KiB | `@codemirror/lang-markdown` + `@lezer/markdown` | `TipTapEditor.tsx` 的 `markdown()` |
| `indentation-*.js` | 37.2 KiB | `@codemirror/commands` | `setup.ts` → `indentation.ts` |
| `index-Bc0VF3V-.js` | 34.5 KiB | `@codemirror/autocomplete` | `setup.ts`、`sourceWikiLink.ts` |
| `index-BDHTiOTX.js` | 25.9 KiB | `@lezer/lr` | `lang-html/css/js` |
| `searchController-*.js` | 25.5 KiB | `@codemirror/search` | `editorCapabilities.ts` |

合计 **约 610 KiB**。注意：这些分块与「代码编辑器」共享，实际净收益受共享分块影响，保守估计 B 方案净降 450–600 KiB。

参考：`@codemirror/lang-sql / xml / yaml` 已经是动态加载（`languages.ts`），不在此列。

---

## 2 现在为什么会静态加载（依赖边）

```mermaid
flowchart LR
  TE[TipTapEditor.tsx] -->|EditorView/EditorState/Compartment/Prec| CM1["@codemirror/state+view<br/>234 KiB"]
  TE -->|markdown()| LMD["@codemirror/lang-markdown<br/>43.3 KiB"]
  LMD -->|硬依赖| LHTML["lang-html/css/js<br/>+137.7 KiB"]
  TE -->|createBaseExtensions / typographyCompartment| SETUP["editor-code/setup.ts"]
  SETUP --> CM1
  SETUP --> CM2["@codemirror/language<br/>71.4 KiB"]
  SETUP --> IND["indentation.ts<br/>@codemirror/commands 37.2 KiB"]
  SETUP --> AC["@codemirror/autocomplete<br/>34.5 KiB"]
  TE --> SPB["sourcePlainBracket.ts"]
  TE --> SWL["sourceWikiLink.ts"]
  SPB --> CM1
  SWL --> CM1
  SWL --> AC
  SETUP --> SEARCH["searchController<br/>@codemirror/search 25.5 KiB"]
  CAP[editorCapabilities.ts] --> SEARCH
  TE -->|registerEditorCapabilities| CAP
```

关键点：

1. `TipTapEditor` 直接 import 了 6 个 CM 运行时符号（`EditorView/keymap/Compartment/EditorState/Prec/Transaction/undoDepth/markdown`）。
2. `editor-code/setup.ts` 被 `TipTapEditor` 导入（为了 `createBaseExtensions()` 与 `typographyCompartment`），而 setup.ts 自己就依赖 view/language/commands/search/autocomplete。
3. `editorCapabilities.ts` 在挂载时就注册（视觉模式下也注册），它 import 了 `searchController`（CM view + search）。
4. `sourcePlainBracket.ts` / `sourceWikiLink.ts` 是 CM 扩展，被 `TipTapEditor` 静态导入。

---

## 3 关键难点（决定工作量）

| # | 难点 | 说明 |
| --- | --- | --- |
| 1 | **`typographyCompartment` 在 setup.ts** | 它是 CM 的 `Compartment`，任何使用它的模块都会把 234 KiB 的 `@codemirror/state` 拉进来。TipTapEditor 用它做「设置里改等宽字号」的实时重配。 |
| 2 | **25 处 `sourceViewRef.current` 直读** | 内容设置/读取、选区恢复、滚动、focus、measure、只读、销毁……必须逐条改成门面方法。 |
| 3 | **能力层把 `EditorView` 当公共 API** | `editorCapabilities.ts`（7 处）、`MarkdownToolbar`、`wikiLinkNavigation`（2 处）、`renameLinks`、`useSourceHeadings`、`restoreTextPosition`。其中 `captureContent` 甚至直接返回 `{ type:'codemirror', view }`。 |
| 4 | **源码装饰依赖 `syntaxTree`** | `sourceWikiLink`/`sourcePlainBracket` 用语法树做装饰；语言包延迟时必须通过 compartment 重配并让 CM 重算，否则首帧无双链高亮。 |
| 5 | **模式切换竞态** | 目标为 source 时模块可能还没加载完；需要「加载中占位 + 取消/重试 + 禁止半挂载」。 |
| 6 | **大文档 source 首开** | 有些文档直接以 source 打开（大文档策略），此时模块加载 + 文档解析叠加，必须避免白屏与二次排版。 |
| 7 | **不变式不能破** | I-13（打开不脏）、I-14（visual↔source 往返不脏）、J2 热路径（每键 O(1)）、撤销桥接（Mod-z 走文档级历史）、`canSuspend`/视图状态捕获。 |

---

## 4 方案 A：语言包延迟（低风险第一步）

**目标**：把 43.3 KiB 的 `lang-markdown` 及其 137.7 KiB 的 `lang-html` 依赖移出静态闭包（合计约 **180–207 KiB**）。

**做法**

1. 新建 `src/features/editor-md/source/sourceLanguage.ts`：
   ```ts
   let loaded: Extension | null = null;
   let loading: Promise<Extension> | null = null;
   export function loadSourceLanguage(): Promise<Extension> { /* import('@codemirror/lang-markdown') → markdown() */ }
   export function getLoadedSourceLanguage(): Extension | null;
   ```
2. 源码视图 extensions 里把 `markdown()` 换成 `languageCompartment.of([])`（`languageCompartment` 已存在于 `setup.ts`，不新增依赖）。
3. 视图创建后异步 `loadSourceLanguage()` → `view.dispatch({ effects: languageCompartment.reconfigure(ext) })`；CM 会自动重解析并把语法树交给现有装饰插件。
4. 语言未就绪时：纯文本 + 基础高亮可用（`nbSyntaxHighlighting` 对无语法树的文本退化为纯文本），编辑/撤销/保存完全不受影响。
5. 失败重试一次；失败后保留纯文本模式并打诊断日志（不阻塞编辑）。

**验收**

- `node scripts/report-editor-closures.mjs`：首次 Markdown 从 1751.1 KiB 降到 **约 1570 KiB**（−180 左右）。
- `pnpm gate:budget` 通过；`test/editor-md` 全绿。
- 真机：源码模式打开含标题/代码块/双链的文档，首帧可能短暂纯文本，随后高亮与双链装饰出现，不闪烁、不丢光标。

**为什么不直接一次做 B**：A 的收益已经很实在（约 10%），且完全不触碰编辑主链路；先把 A 的观察结果（真机表现）作为 B 的安全前提。

---

## 5 方案 B：源码内核整体拆离（设计）

### 5.1 目标目录结构

```
src/features/editor-md/source/
  sourceEditorTypes.ts      # 纯接口与事件类型（不含任何 @codemirror 运行时 import）
  sourceEditorLoader.ts     # 幂等动态 import + 失败重试 + 预热
  sourceEditorModule.ts     # 真正的 CM 装配：视图/扩展/主题/快捷键/语言/剪贴板标记
  sourceCapabilities.ts     # 源码侧能力（搜索、JSON、大小写、格式、双链导航）
  sourceEditor.css（可选）
```

`sourceEditorTypes.ts` 只允许 `import type`，确保调用方不因类型导入把 CM 拉回闭包。

### 5.2 门面接口（草案）

```ts
export interface SourceSelection { anchor: number; head: number }

export interface SourceEditorHandle {
  mount(container: HTMLElement, content: string): void;
  setContent(content: string): void;          // addToHistory=false 语义
  getContent(): string;
  focus(): void;
  requestMeasure(): void;
  getSelection(): SourceSelection | null;
  setSelection(sel: SourceSelection): void;
  getScrollTop(): number;
  setScrollTop(top: number): void;
  setReadOnly(readonly: boolean): void;
  setTypography(): void;                       // 重算等宽字号/行高变量
  isComposing(): boolean;
  getHeadings(): Array<{ level: number; text: string; pos: number }>;
  destroy(): void;
}

export interface SourceEditorOptions {
  docKey: string;
  onDocChanged(info: { text: unknown /* CM Text */; groupStart: boolean; selection: SourceSelection }): void;
  onSelectionChange(sel: SourceSelection): void;
  onViewUpdate(update: unknown): void;         // 给现有订阅者（大纲等）
}

export function createSourceEditor(options: SourceEditorOptions): SourceEditorHandle;
```

> `getContent()` 是当前热路径唯一的全文入口（J2 已把"每键 toString"消灭，flush 时才取全文）。保持这个边界不变。

### 5.3 时序

```mermaid
sequenceDiagram
  participant U as 用户
  participant TE as TipTapEditor(壳)
  participant L as sourceEditorLoader
  participant M as sourceEditorModule
  participant CM as CodeMirror

  U->>TE: 切到 source
  TE->>TE: 渲染占位（同壳样式）；禁止二次切换
  TE->>L: loadSourceEditor()
  L->>M: import()（首次约 610 KiB，本地）
  M-->>L: createSourceEditor 工厂
  L-->>TE: handle
  TE->>M: handle.mount(container, content)
  M->>CM: new EditorView(...)
  CM-->>M: updateListener
  M-->>TE: onDocChanged / onSelectionChange
  TE->>CM: 恢复 selection/scroll（若来自回收态）
  Note over TE: 卸载模式下不清空内容，只 destroy 视图
```

### 5.4 TipTapEditor 需要替换的 25 处

| 场景 | 现状 | 改为 |
| --- | --- | --- |
| 初始化/复用视图 | `sourceViewRef.current` + `state.doc.toString()` | `handle ? handle.setContent() : mount()` |
| 历史适配器应用内容（472-500） | 直接 `dispatch` | `handle.setContent()` |
| 选区/滚动恢复（206-215） | `view.state.doc.length`、`dispatch(selection)`、`restoreTextScroll` | `handle.getContentLength()`/`setSelection`/`setScrollTop` |
| 切模式取内容（857-861） | `state.doc.toString()` | `handle.getContent()` |
| 只读重配（896） | `sourceReadOnlyCompartment.reconfigure` | `handle.setReadOnly()` |
| 字体落定（312） | `requestMeasure()` | `handle.requestMeasure()` |
| 卸载（944-949） | `destroy()` + `unregisterMdSourceView` | `handle.destroy()` + loader 注销 |
| 容器点击聚焦（1034-1035） | `view.focus()` | `handle.focus()` |
| 撤销深度（352） | `codeMirrorUndoDepth(update.state)` | 由 `onDocChanged.groupStart` 提供（已在模块内计算） |
| 内容比对（931-933） | `state.doc.toString()` | `handle.getContent()` |

### 5.5 下游消费者迁移

| 模块 | 现状 | 迁移 |
| --- | --- | --- |
| `editor-md/editorCapabilities.ts` | 直接读 `view.state`、返回 `{type:'codemirror', view}` | 改为 `getSourceHandle(docKey)`；`captureContent` 返回 `{ type:'codemirror' }` 语义化结果，原始视图只在模块内部使用 |
| `features/search/searchController.ts` | 同时服务 code 编辑器与 md 源码 | 拆出 `createCodeMirrorSearchCapabilities` 给源码模块调用；md 搜索能力由 `sourceCapabilities.ts` 提供，`editorCapabilities` 不再 import |
| `toolbar/MarkdownToolbar.tsx` | `getMdSourceView` 做加粗/标题等 | 改为 `handle.execFormat(op)`（实现放模块内） |
| `wikilink/wikiLinkNavigation.ts`（2 处） | 用 view 做跳转定位 | `handle.gotoWikiLink()` / `focusRange()` |
| `wikilink/renameLinks.ts` | 用 view 批量替换 | `handle.applyEdits(edits)` |
| `outline/useSourceHeadings.ts` | 订阅 view 提取标题 | `handle.getHeadings()` + `onDocChanged` 通知 |
| `reading/restoreTextPosition.ts` | 通用 `restoreTextScroll(view)` | 保留给 code 编辑器；md 源码走 handle |
| `editor-md/sourcePlainBracket.ts`、`sourceWikiLink.ts` | 被 TipTapEditor 导入 | 只被 `sourceEditorModule.ts` 导入 |
| `editor-md/editorInstances.ts` | 存储/暴露 `EditorView` | 增加 `SourceHandle` 注册；`getMdSourceView` 标记内部使用并逐步下线 |
| `editor-code/setup.ts` | `typographyCompartment` 被两处使用 | 源码排版 compartment 移入 source 模块；TipTap 侧若仍需重配，改走 `handle.setTypography()` |

### 5.6 加载态与失败

- 占位：沿用 source 容器（同一 DOM 节点），显示与编辑器一致的字号/行高骨架，避免塌陷；
- 失败：显示「源码编辑器加载失败，点击重试」，重试走 loader；
- 竞态：切换请求以 `generation` 计数，迟到结果丢弃；切走时取消挂载；
- 首开即 source（大文档）：先展示"正在准备源码编辑器"，与现有 `VisualPreparationDialog` 的语义保持一致，不阻塞内容读取。

---

## 6 分阶段实施与验收

| 阶段 | 内容 | 验收（硬指标） |
| --- | --- | --- |
| **S22-1** | 方案 A：语言包延迟 | `report-editor-closures` 首次 Markdown −180 KiB 左右；md 相关 20 个测试文件全绿；真机高亮/装饰正常 |
| **S22-2** | 建 `sourceEditorTypes.ts` + `sourceEditorLoader.ts`；旧路径不动 | 0 行为变化；typecheck/build/gate 通过；loader 幂等单测 |
| **S22-3** | 把视图装配迁入 `sourceEditorModule.ts`；TipTapEditor 改用 handle（保留 `useLazySource` 开关，可一键回退） | 闭包再降 ≥250 KiB；源码模式编辑/撤销/保存/重载全通过 |
| **S22-4** | 迁移 capabilities / toolbar / wikilink / outline / renameLinks | 全量 3476+ 测试全绿；`editorCapabilities` 不再 import searchController |
| **S22-5** | 删除旧代码与开关，真机验收 | 首次 Markdown 目标 **≤1200 KiB**；真机 8 项手工用例通过 |

每阶段必须过：`pnpm typecheck`、`pnpm build`、`pnpm gate:budget`、`pnpm lint`、`pnpm test:unit`。

---

## 7 风险与缓解

| 风险 | 概率 | 缓解 |
| --- | --- | --- |
| 模式切换竞态导致半挂载/丢字 | 中 | generation 计数 + 挂载前先 `getContent()` 快照；切走立即取消 |
| 撤销/历史分组错乱 | 中 | 分组判定下沉到模块内（仍是 `undoDepth` 比较），对外只给 `groupStart`；保留 `markDocumentHistoryModeBoundary` |
| 视图状态恢复（S12）失效 | 中 | handle 提供 `getSelection/setSelection/getScrollTop/setScrollTop`；为回收态加专项用例 |
| 双链装饰/括号抑制首帧缺失 | 中 | A 阶段已验证 compartment 重配；B 阶段语言随模块一起加载，无此问题 |
| 能力层同步签名容纳不了异步加载 | 中 | 所有能力调用都发生在「编辑器已挂载」之后；若未加载则返回安全空值并排队重放（只在模式刚切换的极短窗口） |
| jsdom 无法真实挂载 CM | 高（已知） | 沿用现有做法：装配层单测 + 真机验收；边界用替身组件（同 S21） |
| 首开即 source 的大文档变慢 | 中 | 加载与解析并行，先显示准备态；避免二次 setContent |

**回滚**：S22-3 起保留 `useLazySource` 特性开关（默认开），异常时可一键回到静态装配，不必回滚提交。

---

## 8 回归测试清单

自动化（重点）：

- `test/editor-md/sourceFirstCapabilities.test.tsx`
- `test/editor-md/sourceFormatPreserve.test.ts`
- `test/editor-md/sourcePlainBracket.test.ts`
- `test/editor-md/tabKeyBehavior.test.ts`、`selectAllBehavior.test.ts`
- `test/editor-md/markdownClipboard.test.ts`、`markdownSourcePreserve.test.ts`
- `test/editor-md/wikilink*.test.ts`、`test/wikilink/renameLinks.test.ts`
- `test/editor-md/autoReloadOnExternalChange.test.tsx`
- `test/editor-md/firstInput.test.tsx`、`test/startup/homeIdleLoading.test.tsx`
- `test/editor-md/markdownRealRound4.test.tsx`
- `test/performance/round3/historyRound3.test.ts`

手工（真机 Release）：

1. 打开普通 MD → 切 source → 编辑 → 切回 visual → 保存，全程无脏点误报；
2. source 模式 Mod+Z / Mod+Shift+Z 与文档级历史一致；
3. 双链 `[[` 补全、Ctrl+单击跳转、悬浮预览；
4. 沉浸阅读（只读）切换与 Esc；
5. 字体包从 fallback 切到真实字形后，源码区宽度/行高重算正确；
6. 外部修改触发的重载：source 视图内容与磁盘一致、无脏点；
7. 大文档（>阈值）首次以 source 打开：无白屏、光标位置正确；
8. 回收（切走再切回）后选区/滚动恢复。

---

## 9 工作量与建议

| 项 | 估算 |
| --- | --- |
| S22-1（语言包延迟） | 0.5 轮，约半天 |
| S22-2 ~ S22-5（整体拆离） | 3–4 轮，含 2 次真机验收 |
| 预期结果 | 首次 Markdown 1751.1 → **约 1150–1300 KiB**（含 A 的 180） |

**建议**：先只做 S22-1（风险最低、收益 180 KiB），把真机表现和闭包数字给你确认；若你接受继续，我再按 S22-2→5 推进，并在 S22-3 结束时用实测数字决定是否值得走完。

> 本方案不改任何编辑语义：不减少支持格式、不改撤销粒度、不改默认模式、不动保存保护。只改变「CodeMirror 何时被加载」。