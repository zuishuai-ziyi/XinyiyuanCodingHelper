/**
 * 确认对话框：优先请求主世界钩子调用站点真正的 ElMessageBox.confirm
 * （与原版下载同一个提示框，含显示动画与图标）。
 * 钩子不可用或超时（400ms）时，兜底为复刻的 ElMessageBox 结构。
 */
import { buildConfirmRequestMessage, isPageMessage } from '../domain/messages';

export interface ConfirmEnv {
  addEventListener(type: 'message', listener: (event: { data?: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data?: unknown }) => void): void;
  postMessage(message: unknown, targetOrigin: string): void;
}

export interface ConfirmDeps {
  window: ConfirmEnv;
  document: Document;
  /** 等待钩子响应的超时（默认 400ms），测试可注入 */
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

function escapeHtml(str: unknown): string {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 兜底确认框：复刻 ElMessageBox 结构（含显示动画与警告图标），
 * 仅当主世界钩子无法调用站点真正的 ElMessageBox 时使用。
 */
export function showFallbackConfirmBox(
  document: Document,
  message: string,
  resolve: (ok: boolean) => void
): void {
  const overlay = document.createElement('div');
  overlay.className = 'el-overlay';
  overlay.style.cssText =
    'z-index:9999998;display:flex;align-items:center;justify-content:center;' +
    'animation:modal-fade-in .3s;';
  overlay.innerHTML = `
    <div class="el-overlay-dialog" style="display:flex;align-items:center;justify-content:center;min-height:100%;animation:dialog-fade-in .3s;">
      <div class="el-message-box" role="dialog">
        <div class="el-message-box__header">
          <div class="el-message-box__title">提示</div>
          <button type="button" class="el-message-box__headerbtn" aria-label="Close" style="border:none;background:none;cursor:pointer;">
            <i class="el-icon"><svg viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path fill="currentColor" d="M764.288 214.592 512 466.88 259.712 214.592a31.36 31.36 0 0 0-44.352 44.352L467.648 511.232l-252.288 252.288a31.36 31.36 0 1 0 44.352 44.352L512 555.584l252.288 252.288a31.36 31.36 0 0 0 44.352-44.352L556.352 511.232l252.288-252.288a31.36 31.36 0 0 0-44.352-44.352z"/></svg></i>
          </button>
        </div>
        <div class="el-message-box__content">
          <div class="el-message-box__container">
            <i class="el-message-box__status el-message-box-icon--warning el-icon"><svg viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path fill="currentColor" d="M512 64a448 448 0 1 1 0 896 448 448 0 0 1 0-896m0 192a58.432 58.432 0 0 0-58.24 63.744l23.36 256.384a35.072 35.072 0 0 0 69.76 0l23.296-256.384A58.432 58.432 0 0 0 512 256m0 512a51.2 51.2 0 1 0 0-102.4 51.2 51.2 0 0 0 0 102.4"></path></svg></i>
            <div class="el-message-box__message"><p>${escapeHtml(message)}</p></div>
          </div>
        </div>
        <div class="el-message-box__btns">
          <button type="button" class="el-button el-button--default el-button--small">取消</button>
          <button type="button" class="el-button el-button--primary el-button--small">确定</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const done = (val: boolean) => {
    overlay.remove();
    resolve(val);
  };
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) done(false);
  });
  overlay.querySelector('.el-message-box__headerbtn')!.addEventListener('click', () => done(false));
  overlay.querySelector('.el-button--default')!.addEventListener('click', () => done(false));
  overlay.querySelector('.el-button--primary')!.addEventListener('click', () => done(true));
}

/** 显示确认框，返回用户是否确认（Promise<boolean>） */
export function showConfirmBox(deps: ConfirmDeps, message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const timeoutMs = deps.timeoutMs ?? 400;
    const doSleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const id = 'xyc' + Math.random().toString(36).slice(2);
    let settled = false;

    const onResult = (e: { data?: unknown }) => {
      const m = e.data;
      if (!isPageMessage(m) || m.type !== 'xy-test-points:confirm-result' || m.id !== id) return;
      deps.window.removeEventListener('message', onResult);
      settled = true;
      if (m.ok === null) {
        showFallbackConfirmBox(deps.document, message, resolve);
      } else {
        resolve(m.ok === true);
      }
    };
    deps.window.addEventListener('message', onResult);

    deps.window.postMessage(buildConfirmRequestMessage(id, message), '*');

    void doSleep(timeoutMs).then(() => {
      if (settled) return;
      deps.window.removeEventListener('message', onResult);
      showFallbackConfirmBox(deps.document, message, resolve);
    });
  });
}
