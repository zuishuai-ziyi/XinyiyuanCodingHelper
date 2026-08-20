/**
 * 内容脚本入口（ISOLATED world）：装配真实环境依赖并启动。
 */
import { createContentApp } from './app';

const app = createContentApp({
  window,
  document,
  fetchLike: (url, init) => fetch(url, init),
});

app.start();
