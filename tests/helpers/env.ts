/**
 * 测试公共工具：jsdom 环境、内容脚本装配、弹窗构造、消息派发。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { createContentApp } from '../../src/content/app';
import { ContentApp } from '../../src/content/app';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '../..');
export const FIXTURES_DIR = path.join(ROOT, 'tests', 'fixtures');

export const readFixture = (name: string): string =>
  fs.readFileSync(path.join(FIXTURES_DIR, name), 'utf8');

export const readFixtureJson = <T = unknown>(name: string): T =>
  JSON.parse(readFixture(name)) as T;

export const CSS_TEXT = fs.readFileSync(path.join(ROOT, 'public', 'content.css'), 'utf8');

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export type MockFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<{ json(): Promise<unknown> }>;

export function jsonResponse(json: unknown): { json(): Promise<unknown> } {
  return { json: () => Promise.resolve(json) };
}

/** 做题页 DOM */
export function createPageDom(url = 'https://base.028xuexi.com/pc/section/exercise'): JSDOM {
  return new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
}

/** 我的代码页 DOM */
export function createMyCodeDom(): JSDOM {
  return createPageDom('https://base.028xuexi.com/pc/user/mycode');
}

export interface LoadAppOptions {
  fetch?: MockFetch;
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  exportIntervalMs?: number;
  exportTimeoutMs?: number;
}

/** 注入插件样式并装配内容脚本（使用被测的真实实现） */
export function loadApp(dom: JSDOM, opts: LoadAppOptions = {}): ContentApp {
  const w = dom.window;
  const styleEl = w.document.createElement('style');
  styleEl.textContent = CSS_TEXT;
  w.document.head.appendChild(styleEl);

  // 站点把 token 写入 cookie
  w.document.cookie = 'token=' + encodeURIComponent('test-token-123') + '; path=/';

  const fetchLike: MockFetch =
    opts.fetch ?? ((_url: string) => Promise.resolve(jsonResponse({})));

  const app = createContentApp({
    window: w as unknown as Window,
    document: w.document,
    fetchLike,
    pollIntervalMs: opts.pollIntervalMs,
    pollTimeoutMs: opts.pollTimeoutMs,
    exportIntervalMs: opts.exportIntervalMs,
    exportTimeoutMs: opts.exportTimeoutMs,
  });
  app.start();
  return app;
}

/** 构建 Element Plus 风格的弹窗 DOM，返回弹窗元素 */
export function makeDialog(dom: JSDOM, title: string, bodyHtml?: string): HTMLElement {
  const overlay = dom.window.document.createElement('div');
  overlay.className = 'el-overlay';
  overlay.innerHTML = `
    <div class="el-overlay-dialog">
      <div class="el-dialog">
        <div class="el-dialog__header"><span class="el-dialog__title">${title}</span></div>
        <div class="el-dialog__body">${bodyHtml || ''}</div>
      </div>
    </div>
  `;
  dom.window.document.body.appendChild(overlay);
  return overlay.querySelector('.el-dialog') as HTMLElement;
}

/** 在文档中查找第一个弹窗的 body */
export function dialogBody(dom: JSDOM): HTMLElement {
  const d = dom.window.document.querySelector('.el-dialog');
  return d ? (d.querySelector('.el-dialog__body') as HTMLElement) : (undefined as never);
}

/** 模拟 page-hook 发来的页面消息 */
export function pagePostMessage(dom: JSDOM, msg: unknown): void {
  const ev = new dom.window.MessageEvent('message', {
    data: msg,
    source: dom.window as unknown as Window,
  });
  dom.window.dispatchEvent(ev);
}

export function submitMessage(recordId: number, questionId: number | null): unknown {
  return { source: '__XY_TESTPOINTS__', type: 'xy-test-points:submit', recordId, questionId };
}

export function compileMessage(recordId: number | null, data: unknown): unknown {
  return { source: '__XY_TESTPOINTS__', type: 'xy-test-points:compile', recordId, data };
}

export function resultMessage(recordId: number, data: unknown): unknown {
  return { source: '__XY_TESTPOINTS__', type: 'xy-test-points:result', recordId, data };
}

export function myCodeMessage(data: unknown): unknown {
  return { source: '__XY_TESTPOINTS__', type: 'xy-test-points:mycode', recordId: null, data };
}
