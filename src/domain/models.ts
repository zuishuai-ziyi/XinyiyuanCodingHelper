/**
 * 站点响应模型与解析（纯函数，无环境依赖）。
 */

/** 站点统一响应外壳：{ code, msg, data } */
export interface ApiEnvelope {
  code?: unknown;
  msg?: unknown;
  data?: unknown;
}

export function asEnvelope(json: unknown): ApiEnvelope | null {
  if (!json || typeof json !== 'object') return null;
  return json as ApiEnvelope;
}

/** 单个测试点（compileInfo 响应 other_json.data 数组元素） */
export interface TestPoint {
  cpu_time?: number | null;
  real_time?: number | null;
  memory?: number | null;
  signal?: number | null;
  exit_code?: number | null;
  error?: number | null;
  result: number;
  test_case?: string | number | null;
  output_md5?: string | null;
  output?: string | null;
  output_oversize?: number | null;
}

/** compileInfo 响应 data.result.other_json */
export interface CompileOtherJson {
  cpu_time?: number | null;
  memory?: number | null;
  total?: string | null;
  err?: unknown;
  data?: unknown;
}

/** compileInfo 响应 data.result */
export interface CompileResultData {
  id?: number | null;
  user_id?: number | null;
  question_id?: number | null;
  source_id?: number | null;
  status?: number | null;
  score?: number | null;
  result?: string | null;
  other_json?: CompileOtherJson | null;
}

export interface ParsedCompileInfo {
  recordId: number | null;
  result: CompileResultData | null;
}

/**
 * 从接口响应 data 中提取判题记录 ID（兼容 id / submit_id / record_id / judge_id，
 * 以及 compileInfo 的 data.result.id）。
 */
