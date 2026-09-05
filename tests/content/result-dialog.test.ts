import { describe, expect, it } from 'vitest';
import {
  createPageDom,
  dialogBody,
  jsonResponse,
  loadApp,
  makeDialog,
  pagePostMessage,
  readFixtureJson,
  resultMessage,
  sleep,
  submitMessage,
  LoadAppOptions,
  MockFetch,
} from '../helpers/env';

const AC = () => readFixtureJson('compile_ac.json');
const CE = () => readFixtureJson('compile_ce.json');
const WA = () => readFixtureJson('compile_wa.json');

/** 快速轮询参数（测试不等待真实 800ms/12s） */
const fastPoll = { pollIntervalMs: 20, pollTimeoutMs: 200 };

interface Ctx {
  fetchCount: number;
}

function setup(fixtureJson: () => unknown, ctx: Ctx, opts: LoadAppOptions = {}) {
  const dom = createPageDom();
  const mockFetch: MockFetch = () => {
    ctx.fetchCount++;
    return Promise.resolve(jsonResponse(fixtureJson()));
  };
  const app = loadApp(dom, { fetch: mockFetch, ...fastPoll, ...opts });
  return { dom, app };
}

describe('做题页「判题结果」弹窗（重写版）', () => {
  it('打开弹窗即注入自绘面板：摘要 + 站点类结构测试点网格', async () => {
    const ctx: Ctx = { fetchCount: 0 };
    const { dom } = setup(AC, ctx);

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"><div class="el-form-item"><span>答案正确</span></div></form>');
    await sleep(150);

    const body = dialogBody(dom);

    // 原弹窗表单被替换，body 仅剩自绘面板（测试点区 + 输出面板，无站点摘要）
    expect(body.querySelector('.el-form')).toBeNull();
    expect(body.children.length).toBe(2);
    expect(body.children[0].classList.contains('info-container')).toBe(true);
    expect(body.children[1].classList.contains('xy-tp-compile-output')).toBe(true);

    // 站点类结构：info-container + title + flex-container gap-2 + box（与「编译信息」弹窗一致）
    const container = body.querySelector('.info-container') as HTMLElement;
    expect(container.querySelector('.title')!.textContent!.trim()).toBe('测试点信息');
    const grid = container.querySelector('.flex-container.gap-2') as HTMLElement;
    expect(grid).toBeTruthy();
    const boxes = grid.querySelectorAll('.box');
    expect(boxes.length).toBe(10);

    // 色块内容：站点 box 结构 + inline 背景上色
    const first = boxes[0] as HTMLElement;
    expect(first.style.background.toLowerCase()).toContain('103, 194, 58'); // #67C23A
    expect(first.querySelector('.top')!.textContent).toBe('#1');
    expect(first.querySelector('.middle')!.textContent).toBe('AC');
    expect(first.querySelector('.bottom')!.textContent).toContain('3ms/ 1636.00KB');

    // 弹窗宽度与统一样式类
    const dialog = dom.window.document.querySelector('.el-dialog') as HTMLElement;
    expect(dialog.style.width).toBe('800px');
    expect(dialog.classList.contains('xy-tp-result-dialog')).toBe(true);

    // 提示语由 CSS ::after 显示（同编译信息弹窗，不注入额外 DOM）
    const styleText = dom.window.document.querySelector('style')!.textContent!;
    expect(styleText).toContain('点击测试点可查看该点的实际输出');
    expect(body.querySelectorAll('.title').length).toBe(1);

    // 得分摘要：AC → 得分：100（compileInfo.score=100，取最直接来源）
    const status = body.querySelector('.xy-tp-status') as HTMLElement;
    const scoreEl = body.querySelector('.xy-tp-score') as HTMLElement;
    expect(scoreEl).toBeTruthy();
    expect(scoreEl.textContent).toBe('得分：100');
    // 得分摘要位于「测试点信息」标题之前，不属于状态区
    const title = container.querySelector('.title') as HTMLElement;
    expect(scoreEl.parentElement).toBe(container);
    expect(container.firstElementChild).toBe(scoreEl);
    expect(scoreEl.nextElementSibling).toBe(title);
    expect(status.querySelector('.xy-tp-score')).toBeNull();

    expect(ctx.fetchCount).toBeGreaterThanOrEqual(1);
  });

  it('加载态：文案 + 骨架占位（固定最小高度，无布局跳变）', async () => {
    const dom = createPageDom();
    let releaseFirst: ((v: { json(): Promise<unknown> }) => void) | null = null;
    const mockFetch: MockFetch = () =>
      new Promise<{ json(): Promise<unknown> }>((resolve) => {
        releaseFirst = resolve;
      });
    loadApp(dom, { fetch: mockFetch, ...fastPoll });

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(30);

    const body = dialogBody(dom);
    const status = body.querySelector('.xy-tp-status') as HTMLElement;

    // 加载态：文案 + 5 个骨架块（固定最小高度，无布局跳变）
    expect(body.querySelector('.xy-tp-summary')).toBeNull(); // 不显示站点/摘要信息
    expect(body.querySelector('.xy-tp-score')).toBeNull(); // 加载中不展示得分
    expect(body.querySelector('.xy-tp-loading-text')!.textContent).toBe('判题中，测试点加载中…');
    expect(status.querySelectorAll('.xy-tp-skeleton').length).toBe(5);
    expect(dom.window.getComputedStyle(status).minHeight).toBe('188px');

    // 加载完成：状态区同一节点（仅更新内部内容 → 高度稳定），骨架替换为色块
    releaseFirst!(jsonResponse(AC()));
    await sleep(60);
    expect(body.querySelector('.xy-tp-status')).toBe(status);
    expect(status.querySelectorAll('.box').length).toBe(10);
    // 加载完成后展示得分
    expect(body.querySelector('.xy-tp-score')!.textContent).toBe('得分：100');
    expect(status.querySelector('.xy-tp-score')).toBeNull();
  });

  it('点击色块展开输出面板，再次点击收起并取消选中', async () => {
    const ctx: Ctx = { fetchCount: 0 };
    const { dom } = setup(AC, ctx);

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);

    const body = dialogBody(dom);
    const boxes = body.querySelectorAll('.box');

    // 输出面板与「编译信息」弹窗共用同款类名
    boxes[0].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(30);
    const out = body.querySelector('.xy-tp-compile-output') as HTMLElement;
    expect(out).toBeTruthy();
    expect(out.style.display).toBe('block');
    expect(out.querySelector('.xy-tp-inject-output-title')!.textContent).toContain('测试点 #1');
    expect(out.querySelector('.xy-tp-inject-pre')!.textContent!.length).toBeGreaterThan(0);
    expect(dom.window.getComputedStyle(out.querySelector('.xy-tp-inject-pre')!).height).toBe('180px');
    expect(boxes[0].classList.contains('xy-tp-selected')).toBe(true);

    // 切换到另一个测试点
    boxes[2].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(20);
    expect(boxes[2].classList.contains('xy-tp-selected')).toBe(true);
    expect(boxes[0].classList.contains('xy-tp-selected')).toBe(false);

    // 再次点击当前测试点 → 收起
    boxes[2].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(20);
    expect(out.style.display).toBe('none');
    expect(boxes[2].classList.contains('xy-tp-selected')).toBe(false);
  });

  it('编译错误（CE）：错误名称在文本框外，详情在固定高度文本框内', async () => {
    const ctx: Ctx = { fetchCount: 0 };
    const { dom } = setup(CE, ctx);

    pagePostMessage(dom, submitMessage(624587, 4823));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);

    const body = dialogBody(dom);
    const view = body.querySelector('.xy-tp-error-view') as HTMLElement;
    const status = body.querySelector('.xy-tp-status') as HTMLElement;
    const nameEl = status.querySelector('.xy-tp-error-name') as HTMLElement;
    const pre = status.querySelector('.xy-tp-inject-pre') as HTMLElement;

    expect(view).toBeTruthy(); // 与我的代码页共用同一错误展示容器
    expect(nameEl).toBeTruthy();
    expect(nameEl.textContent).toContain('编译错误');
    expect(dom.window.getComputedStyle(nameEl).display).toBe('block');
    // 错误名称：粗体黑色（非红色）
    expect(dom.window.getComputedStyle(nameEl).color).toBe('rgb(0, 0, 0)');
    expect(dom.window.getComputedStyle(nameEl).fontWeight).toBe('700');
    expect(pre).toBeTruthy();
    expect(dom.window.getComputedStyle(pre).height).toBe('180px');
    expect(pre.textContent).toContain('undefined reference');
    expect(pre.textContent).not.toContain('编译错误');
    expect(body.querySelector('.el-form')).toBeNull();

    // 得分：CE → score=0，但仍在错误视图之上展示（用户最关心的指标）
    const scoreEl = body.querySelector('.xy-tp-score') as HTMLElement;
    expect(scoreEl).toBeTruthy();
    expect(scoreEl.textContent).toBe('得分：0');
    // 得分摘要位于标题之前，状态区仅包含错误视图
    const container = body.querySelector('.info-container') as HTMLElement;
    const title = container.querySelector('.title') as HTMLElement;
    expect(container.firstElementChild).toBe(scoreEl);
    expect(scoreEl.nextElementSibling).toBe(title);
    expect(status.querySelector('.xy-tp-score')).toBeNull();
    expect(title.nextElementSibling).toBe(status);
  });

  it('失败/超时显示错误与重试按钮；重试成功后正常渲染', async () => {
    const dom = createPageDom();
    let shouldFail = true;
    const ctx = { count: 0 };
    const mockFetch: MockFetch = () => {
      ctx.count++;
      return Promise.resolve(jsonResponse(shouldFail ? { code: 0 } : AC()));
    };
    loadApp(dom, { fetch: mockFetch, pollIntervalMs: 10, pollTimeoutMs: 60 });

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(120);

    const body = dialogBody(dom);
    const status = body.querySelector('.xy-tp-status') as HTMLElement;

    // 超时 → 错误视图 + 重试按钮（无摘要行）
    expect(body.querySelector('.xy-tp-summary')).toBeNull();
    expect(status.querySelector('.xy-tp-error-msg')).toBeTruthy();
    const retry = status.querySelector('.xy-tp-retry-btn') as HTMLElement;
    expect(retry).toBeTruthy();
    expect(retry.textContent).toBe('重试');
    expect(retry.classList.contains('el-button')).toBe(true);

    // mock 切换为成功 → 重试
    shouldFail = false;
    retry.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(80);

    expect(body.querySelector('.xy-tp-summary')).toBeNull();
    expect(body.querySelectorAll('.box').length).toBe(10);
    // 重试成功后展示得分（每次结果更新均重新计算并替换）
    expect(body.querySelector('.xy-tp-score')!.textContent).toBe('得分：100');
    expect(status.querySelector('.xy-tp-score')).toBeNull();
  });

  it('轮询跟随弹窗：关闭即停止请求（不再有后台轮询）', async () => {
    const dom = createPageDom();
    const ctx = { count: 0 };
    const mockFetch: MockFetch = () => {
      ctx.count++;
      return Promise.resolve(jsonResponse({ code: 0 })); // 一直失败
    };
    loadApp(dom, { fetch: mockFetch, pollIntervalMs: 15, pollTimeoutMs: 100000 });

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(60); // 打开期间持续轮询
    const duringOpen = ctx.count;
    expect(duringOpen).toBeGreaterThanOrEqual(2);

    // 关闭弹窗
    const overlay = dom.window.document.querySelector('.el-overlay') as HTMLElement;
    overlay.style.display = 'none';
    await sleep(80);

    const afterClose = ctx.count;
    expect(afterClose).toBe(duringOpen); // 关闭后不再发请求
  });

  it('无缓存：弹窗重开重新注入并重新请求，输出面板默认收起', async () => {
    const ctx: Ctx = { fetchCount: 0 };
    const { dom } = setup(AC, ctx);

    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);

    const body = dialogBody(dom);
    const boxes = body.querySelectorAll('.box');
    boxes[0].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(20);
    expect(
      (body.querySelector('.xy-tp-compile-output') as HTMLElement).style.display
    ).toBe('block');

    // 关闭再打开
    const overlay = dom.window.document.querySelector('.el-overlay') as HTMLElement;
    overlay.style.display = 'none';
    await sleep(50);
    const firstRound = ctx.fetchCount;
    overlay.style.display = 'block';
    await sleep(120);

    // 重新注入：全新节点、输出面板收起、无选中态，并重新发起请求
    const boxes2 = body.querySelectorAll('.box');
    expect(boxes2.length).toBe(10);
    expect(boxes2[0] === boxes[0]).toBe(false); // 全新 DOM
    const out2 = body.querySelector('.xy-tp-compile-output') as HTMLElement;
    expect(out2.style.display).toBe('none');
    expect(body.querySelector('.xy-tp-selected')).toBeNull();
    expect(ctx.fetchCount).toBeGreaterThan(firstRound);
  });

  it('始终只显示最新一次提交：弹窗开着时新提交到达立即切换（旧响应晚到不覆盖）', async () => {
    const dom = createPageDom();
    const acDelayed: MockFetch = () =>
      new Promise((resolve) =>
        setTimeout(() => resolve(jsonResponse(AC())), 150)
      );
    const waDelayed: MockFetch = () =>
      new Promise((resolve) =>
        setTimeout(() => resolve(jsonResponse(WA())), 40)
      );
    const ctx = { ac: 0, wa: 0 };
    const mockFetch: MockFetch = (url) => {
      // 第一次记录（620633）慢速 AC；后续（669554 的轮询）延迟 WA
      if (ctx.ac === 0 && ctx.wa === 0) {
        ctx.ac++;
        return acDelayed(url);
      }
      ctx.wa++;
      return waDelayed(url);
    };
    loadApp(dom, { fetch: mockFetch, ...fastPoll });

    // 弹窗打开 → 轮询记录 A（慢）
    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(30);
    const body = dialogBody(dom);
    expect(body.querySelector('.xy-tp-skeleton')).toBeTruthy();

    // 弹窗开着时新提交 B 到达 → 立即切换为新记录的加载态
    pagePostMessage(dom, submitMessage(669554, 893));
    await sleep(10);
    expect(body.querySelector('.xy-tp-skeleton')).toBeTruthy(); // 重新进入加载态

    // B（WA，11 个测试点，40ms）先完成
    await sleep(80);
    let boxes = body.querySelectorAll('.box');
    expect(boxes.length).toBe(11);
    expect(body.querySelector('.flex-container.gap-2')!.textContent).toContain('WA');
    // WA 场景：score=0 → "得分：0"
     const status = body.querySelector('.xy-tp-status') as HTMLElement;
     expect(body.querySelector('.xy-tp-score')!.textContent).toBe('得分：0');
     expect(status.querySelector('.xy-tp-score')).toBeNull();

    // A 的响应 150ms 后晚到 → 不得覆盖新面板（代际取消）
    await sleep(150);
    boxes = body.querySelectorAll('.box');
    expect(boxes.length).toBe(11);
    expect(body.querySelector('.flex-container.gap-2')!.textContent).toContain('WA');
    // 旧响应晚到不得重写得分子（仍然是 WA 的 0）
     expect(body.querySelector('.xy-tp-score')!.textContent).toBe('得分：0');
     expect(status.querySelector('.xy-tp-score')).toBeNull();
  });

  it('多次提交（弹窗间隔性关闭）：每次显示最新提交的测试点', async () => {
    const dom = createPageDom();
    const mockFetch: MockFetch = (url) => {
      const json = url.indexOf('id=669554') !== -1 ? WA() : AC();
      return Promise.resolve(jsonResponse(json));
    };
    loadApp(dom, { fetch: mockFetch, ...fastPoll });

    // 第一次提交（AC，10 个测试点）
    pagePostMessage(dom, submitMessage(620633, 4118));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(120);
    const body = dialogBody(dom);
    expect(body.querySelectorAll('.box').length).toBe(10);

    // 关闭弹窗，第二次提交（WA，11 个测试点）
    const overlay = dom.window.document.querySelector('.el-overlay') as HTMLElement;
    overlay.style.display = 'none';
    await sleep(50);
    pagePostMessage(dom, submitMessage(669554, 893));
    overlay.style.display = 'block';
    await sleep(120);

    const boxes2 = body.querySelectorAll('.box');
    expect(boxes2.length).toBe(11);
    expect(body.querySelector('.flex-container.gap-2')!.textContent).toContain('WA');
  });

  it('未捕获提交时不干预弹窗（保留站点原内容）', async () => {
    const dom = createPageDom();
    const ctx = { count: 0 };
    const mockFetch: MockFetch = () => {
      ctx.count++;
      return Promise.resolve(jsonResponse(AC()));
    };
    loadApp(dom, { fetch: mockFetch, ...fastPoll });

    makeDialog(dom, '判题结果', '<form class="el-form"><span>答案正确</span></form>');
    await sleep(80);

    const body = dialogBody(dom);
    expect(body.querySelector('.el-form')).toBeTruthy(); // 站点内容原样保留
    expect(body.querySelector('.xy-tp-summary')).toBeNull();
    expect(ctx.count).toBe(0); // 未发起请求
  });

  it('无测试点数据时提示空状态', async () => {
    const empty = { code: 1, data: { result: { id: 1, question_id: 2, status: 0, score: 100, result: '答案正确【AC】', other_json: { data: [] } } } };
    const dom = createPageDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse(empty)), ...fastPoll });

    pagePostMessage(dom, submitMessage(1, 2));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(120);

    const body = dialogBody(dom);
    expect(body.querySelector('.xy-tp-empty')!.textContent).toBe('该记录无测试点数据。');
    // 即使无测试点也展示得分
    const scoreEl = body.querySelector('.xy-tp-score') as HTMLElement;
    expect(scoreEl).toBeTruthy();
    expect(scoreEl.textContent).toBe('得分：100');
  });

  it('fallback 总分：compileInfo 缺 score/other_json.total 时，使用 resultMessage 注入的 total 兜底', async () => {
    // compileInfo 响应：缺 score、缺 other_json.total（无法直接拿到得分）
    const noScore = {
      code: 1,
      data: {
        result: {
          id: 555,
          question_id: 4118,
          status: -1,
          result: '答案错误【WA】',
        },
      },
    };
    const dom = createPageDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse(noScore)), ...fastPoll });

    // 提交 → 站点轮询接口（xy-test-points:result）注入 total "60.00"
    pagePostMessage(dom, submitMessage(555, 4118));
    pagePostMessage(dom, resultMessage(555, { code: 1, data: { total: '60.00' } }));

    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);

    const body = dialogBody(dom);
    // 兜底得分：resultInfo.result.total = "60.00" → 60
    const scoreEls = body.querySelectorAll('.xy-tp-score');
    expect(scoreEls.length).toBe(1); // 始终只一个得分摘要
    expect(scoreEls[0].textContent).toBe('得分：60');
  });

  it('旧 record 的 resultInfo 不被用作新弹窗 fallback 得分（recordId 归属校验）', async () => {
    // compileInfo 响应：缺 score、缺 other_json.total
    const noScore = {
      code: 1,
      data: {
        result: {
          id: 555,
          question_id: 4118,
          status: -1,
          result: '答案错误【WA】',
        },
      },
    };
    const dom = createPageDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse(noScore)), ...fastPoll });

    // record A（id=555）：resultInfo.total = "60.00" → 弹窗 A 显示"得分：60"
    pagePostMessage(dom, submitMessage(555, 4118));
    pagePostMessage(dom, resultMessage(555, { code: 1, data: { total: '60.00' } }));
    makeDialog(dom, '判题结果', '<form class="el-form"></form>');
    await sleep(150);
    const body = dialogBody(dom);
    expect(body.querySelector('.xy-tp-score')!.textContent).toBe('得分：60');

    // 关闭弹窗 A
    const overlay = dom.window.document.querySelector('.el-overlay') as HTMLElement;
    overlay.style.display = 'none';
    await sleep(50);

    // 切换到 record B（id=999）：submit 会清空 resultInfo，再注入旧 A 的 resultInfo 模拟"晚到的旧消息"
    pagePostMessage(dom, submitMessage(999, 4118));
    pagePostMessage(dom, resultMessage(555, { code: 1, data: { total: '60.00' } }));

    // 打开 B 的判题弹窗
    overlay.style.display = 'block';
    await sleep(150);

    // 归属校验：A 的 resultInfo 不能作为 B 的得分兜底 → 编译结果缺 score/total，fallback 拒绝 → 无得分
    expect(body.querySelector('.xy-tp-score')).toBeNull();
  });
});
