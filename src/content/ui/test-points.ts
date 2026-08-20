/**
 * 测试点渲染（做题页注入面板与「编译信息」弹窗共用，保证风格统一）。
 */
import { resultMeta } from '../../domain/result-codes';
import { CompileResultData, extractErrorDetail, TestPoint } from '../../domain/models';
import { asOutputPanel, escapeHtml, formatMemory, XyOutputPanel } from './dom';

/** 创建单个测试点色块（站点 .box 结构：top/middle/bottom，inline 背景上色） */
export function createTestPointBox(
  document: Document,
  tp: TestPoint,
  index: number
): HTMLElement {
  const meta = resultMeta(tp.result);
  const caseNo = tp.test_case != null ? String(tp.test_case) : String(index + 1);
  const box = document.createElement('div');
  box.className = 'box';
  box.style.background = meta.color;
  box.dataset.index = String(index);
  box.title = '点击查看测试点 #' + caseNo + ' 输出';
  box.innerHTML =
    '<span class="top">#' + escapeHtml(caseNo) + '</span>' +
    '<span class="middle">' + meta.label + '</span>' +
    '<span class="bottom">' +
    (tp.real_time != null ? tp.real_time + 'ms' : '-') +
    '/ ' + formatMemory(tp.memory) +
    '</span>';
  return box;
}

/** 创建测试点输出面板（与「编译信息」弹窗同款：标题 + 固定高度 pre） */
export function createOutputPanel(document: Document): XyOutputPanel {
  const out = document.createElement('div');
  out.className = 'xy-tp-compile-output';
  out.style.display = 'none';
  out.innerHTML =
    '<div class="xy-tp-inject-output-title"></div><pre class="xy-tp-inject-pre"></pre>';
  return asOutputPanel(out);
}

/** 在输出面板中展示某个测试点的输出 */
export function showOutputInPanel(
  out: XyOutputPanel,
  caseNo: string,
  output: string | null | undefined
): void {
  const title = out.querySelector('.xy-tp-inject-output-title');
  const pre = out.querySelector('.xy-tp-inject-pre');
  if (title) title.textContent = '测试点 #' + caseNo + ' 输出';
  if (pre) pre.textContent = output != null ? output : '(无输出)';
  out.style.display = 'block';
}

/** 高亮容器内第 index 个色块（index 为 null 时全部取消） */
export function setSelectedBox(container: ParentNode, index: number | null): void {
  container.querySelectorAll('.box').forEach((b, i) => {
    (b as HTMLElement).classList.toggle('xy-tp-selected', i === index);
  });
}

/**
 * 创建无测试点的错误展示区（编译错误等）：错误名称在文本框外（粗体黑），
 * 详情在固定高度文本框内。做题页与我的代码页共用，风格统一。
 */
export function createErrorView(document: Document, result: CompileResultData): HTMLElement {
  const container = document.createElement('div');
  container.className = 'xy-tp-error-view';
  const name = result.result ? String(result.result) : '';
  const detail = extractErrorDetail(result) || '无测试点数据';
  container.innerHTML =
    (name ? '<div class="xy-tp-error-name">' + escapeHtml(name) + '</div>' : '') +
    '<pre class="xy-tp-inject-pre">' + escapeHtml(detail) + '</pre>';
  return container;
}
