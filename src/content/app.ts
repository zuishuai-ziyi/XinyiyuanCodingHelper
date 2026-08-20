/**
 * 内容脚本应用（依赖注入工厂，测试可直接构造）。
 */
import { FetchLike } from '../services/api';
import { showConfirmBox } from '../services/confirm';
import { readToken } from '../services/token';
import { createScanner } from './scanner';
import { createCompileDialogFeature } from './features/compile-dialog';
import { createCongratulationFeature } from './features/congratulation';
import { createExportFeature } from './features/export-inputs';
import { createResultDialogFeature } from './features/result-dialog';
import { ContentState, createState, handlePageMessage } from './state';
import { findDialog } from './ui/dom';

export interface ContentDeps {
  window: Window;
  document: Document;
  fetchLike: FetchLike;
  /** 做题页轮询间隔/超时（默认 800ms / 12000ms），测试可注入 */
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  /** 导出流程轮询间隔/超时（默认 1000ms / 30000ms），测试可注入 */
  exportIntervalMs?: number;
  exportTimeoutMs?: number;
}

export interface ContentApp {
  start(): void;
  stop(): void;
  readonly state: ContentState;
}

export function createContentApp(deps: ContentDeps): ContentApp {
  const { window, document } = deps;
  const state = createState();

  const readTokenNow = () =>
    readToken({
      getCookie: () => document.cookie,
      getLocalStorageItem: (key) => {
        try {
          return window.localStorage.getItem(key);
        } catch {
          return null;
        }
      },
    });

  const findResultDialog = () => findDialog(document, '判题结果');

  const winUrl = (
    window as unknown as {
      URL: { createObjectURL(blob: Blob): string; revokeObjectURL(url: string): void };
    }
  ).URL;

  const congratulation = createCongratulationFeature({
    document,
    state,
    findResultDialog,
  });

  const exportFeature = createExportFeature({
    document,
    alert: (message) => window.alert(message),
    state,
    fetchLike: deps.fetchLike,
    readToken: readTokenNow,
    showConfirm: (message) => showConfirmBox({ window, document }, message),
    createObjectUrl: (blob) => winUrl.createObjectURL(blob),
    revokeObjectUrl: (url) => winUrl.revokeObjectURL(url),
    intervalMs: deps.exportIntervalMs,
    timeoutMs: deps.exportTimeoutMs,
  });

  const resultDialog = createResultDialogFeature({
    document,
    state,
    fetchLike: deps.fetchLike,
    readToken: readTokenNow,
    onResolved: (isAc) => congratulation.resolve(isAc),
    onDialogClosed: () => congratulation.dialogClosed(),
    intervalMs: deps.pollIntervalMs,
    timeoutMs: deps.pollTimeoutMs,
  });

  const compileDialog = createCompileDialogFeature({
    document,
    state,
    isMyCodePage: () => document.location.pathname.indexOf('/user/mycode') !== -1,
    ensureDownloadSection: (body) => exportFeature.ensureDownloadSection(body),
  });

  const scanner = createScanner({
    document,
    // jsdom 与真实浏览器均从目标 window 获取 MutationObserver
    MutationObserver: (window as unknown as { MutationObserver: typeof MutationObserver })
      .MutationObserver,
    onScan: () => {
      // 与旧版扫描顺序一致：抑制站点"恭喜" → 判题结果弹窗 → 编译信息弹窗
      congratulation.preScan();
      resultDialog.onScan();
      compileDialog.onScan();
    },
  });

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window) return;
    const kind = handlePageMessage(state, event.data);
    if (kind === 'submit') {
      // 新提交到达：若判题结果弹窗正打开，立即切换为最新提交（不必等下一轮扫描）
      resultDialog.onNewSubmit();
    }
  };

  return {
    state,
    start() {
      window.addEventListener('message', onMessage as EventListener);
      scanner.start();
    },
    stop() {
      window.removeEventListener('message', onMessage as EventListener);
      scanner.stop();
    },
  };
}
