import { describe, expect, it } from 'vitest';
import {
  createPageDom,
  jsonResponse,
  loadApp,
  makeDialog,
  pagePostMessage,
  readFixtureJson,
  resultMessage,
  sleep,
  submitMessage,
} from '../helpers/env';

const AC = () => readFixtureJson('compile_ac.json');
const CE = () => readFixtureJson('compile_ce.json');
const GET_RESULT = () => readFixtureJson('get_result.json');

function addSiteCongratulation(dom: ReturnType<typeof createPageDom>): HTMLElement {
  const el = dom.window.document.createElement('div');
  el.className = 'congratulation';
  el.innerHTML = '<img src="https://base.028xuexi.com/pc/_nuxt/congratulation.602b6342.gif"/>';
  dom.window.document.body.appendChild(el);
  return el;
}

describe('AC「恭喜」（测试点加载完成后再弹）', () => {
  it('AC：站点提前弹出的"恭喜"被隐藏，测试点加载完成后插件弹出', async () => {
    const dom = createPageDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse(AC())) });

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');

    // 站点在 AC 时与弹窗同时弹出的"恭喜"（应被隐藏，等待测试点加载完成后再弹）
    const siteCongrats = addSiteCongratulation(dom);

    await sleep(150);

    expect(siteCongrats.style.display).toBe('none'); // 站点先弹的被抑制

    const myCongrats = dom.window.document.querySelector('.xy-tp-congratulation') as HTMLElement;
    expect(myCongrats).toBeTruthy(); // 测试点加载完成后弹出
    expect(myCongrats.querySelector('img')).toBeTruthy();

    // 点击后关闭
    myCongrats.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(20);
    expect(dom.window.document.querySelector('.xy-tp-congratulation')).toBeNull();
  });

  it('后续满分提交（非首次）也弹"恭喜"（依据判题结果总分）', async () => {
    const dom = createPageDom();
    // compileInfo 返回非 AC（模拟测试点加载异常），且站点不弹"恭喜"（后续提交不再弹）
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse(CE())) });

    // 提交 → 判题结果接口（总分 100）
    pagePostMessage(dom, submitMessage(669555, 4118));
    pagePostMessage(dom, resultMessage(669555, GET_RESULT()));

    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);

    expect(dom.window.document.querySelector('.xy-tp-congratulation')).toBeTruthy();
  });

  it('非 AC：不弹"恭喜"，被抑制的站点元素恢复显示（防误抑制）', async () => {
    const dom = createPageDom();
    // WA 数据 + 判题结果总分 60 → 非 AC
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse(CE())) });
    pagePostMessage(dom, submitMessage(1, 2));
    pagePostMessage(dom, resultMessage(1, { code: 1, data: { total: '60.00' } }));

    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    const siteCongrats = addSiteCongratulation(dom);

    await sleep(150);

    expect(dom.window.document.querySelector('.xy-tp-congratulation')).toBeNull();
    expect(siteCongrats.style.display).toBe(''); // 释放恢复
  });

  it('弹窗在加载完成前关闭：立即释放被抑制的站点"恭喜"', async () => {
    const dom = createPageDom();
    // 慢速响应：加载完成前关闭弹窗
    let release: ((v: { json(): Promise<unknown> }) => void) | null = null;
    loadApp(dom, {
      fetch: () =>
        new Promise((resolve) => {
          release = resolve;
        }) as Promise<{ json(): Promise<unknown> }>,
    });

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    const siteCongrats = addSiteCongratulation(dom);
    await sleep(50);
    expect(siteCongrats.style.display).toBe('none'); // 加载期间被抑制

    // 关闭弹窗（加载未完成）
    const overlay = dom.window.document.querySelector('.el-overlay') as HTMLElement;
    overlay.style.display = 'none';
    await sleep(50);

    expect(siteCongrats.style.display).toBe(''); // 立即释放
    expect(dom.window.document.querySelector('.xy-tp-congratulation')).toBeNull();

    // 晚到的响应不再触发"恭喜"（轮询已取消）
    release!(jsonResponse(AC()));
    await sleep(80);
    expect(dom.window.document.querySelector('.xy-tp-congratulation')).toBeNull();
  });
});
