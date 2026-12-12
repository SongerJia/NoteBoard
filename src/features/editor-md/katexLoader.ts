// NoteBoard KaTeX 运行时按需加载（含官方样式）
//
// 🔴 启动/首次打开体积约束（docs/performance/S17-按类型闭包统计.md）：
//    Vite 构建会把 `katex/dist/katex.min.css` 所属的 CSS 挂到 katex 的 JS chunk 上。
//    只要**静态** import 这个 CSS，整个 KaTeX 运行时（约 261 KiB minified）就会被
//    静态拉进 Markdown 编辑器分包——没有公式的文档也要为它付下载与解析成本。
//    因此：JS 与 CSS 都必须在首次需要渲染公式时动态加载，禁止静态 import。

let katexModule: typeof import('katex') | null = null;
let katexLoading: Promise<typeof import('katex')> | null = null;

/** 首次调用时并行拉取 katex 运行时与官方样式；失败后可重试 */
export function loadKatex(): Promise<typeof import('katex')> {
  if (katexModule) return Promise.resolve(katexModule);
  if (katexLoading) return katexLoading;
  katexLoading = Promise.all([
    import('katex'),
    // 官方样式随公式首次渲染一起异步注入（静态导入会连带整个 katex JS chunk）
    import('katex/dist/katex.min.css'),
  ])
    .then(([mod]) => {
      katexModule = mod;
      return mod;
    })
    .catch((error) => {
      // 允许下次重试（避免一次网络抖动导致公式永久不可渲染）
      katexLoading = null;
      throw error;
    });
  return katexLoading;
}

/** 已加载的 KaTeX 模块（未加载为 null），供需要同步判断的调用方使用 */
export function getLoadedKatex(): typeof import('katex') | null {
  return katexModule;
}