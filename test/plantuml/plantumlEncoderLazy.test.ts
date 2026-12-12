// PlantUML 编码器「按需加载」回归测试（与 plantumlEncoder.test.ts 的通用行为用例互补）
//
// 约束（docs/performance/S17 / S20）：
// 1. 编码器（约 52 KiB 的 plantuml-encoder）不得静态进入 Markdown 闭包；
// 2. 未预加载时同步 API 必须给出官方兼容的 HEX 形式（~h…），不能抛错也不能返回空；
// 3. 预加载后改用标准 deflate 编码，且能被官方库解码还原。

import { describe, expect, it } from 'vitest';
import {
  compressAndEncodePlantUml,
  getPlantUmlSvgUrl,
  preloadPlantUmlEncoder,
} from '@/features/plantuml/plantumlEncoder';

describe('PlantUML 编码器按需加载', () => {
  it('未预加载时退回官方兼容的 HEX 编码', () => {
    const encoded = compressAndEncodePlantUml('A -> B');
    expect(encoded.startsWith('~h')).toBe(true);
    // ~h 后面必须是偶数长度的小写十六进制
    expect(encoded.slice(2)).toMatch(/^(?:[0-9a-f]{2})+$/);
  });

  it('预加载后使用标准 deflate 编码且可被官方解码', async () => {
    const encoder = await preloadPlantUmlEncoder();
    const source = '@startuml\nAlice -> Bob: hello\n@enduml';
    const encoded = compressAndEncodePlantUml(source);
    expect(encoded.startsWith('~h')).toBe(false);
    expect(encoder.decode(encoded)).toContain('Alice -> Bob');
    expect(getPlantUmlSvgUrl(source)).toContain('/svg/');
  });

  it('重复预加载返回同一实例（幂等）', async () => {
    const first = await preloadPlantUmlEncoder();
    const second = await preloadPlantUmlEncoder();
    expect(second).toBe(first);
  });
});