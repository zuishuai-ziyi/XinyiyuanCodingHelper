/**
 * 站点同源 API 访问（仅向目标站点发送请求，token 仅用于请求头）。
 */

export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }
) => Promise<{ json(): Promise<unknown> }>;

/** 获取判题记录的编译信息（完整响应，调用方自行解析） */
export async function fetchCompileInfoJson(
  fetchLike: FetchLike,
  token: string | null,
  recordId: number
): Promise<unknown> {
  const res = await fetchLike(
    `/api/user/compileInfo?id=${encodeURIComponent(recordId)}&history=0`,
    { headers: { token: token || '' } }
  );
  return res.json();
}

/**
 * 提交代码，返回新判题记录 ID。
 * 使用 /question/judgmentQuestionAsync：它的 id 参数是"题目 ID"（与我的代码列表
 * 记录的 question_id 一致），会直接对该题目判题（source=2）。
 * 注意：submitSectionProblemAsync 的 id 是 section_question id，语义不同，不能用。
 */
export async function submitEchoCode(
  fetchLike: FetchLike,
  token: string | null,
  questionId: number,
  src: string
): Promise<number | null> {
  const res = await fetchLike('/api/question/judgmentQuestionAsync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', token: token || '' },
    body: JSON.stringify({ id: questionId, src }),
  });
  const json = (await res.json()) as { data?: { id?: unknown } } | null;
  const id = json?.data?.id;
  if (typeof id === 'number' && Number.isFinite(id) && id > 0) return id;
  if (typeof id === 'string' && /^\d+$/.test(id)) return parseInt(id, 10);
  return null;
}
