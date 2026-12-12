// 标签数据层（S23）：合并标签、重命名、删除时的归属清理

import { beforeEach, describe, expect, it } from 'vitest';
import { useTagsStore, type Tag } from '../../src/features/tags/tagsStore';

const A: Tag = { id: 'a', name: '工作', color: '#3b82f6' };
const B: Tag = { id: 'b', name: '项目', color: '#16a34a' };

function reset(): void {
  localStorage.clear();
  useTagsStore.setState({ tags: [], docTags: {}, managerOpen: false, browseOpen: false });
}

beforeEach(reset);

describe('标签合并', () => {
  it('把源标签的文档归属转移到目标标签，并删除源标签', () => {
    useTagsStore.setState({
      tags: [A, B],
      docTags: { '/p1': ['a'], '/p2': ['a', 'b'], '/p3': ['b'] },
    });

    useTagsStore.getState().mergeTags('a', 'b');

    const state = useTagsStore.getState();
    expect(state.tags.map((tag) => tag.id)).toEqual(['b']);
    expect(state.docTags['/p1']).toEqual(['b']);
    expect([...state.docTags['/p2']].sort()).toEqual(['b']); // 去重
    expect(state.docTags['/p3']).toEqual(['b']);
  });

  it('合并到自身或空参数时不做任何改动', () => {
    useTagsStore.setState({ tags: [A, B], docTags: { '/p1': ['a'] } });
    useTagsStore.getState().mergeTags('a', 'a');
    useTagsStore.getState().mergeTags('', 'b');
    expect(useTagsStore.getState().tags).toHaveLength(2);
    expect(useTagsStore.getState().docTags['/p1']).toEqual(['a']);
  });
});

describe('标签改名与删除', () => {
  it('updateTag 可重命名', () => {
    useTagsStore.setState({ tags: [A], docTags: {} });
    useTagsStore.getState().updateTag('a', { name: '工作（新）' });
    expect(useTagsStore.getState().tags[0].name).toBe('工作（新）');
  });

  it('removeTag 同时清理文档上的归属', () => {
    useTagsStore.setState({ tags: [A, B], docTags: { '/p1': ['a', 'b'] } });
    useTagsStore.getState().removeTag('a');
    expect(useTagsStore.getState().docTags['/p1']).toEqual(['b']);
  });

  it('setDocTags 覆盖单个文档的标签', () => {
    useTagsStore.setState({ tags: [A], docTags: {} });
    useTagsStore.getState().setDocTags('/p1', ['a']);
    expect(useTagsStore.getState().getDocTags('/p1').map((tag) => tag.name)).toEqual(['工作']);
  });
});