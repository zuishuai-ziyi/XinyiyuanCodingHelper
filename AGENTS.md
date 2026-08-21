# Agent 规范（AGENTS.md）

本文件为在本仓库中工作的 AI 编码代理（如 opencode）提供**行为约定**。
开发背景请在 `DEVELOPMENT.md` 中查阅；本节只讲「怎么写、怎么改、怎么验」。

## 1. 项目红线

- 这是 Chrome MV3 扩展，目标站点 `https://base.028xuexi.com/*`，TypeScript + Vite + Vitest。
- **`dist/`、`dist.crx`、`dist.pem` 均不得提交**（见 `.gitignore`）。`dist.pem` 是签名私钥，绝不写入或外传。
- 不引入第三方运行时依赖；保持零依赖（zip、hook、dom 均为手写实现）。正常情况不要往 `package.json` 的 `dependencies` 加东西。
- 只向目标站点同源 API 发请求，不引入第三方服务器。
- 不修改 `dist/` 产物（构建生成），只改 `src/` 与 `public/`。

## 2. 每条命令必做

在完成任何修改后，按顺序运行，全部通过才算完成：

```bash
npm run check     # 类型检查，必须 0 错误
npm test          # 单测必须全绿
npm run build     # 必须成功生成 dist/
```

## 3. 分层纪律（最重要）

代码按依赖方向严格分层，改动必须落在正确的一层，且不越界：

- **`src/domain/`**：纯逻辑，禁止引用任何 DOM / window / fetch / 浏览器全局。响应解析、端点匹配、结果码都在这里。
- **`src/services/`**：可接受 `fetchLike` 等**注入**的环境依赖，禁止直接使用全局 `fetch` / `document`（除 zip 的浏览器 API 兜底）。
- **`src/main/`**：MAIN world。只能挂钩页面自身的 `window.fetch`/XHR 与 ElMessageBox，通过 `postMessage` 与隔离世界通信，禁止直接改 DOM 渲染面板。
- **`src/content/`**：ISOLATED world。负责状态、扫描、渲染 UI。通过依赖注入拿到环境，不直接隐式引用真实环境。

**任何新功能**都应遵循「纯逻辑放 domain / 资源访问走 services + 依赖注入 / UI 与状态放 content」的排布。
新文件照抄同层现有文件的依赖注入与测试风格。

## 4. 双世界通信规范

- 两个 world 唯一的通信渠道是 `window.postMessage`，协议定义在 `src/domain/messages.ts`。
- **新增消息类型必须**：在 `messages.ts` 加类型（type 联合 + 接口）、加构建函数、在 `isPageMessage`/`handlePageMessage` 中处理。
- 消息带统一 `source` 标记；消费方一律用 `isPageMessage` 校验后再处理。
- 内容脚本需调用站点的 Vue/ElMessageBox 时，必须经主世界确认桥，不得尝试直接读 Vue 实例。

## 5. 常见陷阱（务必规避）

- **扫描死循环**：`MutationObserver` 观察 DOM。功能代码向 DOM 写 `class`/`style` 前，先检查是否已加（用 `contains` 守卫或 `__xy` 内部标记），避免每次扫描都写导致无限触发。参见 `compile-dialog.ts`、`export-inputs.ts` 的守卫写法。
- **异步竞态**：轮询/响应回写前必须校验代际号（`generation`）与弹窗仍可见，旧响应不得写回。参见 `result-dialog.ts`。
- **事件绑定**：站点重渲染会重建 DOM，可点击增强应使用**委托绑定**且只绑一次（`__xyTPBound` 标记），不要在每次扫描时重复 addEventListener。
- **原因不明的改动**：站点类、接口片段、fixtures 相互耦合。改动 `domain/endpoints.ts` 或响应解析时，同步考虑 fixtures 与既有测试是否需要更新，别只改一处。
- **不要在测试里用真实 fetch / 计时**：用依赖注入传入 fake `fetchLike`、`sleep` 与时间，保证测试确定、可复现。

## 6. 文档同步（必须）

- **修改任何其他文件（`src/`、`public/`、`package.json`、`vite.config.ts`、`manifest.json`、测试等）时，必须同步更新文档，保证 `DEVELOPMENT.md` 与 `AGENTS.md` 实时、正确。**
- 涉及「做什么、架构、数据流、目录结构、构建命令、消息协议、端点匹配、分层规则」等内容的改动，都要在 `DEVELOPMENT.md`（背景/架构）与 `AGENTS.md`（行为约定）中找到对应段落并跟进修改。
- 改动前先阅读文档，判断影响面；改动后在本次工作清单中显式完成文档更新，并作为「完成」的验收标准之一。
- 新增/改名的源代码文件、接口、消息类型、脚本命令，必须在保守文档中登记；文档与代码不一致视为未完成。

## 7. 测试要求

- 新增/修改逻辑必须配套测试，位置与 `src/` 对应镜像到 `tests/`。
- fixtures 放 `tests/fixtures/`，来自站点真实响应，供多处复用。
- 沿用现有断言风格（行为而非实现细节）。新增文件可参考同层最相近的测试。

## 8. 提交约定

- 只有在用户明确要求时才 `git add` / `commit` / `push`。
- 提交前用 `git status` / `git diff` 核对，只暂存预期文件。
- **永不暂存或提交 `dist/`、`dist.crx`、`dist.pem` 或任何密钥/凭据。**
- 提交信息简洁，匹配仓库现有风格（中文、说明改动内容）。
