import { defineConfig } from 'vite';

/**
 * 两趟构建（无第三方插件）：
 *   vite build --mode content → dist/content.js（ISOLATED world，IIFE）
 *   vite build --mode hook    → dist/page-hook.js（MAIN world，IIFE）
 * public/（manifest、content.css、icon.png）随构建复制到 dist/。
 */
export default defineConfig(({ mode }) => {
  const isContent = mode === 'content';
  return {
    build: {
      outDir: 'dist',
      target: 'chrome111',
      emptyOutDir: isContent,
      lib: isContent
        ? {
            entry: 'src/content/index.ts',
            formats: ['iife'],
            name: 'XyyContent',
            fileName: () => 'content.js',
          }
        : {
            entry: 'src/main/index.ts',
            formats: ['iife'],
            name: 'XyyHook',
            fileName: () => 'page-hook.js',
          },
    },
  };
});
