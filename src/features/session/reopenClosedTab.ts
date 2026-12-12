// 重开最近关闭的标签页（Ctrl+Shift+T / 命令面板）
//
// 只重开「带路径的真实文档」：关闭时由 windowStore.closeTab 记录快照（路径/类型/视图模式）。
// 未命名文档、文本对比等工具视图不进入栈，避免重开后内容丢失或被误当普通文件。
// 打开走既有 openDocument 链路，因此读盘、注册、编辑器懒加载、隐私与外部变更处理全部复用。

import { useWindowStore } from '../../stores/windowStore';
import { showToast } from '../../stores/toastStore';

/** 重开最近关闭的一个标签页；成功返回 true */
export async function reopenLastClosedTab(): Promise<boolean> {
  const snapshot = useWindowStore.getState().popClosedTab();
  if (!snapshot) {
    showToast('没有可重开的标签页', 'info');
    return false;
  }

  // 动态导入：openDocument 依赖 windowStore，静态导入会形成循环
  const { openDocument } = await import('../editor-code/orchestration/openDocument');
  const result = await openDocument(snapshot.path);
  if (result === 'failed') {
    showToast('重开失败：文件可能已被移动或删除', 'warning');
    return false;
  }

  // 恢复原视图模式（Markdown 可视化 / 源码）
  if (snapshot.viewMode) {
    const key = useWindowStore.getState().tabs.find((tab) => tab.path === snapshot.path)?.key;
    if (key) useWindowStore.getState().setTabViewMode(key, snapshot.viewMode);
  }
  return true;
}