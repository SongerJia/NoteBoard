// 主题包的版式细节变量（代码块/引用/表格/链接/分割线）校验与合法性

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseAndValidateThemePack } from '../../src/features/theme-packs/themePackValidate';

const base = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../examples/theme-packs/xuan.nbtheme.json'), 'utf8'),
);

function withStyle(style: Record<string, string>) {
  const pack = JSON.parse(JSON.stringify(base));
  pack.style = { ...(pack.style ?? {}), ...style };
  return parseAndValidateThemePack(JSON.stringify(pack), 'test.nbtheme.json');
}

describe('版式细节变量', () => {
  it('合法的代码块/引用/表格/链接变量可被接受', () => {
    const result = withStyle({
      '--code-block-radius': '10px',
      '--code-block-border-width': '2px',
'--code-block-border-color': '#d9d9d9',
      '--inline-code-radius': '4px',
      '--blockquote-bar-width': '4px',
      '--blockquote-bar-color': 'var(--editor-accent)',
      '--table-header-bg': 'transparent',
      '--link-decoration': 'none',
      '--hr-color': '#cccccc',
    });
    expect(result.ok).toBe(true);
    expect(result.pack?.style?.['--link-decoration']).toBe('none');
  });

  it('越界或非法取值被拒绝', () => {
    expect(withStyle({ '--code-block-border-width': '9px' }).ok).toBe(false);
    expect(withStyle({ '--link-decoration': 'wavy' }).ok).toBe(false);
    expect(withStyle({ '--code-block-border-color': 'url(http://x)' }).ok).toBe(false);
    expect(withStyle({ '--code-block-radius': '99px' }).ok).toBe(false);
  });

  it('代码块顶栏底色不开放给主题（归高亮包所有）', () => {
    expect(withStyle({ '--code-block-header-bg': '#ffffff' }).ok).toBe(false);
  });
});