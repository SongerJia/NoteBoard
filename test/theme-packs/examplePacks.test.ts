// 随仓库分发的示例主题包必须自洽：能通过完整校验
// 任何人改动示例或 token 契约时，这条测试会先失败

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseAndValidateThemePack } from '../../src/features/theme-packs/themePackValidate';

const examplesDir = path.resolve(__dirname, '../../examples/theme-packs');

describe('examples/theme-packs', () => {
  const files = fs.existsSync(examplesDir)
    ? fs.readdirSync(examplesDir).filter((name) => name.endsWith('.nbtheme.json'))
    : [];

  it('至少存在一个示例主题包', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(`${file} 通过校验`, () => {
      const text = fs.readFileSync(path.join(examplesDir, file), 'utf8');
      const result = parseAndValidateThemePack(text, file);
      if (!result.ok) {
        // 失败时把具体问题打印出来，便于定位缺哪个 token 或哪一对对比度
        console.error(file, JSON.stringify(result.issues, null, 2));
      }
      expect(result.ok).toBe(true);
      expect(result.pack?.selectionId).toBe(`pack:${result.pack?.id}`);
    });
  }
});
