# S20 · PlantUML 编码器按需加载（首次 Markdown −51.6 KiB）

日期：2026-12-12。分支：`feature/theme-packs`。前置：S17 统计发现 `plantuml-encoder`（52.1 KiB）随 Markdown 分包静态加载。

## 1 问题

`plantumlEncoder.ts` 顶部静态 `import plantumlEncoder from 'plantuml-encoder'`，而该模块被 `plantumlExtension`（Markdown 扩展之一）静态引用，于是：

- 每份 Markdown 打开都要先下载/解析 52.1 KiB 的编码器；
- 实际只有**文档里存在 puml 代码块并进入渲染**时才用得到它。

## 2 改动

| 项 | 内容 |
| --- | --- |
| 静态导入 | 删除；改为 `preloadPlantUmlEncoder()` 内部 `import('plantuml-encoder')`（失败可重试、幂等） |
| 同步 API | `compressAndEncodePlantUml` / `getPlantUmlSvgUrl` 保持同步：编码器未加载时退回 PlantUML 官方兼容的 **HEX 形式（`~h<hex>`）**，语义等价、服务端同样可渲染 |
| 渲染入口 | `renderPlantUmlToSvg()` 在首次编码前 `await preloadPlantUmlEncoder()`，主路径仍使用标准 deflate 编码（输出与改造前逐字一致）；预加载失败则继续用 HEX，不阻塞渲染 |
| 兼容性 | `@types/plantuml-encoder` 是 `export =` 的 CJS 形态，动态 import 后按「模块本身或 `.default`」两种形态解析，避免打包差异导致取不到 `encode` |

## 3 实测

| 目标 | 改造前 | 改造后 | 变化 |
| --- | ---: | ---: | ---: |
| 首次 Markdown 新增 JS | 1802.4 KiB | **1750.8 KiB** | **−51.6 KiB** |
| 首次 Markdown 新增 CSS | 68.5 KiB | 68.5 KiB | 不变 |

产物归属变化：

- `assets/plantumlEncoder-*.js` 由 53.2 KiB 降为 **2.0 KiB**（仅本项目封装模块，仍随 Markdown 分包加载，成本可忽略）；
- 第三方 `plantuml-encoder` 移到 `assets/browser-index-*.js`（52.1 KiB），为按需动态分块，不再出现在 Markdown 静态闭包。

## 4 验证

| 项目 | 结果 |
| --- | --- |
| 新增 `test/plantuml/plantumlEncoderLazy.test.ts` | 3 例：未预加载退回 HEX（`~h` + 偶数长度 hex）、预加载后标准编码可被官方 `decode` 还原、重复预加载幂等（原有 `plantumlEncoder.test.ts` 3 例保持不变） |
| `pnpm typecheck` | 通过 |
| `pnpm build` | 通过 |
| `pnpm gate:budget` | 通过（壳 831.3 KiB / 190 KiB 上限） |
| `pnpm lint` | 0 error |
| `pnpm test:unit` | **3473 通过**、18 跳过、0 失败（含新增 3 例，原有 PlantUML 用例 3 例仍全过） |

## 5 设计取舍

为什么不让同步 API 变成 async：`getPlantUmlSvgUrl` 被用于拼图片地址等同步场景，改成 async 会波及调用方与测试。采用「未加载退回 HEX」的方式，既不动 API 形状，也保证任何时刻都能产出可渲染的 URL；标准编码只在渲染入口预加载后启用。

## 6 复跑

```bash
pnpm build
node scripts/report-editor-closures.mjs
pnpm exec vitest run test/plantuml
```