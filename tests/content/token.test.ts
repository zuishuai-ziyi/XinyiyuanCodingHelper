import { describe, expect, it } from 'vitest';
import {
  createPageDom,
  dialogBody,
  jsonResponse,
  loadApp,
  makeDialog,
  pagePostMessage,
  readFixtureJson,
  sleep,
  submitMessage,
} from '../helpers/env';

const AC = () => readFixtureJson('compile_ac.json');

describe('登录 token（cookie / localStorage）', () => {
  it('从 cookie 读取 token 并用于 compileInfo 请求头', async () => {
    const dom = createPageDom();
    let sentToken: unknown = null;
    const mockFetch = (
      _url: string,
      init?: { headers?: Record<string, string> }
    ) => {
      sentToken = init?.headers?.token ?? null;
      return Promise.resolve(jsonResponse(AC()));
    };
    loadApp(dom, { fetch: mockFetch });

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);
    expect(sentToken).toBe('test-token-123');
  });

  it('cookie 缺失时回退到 localStorage', async () => {
    const dom = createPageDom();
    // loadApp 写入 cookie 后清除，改用 localStorage
    dom.window.document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    dom.window.localStorage.setItem('token', 'local-token-xyz');
    let sentToken: unknown = null;
    const mockFetch = (_url: string, init?: { headers?: Record<string, string> }) => {
      sentToken = init?.headers?.token ?? null;
      return Promise.resolve(jsonResponse(AC()));
    };
    loadApp(dom, { fetch: mockFetch });
    dom.window.document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);
    expect(sentToken).toBe('local-token-xyz');
  });

  it('未登录时提示且不发起请求', async () => {
    const dom = createPageDom();
    let called = false;
    loadApp(dom, {
      fetch: () => {
        called = true;
        return Promise.resolve(jsonResponse({}));
      },
    });
    // 清除 cookie 与 localStorage（loadApp 写入的）
    dom.window.document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    dom.window.localStorage.clear();

    pagePostMessage(dom, submitMessage(111, 222));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(120);

    const inject = dialogBody(dom).querySelector('.xy-tp-status') as HTMLElement;
    expect(inject.textContent).toContain('未检测到登录状态');
    expect(called).toBe(false);
  });
});
