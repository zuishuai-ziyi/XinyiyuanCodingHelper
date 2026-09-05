# 开发文档

面向 `https://base.028xuexi.com` 的 Chrome MV3 扩展「新易元代码助手」的完整开发参考。
本文档服务于新接入的开发者与维护者，覆盖架构、代码结构、数据流、构建、测试、发布与站点依赖。

## 1. 项目概览

| 项 | 值 |
| --- | --- |
| 名称 | 新易元代码助手（`xyy-plugin`） |
| 版本 | 2.1.0 |
| 类型 | Chrome Manifest V3 扩展 |
| 目标站点 | `https://base.028xuexi.com/*` |
| 运行环境 | Node.js 20+ / Chrome 111+ |
| 语言 / 工具链 | TypeScript 5 + Vite 6 + Vitest 3（jsdom）+ 零第三方运行时依赖 |

### 功能清单

1. **测试点输出查看（做题页）**：提交后直接自绘「判题结果」弹窗，展示各测试点色块，点击查看该点输出；同时在面板顶部展示本次提交的得分摘要（AC=100、WA=0、CE=0；得分来源详见 §4.5）；隐藏站点原结果/耗时/内存信息（`src/content/features/result-dialog.ts`）。
2. **提交后直接显示测试点信息**：判题完成后立即展示，无需手动打开弹窗，轮询跟随弹窗生命周期。
3. **免积分下载测试点**：提交一份「回显输入」的代码，判题完成后把各测试点输出打包为 ZIP 下载，不受得分/积分限制（`src/content/features/export-inputs.ts`）。
4. **编译信息弹窗增强（我的代码页）**：让站点已有的测试点色块可点击查看输出，并整理「测试数据下载」区块（`src/content/features/compile-dialog.ts`）。
5. **AC「恭喜」**：延迟到测试点加载完成后弹出（`src/content/features/congratulation.ts`）。

## 2. 架构与双世界模型

站点的接口、Element Plus 弹窗结构以及 Vue 应用实例都运行在页面的主世界（MAIN world），
而 content script 默认运行在隔离世界（ISOLATED world），互相无法访问。因此扩展拆成两个 world：

```
MAIN world（页面本身 + page-hook.js）
  ├─ 覆盖站点自身的 window.fetch / XMLHttpRequest（网络钩子）
  ├─ 通过 window.postMessage 把关注接口的响应转发给隔离世界
  └─ 提供 ElMessageBox 确认桥（内容脚本读不到 Vue 实例）
        │  window.postMessage（协议见 src/domain/messages.ts）
        ▼
ISOLATED world（content.js，页面应用）
  ├─ 接收消息更新状态
  ├─ MutationObserver + 定时兜底扫描站点弹窗
  └─ 自绘 / 增强弹窗 UI
```

核心数据流：

```
页面 fetch/XHR → hook(MAIN) → postMessage → state(ISOLATED)
    → scanner 扫描弹窗 → feature 轮询 API → 自绘面板
```

### 2.1 为什么要 MAIN world

- content script 无法覆盖页面自身的 `window.fetch` / `XMLHttpRequest`（站点自己发起判题请求）。
- content script 无法访问 Vue 应用实例，因此调用真正的 `ElMessageBox.confirm`（带动画/图标）必须由主世界钩子完成。

`public/manifest.json:12` 通过两个 content_scripts 条目分别注入两个世界。

## 3. 目录结构与职责

```
src/
  main/            MAIN world：网络钩子 + 确认桥
    index.ts       入口（装配 installNetworkHook + installConfirmBridge）
    hook.ts        网络拦截（fetch/XHR）+ ElMessageBox 确认桥
  content/         ISOLATED world：页面应用
    index.ts       入口（依赖注入真实环境并 start）
    app.ts         应用装配器（createContentApp，依赖注入工厂）
    state.ts       全局状态与页面消息处理（handlePageMessage）
    scanner.ts     弹窗扫描器（MutationObserver + 定时兜底）
    features/
      result-dialog.ts     做题页「判题结果」弹窗（自绘面板）
      compile-dialog.ts    我的代码页「编译信息」弹窗增强
      export-inputs.ts     测试数据下载（回显代码 + ZIP）
      congratulation.ts    AC「恭喜」延迟弹窗
    ui/
      dom.ts       站点 Element Plus 弹窗定位、格式化、DOM 工具
      test-points.ts  测试点色块/输出面板/错误视图渲染（两页面共用）
  domain/          纯逻辑，无环境依赖
    messages.ts    页面消息协议（postMessage 数据格式 + 构建/校验函数）
    models.ts      站点响应模型与解析（compileInfo/getResultAsync/myCode）
    endpoints.ts   站点接口 URL 匹配规则
    result-codes.ts 测试点结果码 → 文案/颜色
  services/        同源 API 与工具
    api.ts         站点同源 API（fetchCompileInfoJson / submitEchoCode）
    poller.ts      可取消轮询
    token.ts       登录 token 读取（cookie / localStorage）
    confirm.ts     确认框（优先真实 ElMessageBox，兜底复刻）
    zip.ts         零依赖 ZIP 生成（CRC32 + deflate-raw）
public/
  manifest.json    MV3 清单（双 world 注入）
  content.css      ISOLATED world 注入的样式
  icon.png         扩展图标
tests/             Vitest + jsdom 测试
dist/              构建产物（不入库）
```

