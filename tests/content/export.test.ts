import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  compileMessage,
  createMyCodeDom,
  dialogBody,
  jsonResponse,
  loadApp,
  makeDialog,
  myCodeMessage,
  pagePostMessage,
  readFixtureJson,
  sleep,
} from '../helpers/env';
import { parseZip } from '../helpers/zip-check';

const AC = () => readFixtureJson('compile_ac.json');
const MYCODE = () => readFixtureJson('mycode_list.json');
const DOWNLOAD = () => readFixtureJson('compile_download.json');
const MISMATCH = () => readFixtureJson('compile_mismatch.json');

/** 标准下载环境：mock fetch + 记录下载 blob + mock URL/alert */
function setupDownloadEnv(dom: ReturnType<typeof createMyCodeDom>, compileJson: () => unknown) {
  const downloaded: Blob[] = [];
  const posted: Array<Record<string, unknown>> = [];
  dom.window.alert = () => {};
  const w = dom.window as unknown as {
    URL: { createObjectURL: (b: Blob) => string; revokeObjectURL: (u: string) => void };
    postMessage: (m: unknown, o: string) => void;
  };
  // jsdom 未实现 URL.createObjectURL，注入 mock（app 装配引用 window.URL 属性，运行时生效）
  w.URL.createObjectURL = (b: Blob) => {
    downloaded.push(b);
    return 'blob:mock';
  };
  w.URL.revokeObjectURL = () => {};
  const origPost = dom.window.postMessage.bind(dom.window);
  dom.window.postMessage = ((msg: unknown, origin: string) => {
    if (msg && typeof msg === 'object') posted.push(msg as Record<string, unknown>);
    return origPost(msg, origin);
  }) as typeof dom.window.postMessage;

  const submissions: Array<{ url: string; body: unknown }> = [];
  const mockFetch = (url: string, init?: { method?: string; body?: string }) => {
    if (url.indexOf('judgmentQuestionAsync') !== -1) {
      submissions.push({ url, body: init?.body });
      return Promise.resolve(jsonResponse({ code: 1, data: { id: 999 } }));
    }
    if (url.indexOf('/user/compileInfo') !== -1) {
      return Promise.resolve(jsonResponse(compileJson()));
    }
    return Promise.resolve(jsonResponse({}));
  };

  loadApp(dom, { fetch: mockFetch, exportIntervalMs: 10, exportTimeoutMs: 2000 });
  return { downloaded, posted, submissions };
}

/** 打开编译信息弹窗并触发插件编译数据拦截 */
async function openCompileDialog(
  dom: ReturnType<typeof createMyCodeDom>,
  opts: { withMyCode?: boolean; recordId?: number } = {}
) {
  if (opts.withMyCode !== false) {
    pagePostMessage(dom, myCodeMessage(MYCODE()));
  }
  makeDialog(
    dom,
    '编译信息',
    `<div class="info-container"><p class="title">测试点信息</p><div class="flex-container gap-2"><div class="box" style="background:#67C23A">1</div></div></div>
     <div class="info-container"><p class="title">测试数据下载</p></div>`
  );
  pagePostMessage(dom, compileMessage(opts.recordId ?? 669672, AC()));
  await sleep(250);
}

/** 点击下载按钮并确认（无主世界钩子 → 400ms 超时后出现兜底确认框） */
async function clickDownloadAndConfirm(dom: ReturnType<typeof createMyCodeDom>) {
  const btn = dom.window.document.querySelector('.xy-tp-dl-btn') as HTMLElement;
  btn.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
  await sleep(600);
  const msgBox = dom.window.document.querySelector('.el-message-box') as HTMLElement | null;
  if (msgBox) {
    (msgBox.querySelector('.el-button--primary') as HTMLElement).dispatchEvent(
      new dom.window.Event('click', { bubbles: true })
    );
  }
  return msgBox;
}

