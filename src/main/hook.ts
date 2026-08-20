/**
 * MAIN world 页面钩子：网络拦截 + ElMessageBox 确认桥。
 *
 * 之所以需要 MAIN world：content script 处于隔离世界，无法覆盖
 * 页面自身的 window.fetch / XMLHttpRequest，也无法访问 Vue 应用实例，
 * 因此必须在页面主世界挂钩。
 */
import {
  buildCompileMessage,
  buildConfirmResultMessage,
  buildMyCodeMessage,
  buildResultMessage,
  buildSubmitMessage,
  isPageMessage,
  MSG_SOURCE,
} from '../domain/messages';
import {
  extractQuestionIdFromRequest,
  extractRecordId,
  extractSubmitIdFromBody,
} from '../domain/models';
import { isCompileUrl, isMyCodeUrl, isResultUrl, isSubmitUrl } from '../domain/endpoints';

export interface HookEnv {
  /* 站点自身的 fetch（含任意调用签名） */
  fetch?: (...args: any[]) => Promise<any>;
  XMLHttpRequest?: unknown;
  postMessage(message: unknown, targetOrigin?: string): void;
  __XY_TESTPOINTS_HOOK__?: boolean;
}

interface HookedResponse {
  clone?: () => { json(): Promise<unknown> };
}

/** 拦截站点自身的 fetch / XMLHttpRequest 并转发关注接口的响应 */
export function installNetworkHook(env: HookEnv): void {
  if (env.__XY_TESTPOINTS_HOOK__) return;
  env.__XY_TESTPOINTS_HOOK__ = true;

  const notify = (msg: unknown) => {
    env.postMessage(msg, '*');
  };

  const handleJson = (json: unknown, reqUrl: string, reqBody: unknown) => {
    const data = (json as { data?: unknown } | null)?.data;
    const recordId = extractRecordId(data);
    if (isSubmitUrl(reqUrl) && recordId) {
      const questionId = extractQuestionIdFromRequest(reqUrl, reqBody);
      notify(buildSubmitMessage(recordId, questionId, reqUrl));
    } else if (isCompileUrl(reqUrl)) {
      notify(buildCompileMessage(recordId, json, reqUrl));
    } else if (isResultUrl(reqUrl)) {
      const submitId = extractSubmitIdFromBody(reqBody);
      if (submitId) {
        notify(buildResultMessage(submitId, json, reqUrl));
      }
    } else if (isMyCodeUrl(reqUrl)) {
      notify(buildMyCodeMessage(json, reqUrl));
    }
  };

  /* ---------- 挂钩 window.fetch ---------- */
  const originalFetch = env.fetch;
  if (typeof originalFetch === 'function') {
    env.fetch = function hookedFetch(this: unknown, ...args: unknown[]) {
      const promise = originalFetch.apply(this, args) as Promise<HookedResponse>;
      try {
        const req = args[0] as string | { url?: string } | undefined;
        const reqUrl = typeof req === 'string' ? req : (req && req.url) || '';
        const init = (args[1] as { body?: unknown } | undefined) || {};
        const reqBody = init.body;
        const watched =
          isSubmitUrl(reqUrl) || isCompileUrl(reqUrl) || isResultUrl(reqUrl) || isMyCodeUrl(reqUrl);
        if (watched) {
          void promise
            .then((response) => {
              if (!response || typeof response.clone !== 'function') return;
              response
                .clone()
                .json()
                .then((json) => handleJson(json, reqUrl, reqBody))
                .catch(() => {
                  /* 非 JSON 响应（如错误页），忽略 */
                });
            })
            .catch(() => {
              /* ignore */
            });
        }
      } catch {
        /* ignore */
      }
      return promise;
    };
  }

  /* ---------- 挂钩 XMLHttpRequest ---------- */
  interface PatchedXHRProto {
    open: (this: any, ...args: unknown[]) => unknown;
    send: (this: any, ...args: unknown[]) => unknown;
  }
  const XHR = env.XMLHttpRequest as { prototype?: PatchedXHRProto } | undefined;

  if (XHR && XHR.prototype && typeof XHR.prototype.open === 'function') {
    const originalOpen = XHR.prototype.open;
    const originalSend = XHR.prototype.send;

    type XHRInstance = {
      __xyHookReq?: { url?: string; method?: string };
      addEventListener?: (type: string, listener: () => void) => void;
      responseText?: string;
    } & Record<string, unknown>;

    XHR.prototype.open = function hookedOpen(this: XHRInstance, ...args) {
      this.__xyHookReq = {
        url: String(args[1] ?? ''),
        method: String(args[0] ?? 'GET').toUpperCase(),
      };
      return originalOpen.apply(this, args);
    };

    XHR.prototype.send = function hookedSend(this: XHRInstance, ...args) {
      const url = this.__xyHookReq?.url || '';
      const watched =
        isSubmitUrl(url) || isCompileUrl(url) || isResultUrl(url) || isMyCodeUrl(url);
      if (url && watched) {
        this.addEventListener?.('load', () => {
          try {
            const json = JSON.parse(this.responseText ?? '');
            handleJson(json, url, args[0]);
          } catch {
            /* ignore */
          }
        });
      }
      return originalSend.apply(this, args);
    };
  }
}

