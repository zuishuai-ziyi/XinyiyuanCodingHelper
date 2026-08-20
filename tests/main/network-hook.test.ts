import { describe, expect, it } from 'vitest';
import { installConfirmBridge, installNetworkHook } from '../../src/main/hook';
import { readFixtureJson, sleep } from '../helpers/env';

describe('网络钩子（fetch / XHR 拦截）', () => {
  it('捕获提交、编译信息、判题结果、我的代码响应并转发消息', async () => {
    const messages: Array<Record<string, unknown>> = [];
    const mockFetch = (url: string) => {
      const json = url.indexOf('submitSectionProblemAsync') !== -1
        ? readFixtureJson('submit_ok.json')
        : url.indexOf('/user/compileInfo') !== -1
          ? readFixtureJson('compile_ac.json')
          : url.indexOf('/question/getResultAsync') !== -1
            ? readFixtureJson('get_result.json')
            : url.indexOf('/user/myCode') !== -1
              ? readFixtureJson('mycode_list.json')
              : null;
      const resp = { clone: () => resp, json: () => Promise.resolve(json) };
      return Promise.resolve(resp);
    };

    /* eslint-disable @typescript-eslint/no-explicit-any */
    const win: {
      fetch: (...args: any[]) => Promise<any>;
      postMessage(msg: Record<string, unknown>): void;
    } = {
      fetch: mockFetch as any,
      postMessage(msg: Record<string, unknown>) {
        messages.push(msg);
      },
    };
    /* eslint-enable @typescript-eslint/no-explicit-any */
    installNetworkHook(win);
    const call = (url: string, init?: { method?: string; body?: string }) =>
      win.fetch(url, init);

    // 1) 提交接口 → submit 消息
    await call('https://base.028xuexi.com/api/user.section_question/submitSectionProblemAsync', {
      method: 'POST',
      body: '{"id":4118,"src":"code"}',
    });
    await sleep(50);
    const subMsg = messages.find((m) => m.type === 'xy-test-points:submit');
    expect(subMsg, '提交响应发出 submit 消息').toBeTruthy();
    expect(subMsg?.recordId).toBe(669555);
    expect(subMsg?.questionId).toBe(4118);

    // 2) compileInfo 接口 → compile 消息（携带完整响应）
    await call('https://base.028xuexi.com/api/user/compileInfo?id=620633&history=0', {
      method: 'GET',
    });
    await sleep(50);
    const compMsg = messages.find((m) => m.type === 'xy-test-points:compile');
    expect(compMsg, 'compileInfo 响应发出 compile 消息').toBeTruthy();
    expect(compMsg?.recordId).toBe(620633);
    expect((compMsg?.data as { data?: { result?: unknown } })?.data?.result).toBeTruthy();

    // 3) getResultAsync 接口 → result 消息（携带 submit_id 与总分）
    await call('https://base.028xuexi.com/api/question/getResultAsync', {
      method: 'POST',
      body: '{"submit_id":669555}',
    });
    await sleep(50);
    const resMsg = messages.find((m) => m.type === 'xy-test-points:result');
    expect(resMsg, '判题结果接口发出 result 消息').toBeTruthy();
    expect(resMsg?.recordId).toBe(669555);
    expect((resMsg?.data as { data?: { total?: string } })?.data?.total).toBe('100.00');

    // 4) myCode 列表接口 → mycode 消息
    await call('https://base.028xuexi.com/api/user/myCode?page_no=1&page_size=10', {
      method: 'GET',
    });
    await sleep(50);
    const mcMsg = messages.find((m) => m.type === 'xy-test-points:mycode');
    expect(mcMsg, 'myCode 接口发出 mycode 消息').toBeTruthy();
    expect(Array.isArray((mcMsg?.data as { data?: { lists?: unknown } })?.data?.lists)).toBe(true);

    // 5) 无关接口 → 不发消息
    await call('https://base.028xuexi.com/api/user/userInfo', { method: 'GET' });
    await sleep(50);
    expect(messages.length).toBe(4);
  });

  it('通过 XMLHttpRequest 拦截提交响应', async () => {
    const messages: Array<Record<string, unknown>> = [];
    class MockXHR {
      __xyHookReq: { url: string; method: string } = { url: '', method: '' };
      listeners: Record<string, () => void> = {};
      open(method: string, url: string) {
        this.__xyHookReq = { url, method };
      }
      addEventListener(ev: string, fn: () => void) {
        this.listeners[ev] = fn;
      }
      send() {
        // 模拟加载完成
        (this as unknown as { responseText: string }).responseText = JSON.stringify(
          readFixtureJson('submit_ok.json')
        );
        this.listeners['load']?.();
      }
    }
    const win = {
      fetch: undefined,
      XMLHttpRequest: MockXHR,
      postMessage(msg: Record<string, unknown>) {
        messages.push(msg);
      },
    };
    installNetworkHook(win);

    const xhr = new (win.XMLHttpRequest as unknown as new () => MockXHR)();
    xhr.open('POST', 'https://base.028xuexi.com/api/user.section_question/submitSectionProblemAsync');
    xhr.send();

    await sleep(20);
    const subMsg = messages.find((m) => m.type === 'xy-test-points:submit');
    expect(subMsg).toBeTruthy();
    expect(subMsg?.recordId).toBe(669555);
  });

  it('重复安装只生效一次', async () => {
    const messages: Array<Record<string, unknown>> = [];
    const resp = {
      clone: () => resp,
      json: () => Promise.resolve(readFixtureJson('submit_ok.json')),
    };
    const win = {
      fetch: (_url: string) => Promise.resolve(resp),
      postMessage(msg: Record<string, unknown>) {
        messages.push(msg);
      },
    };
    installNetworkHook(win);
    installNetworkHook(win); // 第二次应被标记挡掉

    await win.fetch('https://base.028xuexi.com/api/user.section_question/submitSectionProblemAsync');
    await sleep(50);
    expect(messages.length).toBe(1);
  });
});

