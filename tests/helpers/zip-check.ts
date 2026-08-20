/**
 * ZIP 解析（用于校验生成的 ZIP 内容）。
 */
export interface ParsedZipEntry {
  name: string;
  method: number;
  data: Uint8Array;
}

/** 解析 ZIP，返回 [{name, method, data(压缩数据)}] */
export async function parseZip(blob: Blob): Promise<ParsedZipEntry[]> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dec = new TextDecoder();
  // 在字节数组中查找 EOCD 签名（最后一个）
  const sig = [0x50, 0x4b, 0x05, 0x06];
  let eocd = -1;
  for (let i = buf.length - sig.length; i >= 0; i--) {
    let m = true;
    for (let j = 0; j < sig.length; j++) {
      if (buf[i + j] !== sig[j]) {
        m = false;
        break;
      }
    }
    if (m) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('EOCD 未找到');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = dv.getUint16(eocd + 10, true);
  const cenOff = dv.getUint32(eocd + 16, true);
  const files: ParsedZipEntry[] = [];
  let pos = cenOff;
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const method = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const name = dec.decode(buf.slice(pos + 46, pos + 46 + nameLen));
    const localOff = dv.getUint32(pos + 42, true);
    const lnameLen = dv.getUint16(localOff + 26, true);
    const lextraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lnameLen + lextraLen;
    const data = buf.slice(dataStart, dataStart + compSize);
    files.push({ name, method, data });
    pos += 46 + nameLen;
  }
  return files;
}
