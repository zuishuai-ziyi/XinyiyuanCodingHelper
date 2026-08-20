import { describe, expect, it } from 'vitest';
import {
  isCompileUrl,
  isMyCodeUrl,
  isResultUrl,
  isSubmitUrl,
  isWatchedUrl,
  SUBMIT_URL_FRAGMENTS,
} from '../../src/domain/endpoints';

describe('endpoints', () => {
  it('提交类接口全部匹配', () => {
    for (const frag of SUBMIT_URL_FRAGMENTS) {
      expect(isSubmitUrl('https://base.028xuexi.com/api' + frag)).toBe(true);
    }
    expect(isSubmitUrl('https://base.028xuexi.com/api/user/userInfo')).toBe(false);
  });

  it('compileInfo / getResultAsync / myCode 各自匹配', () => {
    expect(isCompileUrl('/api/user/compileInfo?id=1&history=0')).toBe(true);
    expect(isCompileUrl('/api/user/userInfo')).toBe(false);
    expect(isResultUrl('/api/question/getResultAsync')).toBe(true);
    expect(isResultUrl('/api/question/other')).toBe(false);
    expect(isMyCodeUrl('/api/user/myCode?page_no=1')).toBe(true);
    expect(isMyCodeUrl('/api/user/code')).toBe(false);
  });

  it('isWatchedUrl 覆盖四类接口', () => {
    expect(isWatchedUrl('/api/user.section_question/submit')).toBe(true);
    expect(isWatchedUrl('/api/user/compileInfo')).toBe(true);
    expect(isWatchedUrl('/api/question/getResultAsync')).toBe(true);
    expect(isWatchedUrl('/api/user/myCode')).toBe(true);
    expect(isWatchedUrl('/api/user/userInfo')).toBe(false);
    expect(isWatchedUrl(undefined)).toBe(false);
  });
});