describe('确认桥（调用站点真正的 ElMessageBox）', () => {
  it('优先走 window.ElMessageBox.confirm', async () => {
    const messages: Array<Record<string, unknown>> = [];
    const confirmCalls: Array<{ msg: string; title: string; opts: Record<string, unknown> }> = [];
    let handler: ((e: { data: unknown }) => void) | null = null;
    const env = {
      addEventListener(_t: string, fn: (e: { data: unknown }) => void) {
        handler = fn;
      },
      postMessage(msg: unknown) {
        messages.push(msg as Record<string, unknown>);
      },
      ElMessageBox: {
        confirm(msg: string, title: string, opts: unknown) {
          confirmCalls.push({ msg, title, opts: opts as Record<string, unknown> });
          return Promise.resolve('confirm');
        },
      },
      document: { getElementById: () => null },
    };
    installConfirmBridge(env);
    handler!({
      data: {
        source: '__XY_TESTPOINTS__',
        type: 'xy-test-points:confirm-request',
        id: 't1',
        message: '是否继续？',
      },
    });
    await sleep(50);

    expect(confirmCalls.length).toBe(1);
    expect(confirmCalls[0].msg).toBe('是否继续？');
    expect(confirmCalls[0].title).toBe('提示');
    expect((confirmCalls[0].opts as { type: string }).type).toBe('warning');
    const cfm = messages.find((m) => m.type === 'xy-test-points:confirm-result');
    expect(cfm?.id).toBe('t1');
    expect(cfm?.ok).toBe(true);
  });

  it('兜底走 Vue 应用实例的 $confirm（__nuxt 根元素）', async () => {
    const messages: Array<Record<string, unknown>> = [];
    const confirmCalls: Array<{ msg: string; title: string }> = [];
    const rootEl = {
      __vue_app__: {
        config: {
          globalProperties: {
            $confirm: (msg: string, title: string) => {
              confirmCalls.push({ msg, title });
              return Promise.resolve('confirm');
            },
          },
        },
      },
    };
    let handler: ((e: { data: unknown }) => void) | null = null;
    const env = {
      addEventListener(_t: string, fn: (e: { data: unknown }) => void) {
        handler = fn;
      },
      postMessage(msg: Record<string, unknown>) {
        messages.push(msg);
      },
      ElMessageBox: undefined,
      document: { getElementById: (id: string) => (id === '__nuxt' ? rootEl : null) },
    };
    installConfirmBridge(env);
    handler!({
      data: {
        source: '__XY_TESTPOINTS__',
        type: 'xy-test-points:confirm-request',
        id: 't2',
        message: '确定吗？',
      },
    });
    await sleep(50);

    expect(confirmCalls.length).toBe(1);
    expect(confirmCalls[0].msg).toBe('确定吗？');
    expect(confirmCalls[0].title).toBe('提示');
    const cfm = messages.find((m) => m.type === 'xy-test-points:confirm-result');
    expect(cfm?.ok).toBe(true);
  });

  it('无法访问 ElMessageBox 时回传 null（内容脚本走兜底框）', async () => {
    const messages: Array<Record<string, unknown>> = [];
    let handler: ((e: { data: unknown }) => void) | null = null;
    const env = {
      addEventListener(_t: string, fn: (e: { data: unknown }) => void) {
        handler = fn;
      },
      postMessage(msg: Record<string, unknown>) {
        messages.push(msg);
      },
      ElMessageBox: undefined,
      document: { getElementById: () => null },
    };
    installConfirmBridge(env);
    handler!({
      data: {
        source: '__XY_TESTPOINTS__',
        type: 'xy-test-points:confirm-request',
        id: 't3',
        message: 'x',
      },
    });
    await sleep(50);
    const cfm = messages.find((m) => m.type === 'xy-test-points:confirm-result');
    expect(cfm?.ok).toBeNull();
  });
});
