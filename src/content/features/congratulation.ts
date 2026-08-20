/**
 * AC「恭喜」弹窗。
 *
 * 站点会在 AC 时立刻弹出全屏"恭喜"（显示约 3 秒）。本功能把它延迟到
 * 测试点加载完成后，用同样的样式重新弹出：
 *   - 加载期间抑制站点提前弹出的 .congratulation；
 *   - 加载完成且 AC → 插件自行弹出（站点那份保持隐藏）；
 *   - 加载完成但非 AC → 释放被抑制的站点元素（防误抑制）；
 *   - 弹窗在加载完成前被关闭 → 立即释放站点元素（站点只对 AC 弹"恭喜"，
 *     信号有效，用户不至于永远看不到）。
 */
import { ContentState } from '../state';
import { isDialogVisible } from '../ui/dom';

const DEFAULT_CONGRATULATION_IMG = 'https://base.028xuexi.com/pc/_nuxt/congratulation.602b6342.gif';

export interface CongratulationDeps {
  document: Document;
  state: ContentState;
  findResultDialog(): HTMLElement | null;
}

export interface CongratulationFeature {
  /** 每轮扫描：判题结果弹窗可见且本轮未定 → 抑制站点"恭喜" */
  preScan(): void;
  /** 测试点加载完成（或失败）；isAc 时弹出插件自己的"恭喜" */
  resolve(isAc: boolean): void;
  /** 判题结果弹窗关闭（本轮未定 → 释放被抑制的站点"恭喜"并重置） */
  dialogClosed(): void;
}

export function createCongratulationFeature(deps: CongratulationDeps): CongratulationFeature {
  const { document, state } = deps;
  let suppressed: HTMLElement[] = [];
  let resolved = false;

  function preScan(): void {
    if (resolved) return;
    const dialog = deps.findResultDialog();
    if (!dialog || !isDialogVisible(dialog)) return;
    document.querySelectorAll('.congratulation').forEach((el) => {
      const htmlEl = el as HTMLElement & { __xyTPHidden?: boolean };
      if (htmlEl.__xyTPHidden) return;
      htmlEl.__xyTPHidden = true;
      const img = htmlEl.querySelector('img');
      if (img && img.src) state.congratulationImg = img.src;
      htmlEl.style.display = 'none';
      suppressed.push(htmlEl);
    });
  }

  function releaseSuppressed(): void {
    for (const el of suppressed) {
      el.style.display = '';
      delete (el as HTMLElement & { __xyTPHidden?: boolean }).__xyTPHidden;
    }
    suppressed = [];
  }

  function resolve(isAc: boolean): void {
    if (resolved) return;
    resolved = true;
    if (isAc) {
      showCongratulation();
    } else {
      releaseSuppressed();
    }
  }

  function dialogClosed(): void {
    if (!resolved) {
      releaseSuppressed(); // 本轮未定：让站点自己的"恭喜"恢复显示
    }
    resolved = false;
    suppressed = [];
  }

  /** 用与站点相同的样式弹出全屏"恭喜"图片 */
  function showCongratulation(): void {
    if (document.querySelector('.xy-tp-congratulation')) return; // 已在显示
    const overlay = document.createElement('div');
    overlay.className = 'xy-tp-congratulation';
    overlay.style.cssText =
      'position:fixed;top:0;left:0;width:100%;height:100%;' +
      'background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;' +
      'z-index:9999999;cursor:pointer;';
    const img = document.createElement('img');
    img.src = state.congratulationImg || DEFAULT_CONGRATULATION_IMG;
    img.style.cssText = 'max-height:80%;max-width:80%;object-fit:contain;position:relative;';
    overlay.appendChild(img);
    overlay.addEventListener('click', () => overlay.remove());
    document.body.appendChild(overlay);
    setTimeout(() => overlay.remove(), 3000);
  }

  return { preScan, resolve, dialogClosed };
}
