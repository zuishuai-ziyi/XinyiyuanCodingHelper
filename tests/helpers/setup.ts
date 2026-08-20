/**
 * 测试环境补充：jsdom 环境缺少的 Web API 从 Node 补齐。
 */
import { Blob as NodeBlob } from 'node:buffer';
import { CompressionStream } from 'node:stream/web';
import { TextDecoder, TextEncoder } from 'node:util';

const g = globalThis as unknown as Record<string, unknown>;

if (!g.TextEncoder) g.TextEncoder = TextEncoder;
if (!g.TextDecoder) g.TextDecoder = TextDecoder;
if (!g.CompressionStream) g.CompressionStream = CompressionStream;
// jsdom 的 Blob 缺少 arrayBuffer 等方法（ZIP 解析需要）
if (!g.Blob || typeof (g.Blob as { prototype?: { arrayBuffer?: unknown } }).prototype?.arrayBuffer !== 'function') {
  g.Blob = NodeBlob;
}

export {};
