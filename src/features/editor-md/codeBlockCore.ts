// 共享文档规则：后台解析与主线程使用同一份定义，禁止引入界面、store 或原生 API。
import CodeBlock from '@tiptap/extension-code-block';
import { PREVIEW_FENCE_LANGUAGES, fenceLanguageOf, isBlockCodeToken, renderFencedCode, sourceFenceOf } from './markdownFence';

/** CodeBlockView 的共享文档与 Markdown 规则；节点视图及交互由主线程扩展补充。 */
export const CodeBlockViewCore = CodeBlock.extend({
  /** 保留核心默认选项，界面功能由主线程扩展补充。 */
  addOptions() {
    const parent = (this.parent?.() ?? {}) as Record<string, unknown>;
    return {
      ...parent,
      lowlight: null,
    } as unknown as ReturnType<NonNullable<typeof this.parent>>;
  },

  // sourceFence：原文的开围栏（``` / ```` / ~~~），仅用于序列化时沿用原写法，不参与渲染
  // title / highlightLines：来自标准围栏 info string（```lang title="x" {2-4}），普通编辑器会忽略、天然降级
  addAttributes() {
    return {
      ...this.parent?.(),
      sourceFence: {
        default: null,
        rendered: false,
      },
      title: {
        default: null,
        rendered: false,
      },
      highlightLines: {
        default: null,
        rendered: false,
      },
    };
  },

  // 解析：Mermaid / Infographic 围栏交给对应预览块节点（返回空数组即让出 token），其余照常生成代码块
  parseMarkdown: (token, helpers) => {
    if (!isBlockCodeToken(token)) return [];
    if (PREVIEW_FENCE_LANGUAGES[fenceLanguageOf(token)]) return [];
    const info = typeof token.lang === 'string' ? token.lang : '';
    const language = fenceLanguageOf(token) || null;
    const titleMatch = info.match(/title\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const title = titleMatch ? (titleMatch[1] ?? titleMatch[2] ?? '') : null;
    const hlMatch = info.match(/\{([^}]*)\}/);
    const highlightLines = hlMatch ? hlMatch[1].replace(/\s+/g, '') : null;
    return helpers.createNode(
      'codeBlock',
      { language, title, highlightLines, sourceFence: sourceFenceOf(token) },
      token.text ? [helpers.createTextNode(token.text)] : [],
    );
  },

  // 序列化：优先沿用原文围栏；内容会提前闭合它时，围栏长度随行首最长反引号串自适应
  renderMarkdown: (node, helpers) => {
    const language = (node.attrs?.language as string | null) || '';
    const title = node.attrs?.title as string | null | undefined;
    const highlightLines = node.attrs?.highlightLines as string | null | undefined;
    const parts: string[] = [];
    if (language) parts.push(language);
    if (title) parts.push(`title="${String(title).replace(/"/g, '\\"')}"`);
    if (highlightLines) parts.push(`{${highlightLines}}`);
    const info = parts.join(' ');
    const code = node.content ? helpers.renderChildren(node.content) : '';
    return renderFencedCode(info, code, node.attrs?.sourceFence as string | null | undefined);
  }
});