describe('测试数据下载区块整理（旧 T10 行为）', () => {
  it('去重站点区块 + 插件下载按钮与标签', async () => {
    const dom = createMyCodeDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse({})) });

    // 站点原版下载区块（含 flex-container）+ 一个多余重复区块
    makeDialog(
      dom,
      '编译信息',
      `<div class="info-container"><p class="title">测试点信息</p><div class="flex-container gap-2"><div class="box" style="background:#67C23A">1</div></div></div>
       <div class="info-container"><p class="title">测试数据下载</p><div class="flex-container"><p>测试点#3</p><button>保存输入</button><button>保存输出</button></div></div>
       <div class="info-container"><p class="title">测试数据下载</p><div class="flex-container"><p>测试点#3</p></div></div>`
    );
    pagePostMessage(dom, compileMessage(669672, AC()));
    await sleep(250);

    const body = dialogBody(dom);

    // 去重：只有 1 个"测试数据下载"标题
    let dlTitles = 0;
    body.querySelectorAll('.title').forEach((t) => {
      if (t.textContent!.trim() === '测试数据下载') dlTitles++;
    });
    expect(dlTitles).toBe(1);

    const btn = body.querySelector('.xy-tp-dl-btn') as HTMLElement;
    expect(btn).toBeTruthy();
    expect(btn.textContent).toBe('下载输入数据');
    expect(
      btn.classList.contains('el-button') &&
        btn.classList.contains('el-button--primary') &&
        btn.classList.contains('el-button--small')
    ).toBe(true);
    expect(body.querySelector('.xy-tp-dl-original')).toBeTruthy();
    expect(
      btn.closest('.xy-tp-dl-row')!.querySelector('.xy-tp-dl-label')!.textContent
    ).toContain('插件下载');
    expect(body.querySelector('.xy-tp-dl-note')).toBeTruthy();

    const dlSection = btn.closest('.info-container') as HTMLElement;
    expect(dlSection.classList.contains('xy-tp-dl-section')).toBe(true);
    const dlFlex = dlSection.querySelector('.flex-container') as HTMLElement;
    expect(dom.window.getComputedStyle(dlFlex).display).toBe('inline-flex');
  });

  it('低于 50 分（无站点下载区块）也提供下载并自动新建区块（旧 T13 行为）', async () => {
    const dom = createMyCodeDom();
    loadApp(dom, { fetch: () => Promise.resolve(jsonResponse({})) });

    // WA 记录：弹窗没有"测试数据下载"区块（站点仅在 status 8 且 ≥50% 时显示）
    makeDialog(
      dom,
      '编译信息',
      `<div class="info-container"><p class="title">测试点信息</p><div class="flex-container gap-2"><div class="box" style="background:#F56C6C">1</div></div></div>`
    );
    pagePostMessage(dom, compileMessage(669677, readFixtureJson('compile_wa.json')));
    await sleep(250);

    const body = dialogBody(dom);
    const btn = body.querySelector('.xy-tp-dl-btn') as HTMLElement;
    expect(btn).toBeTruthy();
    expect(btn.textContent).toBe('下载输入数据');
    const section = btn.closest('.info-container') as HTMLElement;
    expect(section.querySelector('.title')!.textContent!.trim()).toBe('测试数据下载');
  });
});

