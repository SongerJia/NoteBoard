// 打字机滚动：专注写作时让光标保持在视口垂直中部
//
// 只在视觉编辑器（.ProseMirror）内生效；通过 selectionchange/keyup 触发，
// requestAnimationFrame 合帧，避免每次按键都强制滚动。位移小于阈值时不滚，防止抖动。

export function attachTypewriterScroll(): () => void {
  let raf = 0;

  const centerCaret = () => {
    raf = 0;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const anchor = selection.anchorNode;
    const element = anchor?.nodeType === 1 ? (anchor as HTMLElement) : anchor?.parentElement;
    const proseMirror = element?.closest('.ProseMirror');
    if (!proseMirror) return;

    // 向上找最近的纵向可滚动容器
    let scroller: HTMLElement | null = proseMirror.parentElement;
    while (scroller) {
      const style = getComputedStyle(scroller);
      if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight + 4) break;
      scroller = scroller.parentElement;
    }
    if (!scroller) return;

    const range = selection.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    if (!rect || rect.height === 0) return;
    const box = scroller.getBoundingClientRect();
    const offset = rect.top - box.top - box.height / 2 + rect.height / 2;
    if (Math.abs(offset) > 8) {
      scroller.scrollTop += offset;
    }
  };

  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(centerCaret);
  };

  document.addEventListener('selectionchange', schedule);
  document.addEventListener('keyup', schedule);
  return () => {
    document.removeEventListener('selectionchange', schedule);
    document.removeEventListener('keyup', schedule);
    if (raf) cancelAnimationFrame(raf);
  };
}