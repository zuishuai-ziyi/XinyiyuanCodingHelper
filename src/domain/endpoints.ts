/**
 * 站点接口的 URL 匹配规则（与旧版一致的片段匹配）。
 */

/** 提交题目类接口（POST，响应 data 中含判题记录 id） */
export const SUBMIT_URL_FRAGMENTS: readonly string[] = [
  '/user.section_question/submitSectionProblemAsync',
  '/user.section_question/submit',
  '/question/judgmentQuestionAsync',
  '/contest.question/submit',
  '/contest.question/submitProblem',
  '/contest.question/submitQuestion',
  '/user.WrongQuestion/wrongSubmit',
];

/** 编译信息接口（GET，响应即完整测试点数据） */
export const COMPILE_URL_FRAGMENT = '/user/compileInfo';

/** 判题结果接口（站点轮询，响应 data 含 total 总分，可判断是否满分） */
export const RESULT_URL_FRAGMENT = '/question/getResultAsync';

/** 我的代码列表接口（响应 data.lists 含每条的 question_id / source_id） */
export const MYCODE_URL_FRAGMENT = '/user/myCode';

const contains = (url: unknown, frag: string): boolean =>
  typeof url === 'string' && url.indexOf(frag) !== -1;

export const isSubmitUrl = (url: unknown): boolean =>
  !!url && SUBMIT_URL_FRAGMENTS.some((frag) => contains(url, frag));

export const isCompileUrl = (url: unknown): boolean => contains(url, COMPILE_URL_FRAGMENT);

export const isResultUrl = (url: unknown): boolean => contains(url, RESULT_URL_FRAGMENT);

export const isMyCodeUrl = (url: unknown): boolean => contains(url, MYCODE_URL_FRAGMENT);

/** 是否为钩子需要关注的接口 */
export const isWatchedUrl = (url: unknown): boolean =>
  isSubmitUrl(url) || isCompileUrl(url) || isResultUrl(url) || isMyCodeUrl(url);
