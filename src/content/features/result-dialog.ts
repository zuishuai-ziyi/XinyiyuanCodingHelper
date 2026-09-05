/**
 * 做题页「判题结果」弹窗 —— 自绘完整面板（2.0 重写）。
 *
 * 面板与「个人中心-我的代码」的「编译信息」弹窗采用同一套站点类结构
 * （info-container / flex-container gap-2 / box），风格统一。
 *
 * 行为要点：
 * - 弹窗打开即重新注入并重新拉取（无缓存），始终只显示最新一次提交；
 * - 弹窗已打开时又发生新提交（记录 ID 变化）→ 立即切换为新记录的加载态；
 * - 轮询跟随弹窗生命周期：关闭即停；代际号（generation）取消旧轮询，
 *   旧响应即使晚到也不会写回 DOM；
 * - 失败/超时显示错误与「重试」按钮；
 * - 状态区固定最小高度，文本框固定高度，三态切换无布局偏移。
 */
import {
  CompileResultData,
  extractScore,
  getTestPoints,
  isAcResult,
  parseCompileInfoResponse,
  shouldShowTestPoints,
} from '../../domain/models';
import { fetchCompileInfoJson } from '../../services/api';
import { pollUntil } from '../../services/poller';
import { ContentState } from '../state';
import { findDialog, findDialogBody, isDialogVisible } from '../ui/dom';
import {
  createErrorView,
  createOutputPanel,
  createTestPointBox,
  setSelectedBox,
  showOutputInPanel,
} from '../ui/test-points';
import { XyOutputPanel } from '../ui/dom';

export interface ResultDialogDeps {
  document: Document;
  state: ContentState;
  fetchLike: (url: string, init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }) => Promise<{ json(): Promise<unknown> }>;
  readToken(): string | null;
  /** 测试点加载完成（或失败）后回调，参数为是否 AC（供"恭喜"功能） */
  onResolved(isAc: boolean): void;
  /** 弹窗关闭时回调（在测试点加载完成前关闭 → 释放被抑制的站点"恭喜"） */
  onDialogClosed(): void;
  intervalMs?: number;
  timeoutMs?: number;
}

export interface ResultDialogFeature {
  onScan(): void;
  /** 新提交消息到达时即时联动（不必等待下一次扫描） */
  onNewSubmit(): void;
}

const DIALOG_TITLE = '判题结果';

interface PanelRefs {
  dialog: HTMLElement;
  body: HTMLElement;
  title: HTMLElement;
  status: HTMLElement;
}

