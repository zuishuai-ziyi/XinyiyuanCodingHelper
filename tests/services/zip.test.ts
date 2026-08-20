import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildZip, crc32 } from '../../src/services/zip';
import { parseZip } from '../helpers/zip-check';

describe('crc32', () => {
  it('已知校验向量', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe('buildZip', () => {
  it('生成含多个文件的有效 ZIP（内容可解压还原）', async () => {
    const encoder = new TextEncoder();
    const blob = await buildZip([
      { name: '01.in', data: encoder.encode('513 2\n') },
      { name: '02.in', data: encoder.encode('3 6\n') },
      { name: 'large.txt', data: encoder.encode('hello world '.repeat(200)) },
    ]);
    expect(blob.type).toBe('application/zip');

    const files = await parseZip(blob);
    expect(files.map((f) => f.name)).toEqual(['01.in', '02.in', 'large.txt']);

    const dec = new TextDecoder();
    for (const f of files) {
      const content =
        f.method === 8
          ? zlib.inflateRawSync(Buffer.from(f.data)).toString()
          : dec.decode(f.data);
      if (f.name === '01.in') expect(content).toBe('513 2\n');
      if (f.name === '02.in') expect(content).toBe('3 6\n');
      if (f.name === 'large.txt') expect(content).toBe('hello world '.repeat(200));
    }
    // 重复内容应被压缩（deflate）而非原样存储
    expect(files[2].method).toBe(8);
  });

  it('空文件列表生成空 ZIP', async () => {
    const files = await parseZip(await buildZip([]));
    expect(files).toEqual([]);
  });
});
