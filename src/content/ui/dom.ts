/**
 * DOM 工具：站点 Element Plus 弹窗定位与格式化。
 */

/** 插件在站点 DOM 元素上挂载的内部标记（弹窗跟踪 / 事件绑定 / 选中态） */
export interface XyDialogElement extends HTMLElement {
  __xyTPVisible?: boolean;
  __xyTPBound?: boolean;
}

export interface XyOutputPanel extends HTMLElement {
  __xyActiveIndex?: number | null;
}

export function asDialog(el: HTMLElement): XyDialogElement {
  return el as XyDialogElement;
}

export function asOutputPanel(el: HTMLElement): XyOutputPanel {
  return el as XyOutputPanel;
}

export function escapeHtml(str: unknown): string {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatMemory(bytes: unknown): string {
  if (typeof bytes !== 'number' || !isFinite(bytes)) return '-';
  return (bytes / 1024).toFixed(2) + 'KB';
}

/** 按标题查找站点弹窗（Element Plus dialog） */
export function findDialog(document: Document, title: string): HTMLElement | null {
  const dialogs = document.querySelectorAll('.el-dialog');
  for (const d of dialogs) {
    const t = d.querySelector('.el-dialog__title');
    if (t && t.textContent && t.textContent.trim() === title) {
      return d as HTMLElement;
    }
  }
  return null;
}

export function isDialogVisible(dialog: HTMLElement): boolean {
  const overlay = dialog.closest('.el-overlay');
  if (overlay) {
    const st = getComputedStyle(overlay);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
  }
  const st = getComputedStyle(dialog);
  return st.display !== 'none' && st.visibility !== 'hidden';
}

export function findDialogBody(dialog: HTMLElement): HTMLElement | null {
  return dialog.querySelector('.el-dialog__body');
}