export function extractRecordId(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const candidates = ['id', 'submit_id', 'record_id', 'judge_id'];
  for (const key of candidates) {
    const v = obj[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
    if (typeof v === 'string' && /^\d+$/.test(v)) return parseInt(v, 10);
  }
  if (obj.result && typeof obj.result === 'object') {
    const inner = extractRecordId(obj.result);
    if (inner) return inner;
  }
  return null;
}

/** 解析 compileInfo 完整响应；判题未完成 / 无结果时 result 为 null */
export function parseCompileInfoResponse(json: unknown): ParsedCompileInfo {
  const env = asEnvelope(json);
  if (!env || env.code !== 1 || !env.data || typeof env.data !== 'object') {
    return { recordId: null, result: null };
  }
  const data = env.data as { result?: unknown };
  if (!data.result || typeof data.result !== 'object') {
    return { recordId: null, result: null };
  }
  return { recordId: extractRecordId(env.data), result: data.result as CompileResultData };
}

/** 取测试点数组（编译错误等情况 other_json.data 不是数组，返回空数组） */
export function getTestPoints(result: CompileResultData | null | undefined): TestPoint[] {
  const data = result?.other_json?.data;
  return Array.isArray(data) ? (data as TestPoint[]) : [];
}

/** 这些状态才有测试点色块（0=AC、-1=WA、8=已完成） */
export function shouldShowTestPoints(result: CompileResultData): boolean {
  return result.status === 0 || result.status === -1 || result.status === 8;
}

/**
 * 判断某次结果是否为 AC（兼容 compileInfo 的 result / getResultAsync 的 total）。
 */
export function isAcResult(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  if (o.status === 0) return true;
  if (o.result && /【AC】|答案正确/.test(String(o.result))) return true;
  if (o.total != null && parseInt(String(o.total), 10) === 100) return true;
  return false;
}

/**
 * 把"总分"字符串解析为整数得分。"100.00" → 100；非法字符串 → null。
 * 接受字符串与数字两种形态（compileInfo 给字符串，少数回包可能是数字）。
 */
function parseScoreString(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  const n = parseFloat(trimmed);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

/**
 * 从判题结果里提取展示用的"得分"（0~100 的整数）。
 *
 * 数据源优先级（与 computeIsAc 同思路：compileInfo 主路径 + 站点轮询接口兜底）：
 * 1. result.score（number，最直接）
 * 2. result.other_json?.total（string，如 "100.00"）
 * 3. fallback.total（同上解析；通常为 getResultAsync 的 data.total）
 *
 * 任一来源有效即返回，否则 null（表示"无得分可展示"）。
 * 纯逻辑，无环境依赖。
 */
export function extractScore(
  result: CompileResultData | null | undefined,
  fallback?: { total?: unknown } | null | undefined
): number | null {
  // 仅接受 number 形态（含 NaN/Infinity 会因 Number.isFinite 失败被拒绝）；
  // 字符串形态（如有）会落入后续 other_json.total 档位解析。
  if (result && typeof result.score === 'number' && Number.isFinite(result.score)) {
    return Math.round(result.score);
  }
  if (result && result.other_json) {
    const fromOj = parseScoreString(result.other_json.total);
    if (fromOj != null) return fromOj;
  }
  if (fallback) {
    const fromFb = parseScoreString(fallback.total);
    if (fromFb != null) return fromFb;
  }
  return null;
}

/**
 * 提取错误详情（编译错误等无测试点的情况）。
 * 真实错误详情通常藏在 other_json.data（字符串化的 JSON），
 * 而 other_json.err 往往只是数字错误码。
 */
export function extractErrorDetail(result: CompileResultData): string {
  const oj = result.other_json || {};
  const parts: string[] = [];

  if (typeof oj.data === 'string' && oj.data.trim()) {
    try {
      const parsed = JSON.parse(oj.data) as { data?: unknown; err?: unknown };
      if (parsed && typeof parsed.data === 'string' && parsed.data.trim()) {
        parts.push(parsed.data);
      } else if (parsed && typeof parsed.err === 'string' && parsed.err.trim()) {
        parts.push(parsed.err);
      }
    } catch {
      parts.push(oj.data);
    }
  }

  if (typeof oj.err === 'string' && oj.err.trim()) {
    parts.push(oj.err);
  }

  return parts.join('\n\n');
}

/** 我的代码列表记录 */
export interface MyCodeRecord {
  id: number;
  question_id: number | null;
  source_id: number | null;
}

/** 解析 /user/myCode 响应为记录列表 */
export function parseMyCodeList(json: unknown): MyCodeRecord[] {
  const env = asEnvelope(json);
  const data = env?.data as { lists?: unknown } | undefined;
  const lists = data?.lists;
  if (!Array.isArray(lists)) return [];
  const out: MyCodeRecord[] = [];
  for (const r of lists) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (o.id == null) continue;
    out.push({
      id: Number(o.id),
      question_id: o.question_id == null ? null : Number(o.question_id),
      source_id: o.source_id == null ? null : Number(o.source_id),
    });
  }
  return out;
}

/** 解析请求体（JSON 字符串或对象） */
function parseBody(body: unknown): Record<string, unknown> | null {
  try {
    if (typeof body === 'string' && body) {
      return JSON.parse(body) as Record<string, unknown>;
    }
    if (body && typeof body === 'object') {
      return body as Record<string, unknown>;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function toPositiveInt(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string' && /^\d+$/.test(v)) return parseInt(v, 10);
  return null;
}

/** 从 getResultAsync 请求体中提取 submit_id（即判题记录 ID） */
export function extractSubmitIdFromBody(body: unknown): number | null {
  const params = parseBody(body);
  if (!params || params.submit_id == null) return null;
  return toPositiveInt(params.submit_id);
}

/** 从提交请求中尽量提取题目 ID（用于展示），失败则返回 null */
export function extractQuestionIdFromRequest(url: string, body: unknown): number | null {
  let qid: number | null = null;
  const params = parseBody(body);
  if (params) {
    const v = params.question_id ?? params.id ?? params.qid ?? null;
    if (v != null && /^\d+$/.test(String(v))) qid = parseInt(String(v), 10);
  }
  if (qid == null && url) {
    const m = url.match(/[?&](?:question_id|qid)=(\d+)/);
    if (m) qid = parseInt(m[1], 10);
  }
  return qid;
}
