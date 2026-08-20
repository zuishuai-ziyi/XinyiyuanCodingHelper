/**
 * ZIP 生成（零依赖）：CRC32 + CompressionStream(deflate-raw)，失败回退 store。
 */
export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const crc32 = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return (data: Uint8Array): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };
})();

export { crc32 };

/** 使用 CompressionStream 做 deflate-raw 压缩；失败则原样返回（store） */
export async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(cs);
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      /* 回退 store */
    }
  }
  return data;
}

/** 生成 ZIP 文件 */
export async function buildZip(files: ZipEntry[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const comp = await deflateRaw(f.data);
    const useDeflate = comp.length < f.data.length;
    const stored = useDeflate ? comp : f.data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(f.data);

    // 本地文件头
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, stored.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    localParts.push(local, stored);

    // 中央目录
    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, stored.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    centralParts.push(cen);

    offset += local.length + stored.length;
  }

  const dataSize = localParts.reduce((a, p) => a + p.length, 0);
  const centralSize = centralParts.reduce((a, p) => a + p.length, 0);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, dataSize, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: 'application/zip',
  });
}

/** 触发浏览器保存文件 */
export function downloadBlob(
  document: Document,
  createObjectUrl: (blob: Blob) => string,
  revokeObjectUrl: (url: string) => void,
  blob: Blob,
  filename: string
): void {
  const url = createObjectUrl(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => revokeObjectUrl(url), 5000);
}