## 4. 关键模块详解

### 4.1 消息协议（`src/domain/messages.ts`）

两个 world 通过 `window.postMessage` 通信，所有消息带统一 `source: '__XY_TESTPOINTS__'` 标记
（`isPageMessage` 用于校验）。消息类型：

| type | 方向 | 载荷 |
| --- | --- | --- |
| `xy-test-points:submit` | hook → content | `recordId`, `questionId`, `url` |
| `xy-test-points:compile` | hook → content | `recordId`, `data`(完整 compileInfo 响应), `url` |
| `xy-test-points:result` | hook → content | `recordId`(submit_id), `data`(getResultAsync 响应), `url` |
| `xy-test-points:mycode` | hook → content | `data`(myCode 响应), `url` |
| `xy-test-points:confirm-request` | content → hook | `id`, `message` |
| `xy-test-points:confirm-result` | hook → content | `id`, `ok`(boolean \| null) |

确认桥的 `ok === null` 表示钩子无法调用真实 ElMessageBox，内容脚本需走兜底（`confirm.ts`）。

### 4.2 网络钩子（`src/main/hook.ts`）

- 同时挂钩 `window.fetch` 与 `XMLHttpRequest.prototype`。
- 按 `domain/endpoints.ts` 的 URL 片段匹配关注接口：提交 / compileInfo / getResultAsync / myCode。
- 从响应提取判题记录 ID（`extractRecordId`，兼容 id/submit_id/record_id/judge_id）。
- 用 `__XY_TESTPOINTS_HOOK__` 标记防止重复安装。

### 4.3 状态机（`src/content/state.ts`）

`handlePageMessage` 把页面消息写入 `ContentState` 并返回消息种类。关键字段：
`latestSubmit`、`compileInfo`、`currentRecordId`、`resultInfo`（评分轮询含 total）、
`congratulationImg`（缓存图片地址）、`myCodeRecords`（recordId → question/source id）。

### 4.4 弹窗扫描器（`src/content/scanner.ts`）

`MutationObserver` 监听 `documentElement` 的 childList / attributes(style/class) + 1500ms 定时兜底，
调用 `onScan`。应用装配器（`app.ts:94`）把 `onScan` 编排为固定顺序：
`congratulation.preScan → resultDialog.onScan → compileDialog.onScan`。

### 4.5 做题页判题结果弹窗（`result-dialog.ts`）

- 弹窗打开即重新注入并重新拉取，始终只展示**最新一次提交**；新提交到达立即切换。
- 轮询跟随生命周期：关闭即停；**代际号 `generation`** 作废旧轮询，旧响应不会写回 DOM。
- 三态渲染：加载中（骨架屏）→ 成功（得分摘要 + 色块网格 + 输出面板）/ 失败（错误 + 重试）。
- 得分摘要（`.xy-tp-score`）始终渲染在「测试点信息」标题之前、`.info-container` 的第一个子节点，CE/无测试点场景同样展示；`.xy-tp-status` 内不包含得分节点。来源优先级见 `extractScore`（`src/domain/models.ts`）：① `result.score` → ② `result.other_json.total` → ③ `state.resultInfo.result.total`（站点轮询 getResultAsync 兜底）。
- AC 判定综合 `compileInfo` 结果与 `getResultAsync` 的 total 总分。

### 4.6 编译信息弹窗增强（`compile-dialog.ts`）

- 委托事件只绑定一次（`__xyTPBound`），站点重渲染色块后仍有效。
- 用 `__xyTPVisible` 跟踪可见性，关→开时重置输出面板与选中态。
- 输出面板去重（`__xyActiveIndex` 记录当前选中）。

### 4.7 测试数据下载（`export-inputs.ts`）