describe('下载流程（旧 T11/T12/T14 行为）', () => {
  it('完整流程生成正确的 ZIP（提交 question_id → 校验 → 打包）', async () => {
    const dom = createMyCodeDom();
    const { downloaded, submissions } = setupDownloadEnv(dom, DOWNLOAD);

    await openCompileDialog(dom, { withMyCode: true, recordId: 669672 });
    const msgBox = await clickDownloadAndConfirm(dom);
    expect(msgBox).toBeTruthy(); // 兜底确认框出现
    expect(msgBox!.querySelector('.el-message-box__title')!.textContent!.trim()).toBe('提示');
    expect(msgBox!.querySelector('.el-message-box__status.el-message-box-icon--warning')).toBeTruthy();
    expect(msgBox!.querySelector('.el-message-box__btns .el-button--primary')).toBeTruthy();

    // 等待下载完成
    const deadline = Date.now() + 3000;
    while (downloaded.length === 0 && Date.now() < deadline) await sleep(50);

    expect(downloaded.length).toBe(1);
    expect(downloaded[0].type).toBe('application/zip');
    expect(submissions.length).toBe(1);
    expect(submissions[0].url).toContain('/api/question/judgmentQuestionAsync');
    expect(JSON.parse(submissions[0].body as string).id).toBe(4325);

    const files = await parseZip(downloaded[0]);
    expect(files.length).toBe(2);
    const names = files.map((f) => f.name);
    expect(names).toContain('01.in');
    expect(names).toContain('02.in');
    for (const f of files) {
      const content =
        f.method === 8
          ? zlib.inflateRawSync(Buffer.from(f.data)).toString()
          : new TextDecoder().decode(f.data);
      const expectContent = f.name === '01.in' ? '513 2\n' : '3 6\n';
      expect(content).toBe(expectContent);
    }
  });

  it('题目不匹配时中止下载（不生成文件）', async () => {
    const dom = createMyCodeDom();
    const { downloaded } = setupDownloadEnv(dom, MISMATCH);

    await openCompileDialog(dom, { withMyCode: true, recordId: 669672 });
    await clickDownloadAndConfirm(dom);
    await sleep(500);

    expect(downloaded.length).toBe(0);
  });

  it('优先请求主世界钩子调用真正的 ElMessageBox；无响应时兜底框含图标与动画', async () => {
    const dom = createMyCodeDom();
    const { posted } = setupDownloadEnv(dom, DOWNLOAD);

    await openCompileDialog(dom, { withMyCode: true, recordId: 669672 });
    dom.window.document
      .querySelector('.xy-tp-dl-btn')!
      .dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(600); // 主世界钩子未响应 → 400ms 后走兜底框

    // 1) 内容脚本确实请求了主世界钩子调用真正的 ElMessageBox
    const req = posted.find((m) => m.type === 'xy-test-points:confirm-request');
    expect(req).toBeTruthy();
    expect(req!.message).toContain('是否继续');

    // 2) 兜底确认框出现，含警告图标与显示动画
    const msgBox = dom.window.document.querySelector('.el-message-box') as HTMLElement;
    expect(msgBox).toBeTruthy();
    expect(
      msgBox.querySelector('.el-message-box__status.el-message-box-icon--warning')
    ).toBeTruthy();
    const iconSvg = msgBox.querySelector('.el-message-box__status svg path') as SVGPathElement;
    expect(iconSvg.getAttribute('d')!.indexOf('M512 64a448 448')).toBe(0);
    const overlayDialog = msgBox.closest('.el-overlay-dialog') as HTMLElement;
    expect(overlayDialog.style.animation).toContain('dialog-fade-in');
    const overlayEl = msgBox.closest('.el-overlay') as HTMLElement;
    expect(overlayEl.style.animation).toContain('modal-fade-in');
  });

  it('取消确认时不发起提交', async () => {
    const dom = createMyCodeDom();
    const { downloaded, submissions } = setupDownloadEnv(dom, DOWNLOAD);

    await openCompileDialog(dom, { withMyCode: true, recordId: 669672 });

    const btn = dom.window.document.querySelector('.xy-tp-dl-btn') as HTMLElement;
    btn.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await sleep(600);
    const msgBox = dom.window.document.querySelector('.el-message-box') as HTMLElement;
    (msgBox.querySelector('.el-button--default') as HTMLElement).dispatchEvent(
      new dom.window.Event('click', { bubbles: true })
    );
    await sleep(300);

    expect(downloaded.length).toBe(0);
    expect(submissions.length).toBe(0);
  });
});