export interface ConfirmBridgeEnv {
  addEventListener(type: 'message', listener: (event: { data?: unknown }) => void): void;
  postMessage(message: unknown, targetOrigin?: string): void;
  ElMessageBox?:
    | { confirm?: (message: string, title: string, options: unknown) => Promise<unknown> }
    | null;
  document: {
    getElementById(id: string): ({
      __vue_app__?: unknown;
      __vue__?: unknown;
    } & Record<string, unknown>) | null;
  };
}

/**
 * 响应内容脚本的确认请求：调用站点真正的 ElMessageBox 确认框。
 * 内容脚本（隔离世界）读不到 Vue 应用实例，必须由主世界的钩子来调用。
 */
export function installConfirmBridge(env: ConfirmBridgeEnv): void {
  env.addEventListener('message', (e) => {
    const msg = e.data;
    if (!isPageMessage(msg) || msg.type !== 'xy-test-points:confirm-request') return;
    const id = msg.id;
    const reply = (ok: boolean | null) =>
      env.postMessage(buildConfirmResultMessage(id, ok), '*');

    try {
      const options = { type: 'warning', confirmButtonText: '确定', cancelButtonText: '取消' };
      type ConfirmFn = (message: string, title: string, options: unknown) => Promise<unknown>;
      let fn: ConfirmFn | null = null;
      if (env.ElMessageBox && typeof env.ElMessageBox.confirm === 'function') {
        fn = env.ElMessageBox.confirm.bind(env.ElMessageBox) as ConfirmFn;
      } else {
        const root =
          env.document.getElementById('__nuxt') || env.document.getElementById('app');
        const app = (root && (root.__vue_app__ || root.__vue__)) as
          | { config?: { globalProperties?: Record<string, unknown> } }
          | undefined;
        const gp = app && app.config && app.config.globalProperties;
        if (gp && typeof gp.$confirm === 'function') {
          fn = gp.$confirm as unknown as ConfirmFn;
        } else if (
          gp &&
          (gp.$msgbox as { confirm?: unknown }) &&
          typeof (gp.$msgbox as { confirm?: unknown }).confirm === 'function'
        ) {
          fn = (gp.$msgbox as unknown as { confirm: ConfirmFn }).confirm.bind(
            gp.$msgbox as unknown as { confirm: ConfirmFn }
          );
        }
      }
      if (typeof fn !== 'function') {
        reply(null); // 无法访问真实 ElMessageBox，让内容脚本走兜底
        return;
      }
      const confirmFn: ConfirmFn = fn;
      confirmFn(msg.message, '提示', options).then(
        () => reply(true),
        () => reply(false)
      );
    } catch {
      reply(null);
    }
  });
}

export { MSG_SOURCE };