export function createResultDialogFeature(deps: ResultDialogDeps): ResultDialogFeature {
  const { document, state } = deps;

  /** 代际号：弹窗重开 / 新提交 / 重试时递增，用于作废旧的轮询协程 */
  let generation = 0;
  /** 当前面板展示的判题记录 ID（null = 尚未注入） */
  let injectedRecordId: number | null = null;
  let prevVisible = false;

  function onScan(): void {
    const dialog = findDialog(document, DIALOG_TITLE);
    const visible = !!dialog && isDialogVisible(dialog);

    if (!visible) {
      if (prevVisible) {
        generation++; // 关闭：取消进行中的轮询
        injectedRecordId = null;
        prevVisible = false;
        deps.onDialogClosed();
      }
      return;
    }

    if (!prevVisible) {
      prevVisible = true;
      if (state.latestSubmit) openFresh(dialog!);
      return;
    }

    // 弹窗持续可见：始终只显示最新一次提交
    const sub = state.latestSubmit;
    if (sub && sub.recordId !== injectedRecordId) {
      openFresh(dialog!);
    }
  }

  function onNewSubmit(): void {
    onScan();
  }

  /** 全新注入面板并开始一轮加载 */
  function openFresh(dialog: HTMLElement): void {
    const sub = state.latestSubmit;
    if (!sub) return;
    const body = findDialogBody(dialog);
    if (!body) return;

    injectedRecordId = sub.recordId;

    // 删除原弹窗内容（结果/得分/内存/耗时/长度表单），替换为自绘完整面板
    while (body.firstChild) body.removeChild(body.firstChild);
    // 与「编译信息」弹窗同宽，附加统一样式类（兜底样式作用域）
    dialog.style.width = '800px';
    dialog.classList.add('xy-tp-result-dialog');

    body.innerHTML =
      '<div class="info-container">' +
      '<p class="title">测试点信息</p>' +
      '<div class="xy-tp-status"></div>' +
      '</div>';

    const panel: PanelRefs = {
      dialog,
      body,
      title: body.querySelector('.info-container > .title')!,
      status: body.querySelector('.xy-tp-status')!,
    };

    startLoading(panel, sub.recordId);
  }

  /** 渲染加载态并启动一轮跟随生命周期的轮询 */
  async function startLoading(panel: PanelRefs, recordId: number): Promise<void> {
    const gen = ++generation;
    const token = deps.readToken();

    renderLoading(panel);

    if (!token) {
      panel.status.innerHTML =
        '<div class="xy-tp-error-msg">未检测到登录状态（token 缺失），请先在网站登录。</div>';
      return;
    }

    const attempt = async (): Promise<CompileResultData | null> => {
      try {
        const json = await fetchCompileInfoJson(deps.fetchLike, token, recordId);
        return parseCompileInfoResponse(json).result;
      } catch {
        return null; // 网络异常，继续重试
      }
    };

    const outcome = await pollUntil({
      attempt,
      intervalMs: deps.intervalMs ?? 800,
      timeoutMs: deps.timeoutMs ?? 12000,
      shouldContinue: () => gen === generation && isDialogVisible(panel.dialog),
    });

    if (gen !== generation) return; // 已过期（弹窗重开/新提交/重试），丢弃
    if (!isDialogVisible(panel.dialog)) return; // 弹窗已关闭，丢弃
    if (!outcome.ok) {
      if (outcome.reason === 'cancelled') return;
      renderError(panel, recordId);
      deps.onResolved(computeIsAc(null)); // 失败也检查"恭喜"信号（旧版行为）
      return;
    }

    renderResult(panel, outcome.value);
    deps.onResolved(computeIsAc(outcome.value));
  }

  /** AC 判定信号：compileInfo 结果 ∨ 站点轮询的判题结果（每次提交都有，含总分） */
  function computeIsAc(compileResult: CompileResultData | null): boolean {
    return (
      isAcResult(compileResult) ||
      (state.resultInfo != null && isAcResult(state.resultInfo.result))
    );
  }

  /**
   * 取得当前可用的"得分兜底对象"——站点轮询 getResultAsync 的 data（可能含 total），
   * 非对象形态直接当 null，避免把字符串/数字误当作 total 容器。
   * 仅当 resultInfo 属于当前弹窗记录时（recordId 一致）才作为兜底，避免
   * 旧记录的 total 错配到新弹窗。
   */
  function getResultInfoFallback(): { total?: unknown } | null {
    if (state.resultInfo == null || state.resultInfo.recordId !== injectedRecordId) return null;
    const r = state.resultInfo.result;
    if (r && typeof r === 'object') return r as { total?: unknown };
    return null;
  }

  /** 计算本次结果的可展示得分（无有效来源 → null） */
  function computeScore(result: CompileResultData | null): number | null {
    return extractScore(result, getResultInfoFallback());
  }

  /** 在「测试点信息」标题前插入"得分：N"摘要（无得分则不渲染） */
  function prependScore(panel: PanelRefs, result: CompileResultData): void {
    const score = computeScore(result);
    if (score == null) return;
    const row = document.createElement('div');
    row.className = 'xy-tp-score';
    row.textContent = '得分：' + score;
    // 得分属于信息容器而非状态区；标题前插入，保证四种结果视图位置一致
    panel.title.parentElement!.insertBefore(row, panel.title);
  }

  function renderLoading(panel: PanelRefs): void {
    panel.body.querySelector('.xy-tp-score')?.remove();
    panel.status.innerHTML =
      '<div class="xy-tp-loading-text">判题中，测试点加载中…</div>' +
      '<div class="xy-tp-skeletons">' +
      '<div class="xy-tp-skeleton"></div>'.repeat(5) +
      '</div>';
  }

  function renderError(panel: PanelRefs, recordId: number): void {
    panel.status.innerHTML =
      '<div class="xy-tp-error-msg">获取测试点信息失败，请重试；若持续失败可到「个人中心-我的代码-编译信息」查看。</div>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'xy-tp-retry-btn el-button el-button--primary el-button--small';
    btn.textContent = '重试';
    btn.addEventListener('click', () => {
      if (isDialogVisible(panel.dialog)) {
        void startLoading(panel, recordId);
      }
    });
    panel.status.appendChild(btn);
  }

  function renderResult(panel: PanelRefs, result: CompileResultData): void {
    panel.status.innerHTML = '';
    // 清理上一次成功态可能残留的输出面板（错误 → 重试 → 成功的路径）
    panel.body.querySelectorAll('.xy-tp-compile-output').forEach((el) => el.remove());

    if (!shouldShowTestPoints(result)) {
      // 编译错误等情况：错误名称显示在文本框外（粗体黑），仅错误详情在文本框内
      prependScore(panel, result);
      panel.status.appendChild(createErrorView(document, result));
      return;
    }

    const testPoints = getTestPoints(result);
    if (!testPoints.length) {
      // 无测试点数据：仍展示得分摘要（用户最关心的指标）
      prependScore(panel, result);
      const empty = document.createElement('div');
      empty.className = 'xy-tp-empty';
      empty.textContent = '该记录无测试点数据。';
      panel.status.appendChild(empty);
      return;
    }

    prependScore(panel, result);

    const grid = document.createElement('div');
    grid.className = 'flex-container gap-2';
    const out: XyOutputPanel = createOutputPanel(document);
    let activeIndex: number | null = null;

    testPoints.forEach((tp, index) => {
      const box = createTestPointBox(document, tp, index);
      const caseNo = tp.test_case != null ? String(tp.test_case) : String(index + 1);
      box.addEventListener('click', () => {
        const toggleOff = activeIndex === index && out.style.display !== 'none';
        activeIndex = toggleOff ? null : index;
        setSelectedBox(grid, activeIndex);
        if (toggleOff) {
          out.style.display = 'none';
          return;
        }
        showOutputInPanel(out, caseNo, tp.output);
      });
      grid.appendChild(box);
    });

    panel.status.appendChild(grid);
    panel.body.appendChild(out);
  }

  return { onScan, onNewSubmit };
}
