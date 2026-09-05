import { describe, expect, it } from 'vitest';
import {
  compileMessage,
  createMyCodeDom,
  createPageDom,
  dialogBody,
  jsonResponse,
  loadApp,
  makeDialog,
  pagePostMessage,
  readFixtureJson,
  sleep,
} from '../helpers/env';

const WA = () => readFixtureJson('compile_wa.json');
const AC = () => readFixtureJson('compile_ac.json');

/** 站点渲染的「编译信息」弹窗（测试点色块 inline 上色） */
function makeCompileDialog(dom: ReturnType<typeof createPageDom>): HTMLElement {
  const boxes = Array.from({ length: 3 }, (_, i) =>
    `<div class="box" style="background:#67C23A"><span class="middle">#${i + 1}</span></div>`
  ).join('');
  return makeDialog(
    dom,
    '编译信息',
    `<div class="se"><div class="info-container"><p class="title">测试点信息</p><div class="flex-container gap-2">${boxes}</div></div></div>`
  );
}

describe('我的代码页「编译信息」弹窗增强（迁移不变项）', () => {
  it('站点色块可点击查看输出；切换/收起/重开重置（旧 T4 行为）', async () => {
    // 旧 T4 在非我的代码页 URL 下测试弹窗增强（不触发下载区块注入，标题仅一个）
    const dom = createPageDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse({})) });

    makeCompileDialog(dom);
    // 站点请求 compileInfo → 插件拦截到数据
    pagePostMessage(dom, compileMessage(669554, WA()));

    await sleep(200);
    const body = dialogBody(dom);
    const boxEls = body.querySelectorAll('.box');
    expect(boxEls.length).toBe(3);

    // 标题：站点 <p class="title"> 保留，提示用 CSS ::after 显示在右侧（不注入多余标题行）
    expect(body.querySelector('.xy-tp-title-row')).toBeNull();
    const siteTitle = body.querySelector('.title') as HTMLElement;
    expect(siteTitle.textContent!.trim()).toBe('测试点信息');
    expect(dom.window.getComputedStyle(siteTitle).textAlign).toBe('left');
    expect(
      dom.window.getComputedStyle(body.querySelector('.flex-container.gap-2')!).justifyContent
    ).toBe('flex-start');
    expect(body.querySelectorAll('.title').length).toBe(1);
    expect(dom.window.getComputedStyle(siteTitle).marginBottom).toBe('12px');
    const styleEl = dom.window.document.querySelector('style');
    expect(styleEl!.textContent).toContain('点击测试点可查看该点的实际输出');

    // "测试数据下载"区块的标题不受提示规则影响
    const downloadSection = dom.window.document.createElement('div');
    downloadSection.className = 'info-container';
    downloadSection.innerHTML =
      '<p class="title">测试数据下载</p><div class="flex-container"><button>保存输入</button></div>';
    body.appendChild(downloadSection);
    await sleep(30);
    const downloadTitle = downloadSection.querySelector('.title') as HTMLElement;
    expect(dom.window.getComputedStyle(downloadTitle).marginBottom).not.toBe('12px');

    // 点击第一个色块 → 显示输出面板 + 高亮选中
    boxEls[0].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(30);
    const out = body.querySelector('.xy-tp-compile-output') as HTMLElement;
    expect(out).toBeTruthy();
    expect(out.style.display).toBe('block');
    expect(out.querySelector('.xy-tp-inject-pre')!.textContent!.length).toBeGreaterThan(0);
    expect(dom.window.getComputedStyle(out.querySelector('.xy-tp-inject-pre')!).height).toBe('180px');
    expect(boxEls[0].classList.contains('xy-tp-selected')).toBe(true);

    // 点击另一个色块 → 选中态切换
    boxEls[1].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(30);
    expect(boxEls[1].classList.contains('xy-tp-selected')).toBe(true);
    expect(boxEls[0].classList.contains('xy-tp-selected')).toBe(false);

    // 再次点击当前选中的色块 → 收起并取消选中
    boxEls[1].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(30);
    expect(out.style.display).toBe('none');
    expect(boxEls[1].classList.contains('xy-tp-selected')).toBe(false);

    // 关闭弹窗后重新打开 → 输出面板默认收起 + 无选中态
    boxEls[0].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(30);
    expect(out.style.display).toBe('block');
    const overlay = dom.window.document.querySelector('.el-overlay') as HTMLElement;
    overlay.style.display = 'none';
    await sleep(60);
    overlay.style.display = 'block';
    await sleep(120);
    expect(out.style.display).toBe('none');
    expect(boxEls[0].classList.contains('xy-tp-selected')).toBe(false);

    // 手动制造重复的输出面板（模拟 Vue 重渲染残留）→ 扫描后只留一个
    const dup = dom.window.document.createElement('div');
    dup.className = 'xy-tp-compile-output';
    dup.innerHTML = '<pre></pre>';
    body.appendChild(dup);
    await sleep(200);
    expect(body.querySelectorAll('.xy-tp-compile-output').length).toBe(1);
  });

  it('无测试点（CE）时：与做题界面同款展示错误信息', async () => {
    const dom = createMyCodeDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse({})) });

    makeCompileDialog(dom);
    pagePostMessage(dom, compileMessage(624587, readFixtureJson('compile_ce.json')));
    await sleep(200);

    const body = dialogBody(dom);
    // 与做题界面一致：错误名称在文本框外（粗体黑），详情在固定高度文本框内
    const view = body.querySelector('.xy-tp-error-view') as HTMLElement;
    expect(view).toBeTruthy();
    const nameEl = view.querySelector('.xy-tp-error-name') as HTMLElement;
    expect(nameEl).toBeTruthy();
    expect(nameEl.textContent).toContain('编译错误');
    expect(dom.window.getComputedStyle(nameEl).color).toBe('rgb(0, 0, 0)');
    expect(dom.window.getComputedStyle(nameEl).fontWeight).toBe('700');
    const pre = view.querySelector('.xy-tp-inject-pre') as HTMLElement;
    expect(pre).toBeTruthy();
    expect(dom.window.getComputedStyle(pre).height).toBe('180px');
    expect(pre.textContent).toContain('undefined reference');
    // CE 无测试点 → 不增强色块点击
    expect(body.querySelector('.xy-tp-compile-output')).toBeNull();
    // 「编译信息」弹窗不展示得分摘要（得分展示仅作用于做题页「判题结果」弹窗）
    expect(body.querySelector('.xy-tp-score')).toBeNull();
  });

  it('做题页不注入下载区块', async () => {
    const dom = createPageDom(); // 非我的代码页
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse({})) });

    makeCompileDialog(dom);
    pagePostMessage(dom, compileMessage(669554, AC()));
    await sleep(200);

    const body = dialogBody(dom);
    expect(body.querySelector('.xy-tp-dl-btn')).toBeNull();
  });
});