`OUTPUT_CPP` 是回显输入的 C++ 程序，每个测试点的程序输出 == 该测试点的输入数据。
流程：确认 → 提交回显代码 → 轮询 compileInfo 至判题完成 → 校验题目 ID 匹配 →
取各点输出打包 ZIP 下载。任何记录（含 <50 分、CE）都提供插件下载。

### 4.8 确认框（`confirm.ts`）

优先请求主世界钩子调用站点真实 `ElMessageBox.confirm`；400ms 无响应或钩子返回 `null` 时，
兜底为复刻的 ElMessageBox 结构（含动画与警告图标）。

### 4.9 ZIP 生成（`zip.ts`）

零依赖：自实现 CRC32 查表法 + 浏览器 `CompressionStream('deflate-raw')` 压缩，失败回退 store。

## 5. 构建与运行

要求 Node.js 20+、Chrome 111+：

```bash
npm ci             # 安装依赖
npm run check      # tsc --noEmit 类型检查
npm test           # vitest run 单测
npm run build      # 两趟 Vite 构建 → dist/
```

- **check**：`tsc --noEmit`，全项目类型检查，无生成物。
- **test**：Vitest + jsdom，测试文件匹配 `tests/**/*.test.ts`。
- **build**：`vite build --mode content`（→ `content.js`，ISOLATED world）+ `vite build --mode hook`
  （→ `page-hook.js`，MAIN world）。与 `vite.config.ts` 对应；`public/`（manifest/css/icon）随构建复制到 `dist/`。

### 手动加载

1. 打开 `chrome://extensions/`，启用「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择 `dist/` 目录。
3. 访问 `https://base.028xuexi.com` 验证功能。

## 6. 测试策略

测试位于 `tests/`，按被测模块分层：

```
tests/
  main/     网络钩子（hook）集成测试
  content/  result-dialog / compile-dialog / export / congratulation / token
  domain/   endpoints / models / result-codes
  services/ poller / zip
  fixtures/ 站点响应 JSON（compile_ac/ce/download/mismatch/pending/wa 等）
  helpers/  setup.ts、env.ts、zip-check.ts
```

- fixtures 直接来源于站点真实响应，站点接口改版后需同步更新（见 §8）。
- `vitest.config.ts` 使用 `jsdom` 环境与 `tests/helpers/setup.ts`。
- 断言行为而非实现细节；通过依赖注入控制 fetch / 计时 / DOM。

## 7. 发布与密钥处理

- 构建产物在 `dist/`，**不入库**（见 `.gitignore`）。
- `dist.crx` 与 `dist.pem` 已被 `.gitignore` 忽略：
  - **`dist.pem` 是扩展签名私钥**，泄露可致他人冒充更新。只在本地/个人加密存储中保管，绝不提交、绝不外传；丢失无法找回。
  - `dist.crx` 是签名后的安装包，作为构建产物不入库。
- 发布到 Chrome Web Store 时通过开发者后台打包并上传 `dist/`。

### 7.1 持续集成与 Release（GitHub Actions）

工作流 `.github/workflows/ci.yml`：

- **触发**：push 到 `main` 分支、推送 `v*` 标签、手动 `workflow_dispatch`。
- **build 任务**（ubuntu-latest + Node 20）：`npm ci` → `npm run check` → `npm test` → `npm run build`，
  然后把 `dist/` 打包为 `Xinyiyuan-Coding-Helper.zip`，上传为名为 `xyy-plugin-dist` 的 artifact。
- **release 任务**：仅当触发来自 `v*` 标签时运行（依赖 build 成功），用 `softprops/action-gh-release`
  创建 GitHub Release 并附加 `Xinyiyuan-Coding-Helper.zip`（zip 内含 `dist/` 全部构建产物：manifest、content.js、page-hook.js、content.css、icon.png）。

**发布用法**：推一个形如 `v2.0.0` 的标签即触发自动构建并生成 Release；`main` 分支的普通 push 只跑
构建（check + test + build）不生成 Release。

## 8. 站点依赖与风险

扩展强依赖站点的**接口契约、Element Plus 弹窗结构、若干全局 CSS 类**（`.box`、
`.info-container`、`.el-dialog` 等）。站点任何改版都可能导致：

- 接口 URL / 响应结构变化 → `domain/endpoints.ts`、`domain/models.ts`、fixtures 需同步。
- DOM / 弹窗结构变化 → `content/ui/dom.ts`、样式兜底需同步。

数据与隐私：扩展只在目标站点运行、只向目标站点同源 API 请求，无第三方服务器；
登录 token 仅用于站点 API 请求头，不经过页面消息协议传输。
