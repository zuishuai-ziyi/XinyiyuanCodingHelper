/**
 * 「个人中心-我的代码」的「编译信息」弹窗增强（原样迁移自旧版）：
 *   - 让站点渲染的测试点色块可点击查看输出（委托绑定，站点重渲染后依然有效）；
 *   - 整理"测试数据下载"区块（去重 + 插件下载入口，任何记录都提供）。
 */
import {
  CompileResultData,
  getTestPoints,
  parseCompileInfoResponse,
  shouldShowTestPoints,
} from '../../domain/models';
import { ContentState } from '../state';
import {
  asDialog,
  asOutputPanel,
  findDialog,
  findDialogBody,
  isDialogVisible,
  XyDialogElement,
  XyOutputPanel,
} from '../ui/dom';
import { createErrorView, createOutputPanel, setSelectedBox, showOutputInPanel } from '../ui/test-points';

export interface CompileDialogDeps {
  document: Document;
  state: ContentState;
  isMyCodePage(): boolean;
  /** 整理"测试数据下载"区块（由 export-inputs 提供） */
  ensureDownloadSection(body: HTMLElement): void;
}

export interface CompileDialogFeature {
  onScan(): void;
}

const DIALOG_TITLE = '编译信息';

export function createCompileDialogFeature(deps: CompileDialogDeps): CompileDialogFeature {
  const { document, state } = deps;

  /** 记录弹窗可见性转换，返回当前是否可见（关→开时重置输出面板与选中态） */
  function trackDialogOpen(dialog: XyDialogElement): boolean {
    const wasVisible = dialog.__xyTPVisible === true;
    const nowVisible = isDialogVisible(dialog);
    dialog.__xyTPVisible = nowVisible;
    if (nowVisible && !wasVisible) resetDialogOutputs(dialog);
    return nowVisible;
  }

  function resetDialogOutputs(dialog: HTMLElement): void {
    dialog.querySelectorAll('.xy-tp-compile-output').forEach((el) => {
      const out = asOutputPanel(el as HTMLElement);
      out.style.display = 'none';
      out.__xyActiveIndex = null;
    });
    dialog.querySelectorAll('.xy-tp-selected').forEach((el) => el.classList.remove('xy-tp-selected'));
    dialog.querySelectorAll('.xy-tp-error-view').forEach((el) => el.remove());
  }

  function onScan(): void {
    const found = findDialog(document, DIALOG_TITLE);
    if (!found) return;
    const dialog = asDialog(found);
    if (!trackDialogOpen(dialog)) return;
    const body = findDialogBody(dialog);
    if (!body) return;

    // 下载输入数据按钮：任何记录（含低于 50 分/CE）都提供
    if (deps.isMyCodePage()) {
      deps.ensureDownloadSection(body);
    }

    const result = parseCompileInfoResponse(state.compileInfo).result;
    if (!result) return;

    // 无测试点的错误（如编译错误）：与做题界面同款展示（错误名 + 固定高度详情框）
    if (!shouldShowTestPoints(result)) {
      renderNoTestPointsError(body, result);
      return;
    }

    const testPoints = getTestPoints(result);
    if (!testPoints.length) {
      renderNoTestPointsError(body, result);
      return;
    }
    if (!body.querySelector('.box')) return; // 站点色块尚未渲染
    if (body.querySelector('.xy-tp-error-view')) return; // 已有错误展示时不增强色块

    enhanceCompileDialog(dialog, body);
  }

  /** 无测试点错误展示（与做题界面同款）。已存在则不动，避免重复追加触发 MutationObserver 循环 */
  function renderNoTestPointsError(body: HTMLElement, result: CompileResultData): void {
    if (body.querySelector('.xy-tp-error-view')) return;
    const view = createErrorView(document, result);
    body.appendChild(view);
  }

  /** 增强「编译信息」弹窗：让测试点色块可点击查看输出 */
  function enhanceCompileDialog(dialog: XyDialogElement, body: HTMLElement): void {
    // 委托事件只绑定一次（绑定在弹窗 body 上，站点重渲染色块后依然有效）
    if (!dialog.__xyTPBound) {
      dialog.__xyTPBound = true;
      body.addEventListener('click', (e) => {
        const target = e.target as Element | null;
        const box = target && target.closest ? target.closest('.box') : null;
        if (!box || !body.contains(box)) return;
        // 只处理带背景色的测试点色块（站点用 inline background 上色）
        const htmlBox = box as HTMLElement;
        if (!htmlBox.getAttribute('style') || !htmlBox.style.background) return;
        const boxes = Array.prototype.slice.call(body.querySelectorAll('.box')) as HTMLElement[];
        const idx = boxes.indexOf(htmlBox);
        handleCompileBoxClick(dialog, body, idx);
      });
    }

    // 输出面板去重：Vue 重渲染可能残留多个，保证只有一个
    const outs = body.querySelectorAll('.xy-tp-compile-output');
    for (let i = 1; i < outs.length; i++) outs[i].remove();

    // 输出面板（必要时重建）
    let out = dialog.querySelector('.xy-tp-compile-output');
    if (!out) {
      const panel: XyOutputPanel = createOutputPanel(document);
      body.appendChild(panel);
    }
  }

  function handleCompileBoxClick(
    dialog: XyDialogElement,
    body: HTMLElement,
    idx: number
  ): void {
    const result = parseCompileInfoResponse(state.compileInfo).result;
    if (!result) return;
    const testPoints = getTestPoints(result);
    if (idx < 0 || idx >= testPoints.length) return;
    const tp = testPoints[idx];
    if (!tp) return;
    const caseNo = tp.test_case != null ? String(tp.test_case) : String(idx + 1);

    let found = dialog.querySelector('.xy-tp-compile-output');
    if (!found) {
      const panel = createOutputPanel(document);
      body.appendChild(panel);
      found = panel;
    }
    const out = asOutputPanel(found as HTMLElement);

    const isSame = out.__xyActiveIndex === idx && out.style.display !== 'none';
    out.__xyActiveIndex = isSame ? null : idx;

    // 选中态：高亮当前查看输出的测试点
    setSelectedBox(body, isSame ? null : idx);

    if (isSame) {
      out.style.display = 'none';
      return;
    }
    showOutputInPanel(out, caseNo, tp.output);
    if (typeof out.scrollIntoView === 'function') {
      out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  return { onScan };
}
