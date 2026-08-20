import { describe, expect, it } from 'vitest';
import {
  extractErrorDetail,
  extractQuestionIdFromRequest,
  extractRecordId,
  extractSubmitIdFromBody,
  getTestPoints,
  isAcResult,
  parseCompileInfoResponse,
  parseMyCodeList,
  shouldShowTestPoints,
} from '../../src/domain/models';
import { readFixtureJson } from '../helpers/env';

describe('extractRecordId', () => {
  it('兼容 id / submit_id / record_id / judge_id（数字与数字字符串）', () => {
    expect(extractRecordId({ id: 669555 })).toBe(669555);
    expect(extractRecordId({ submit_id: '123' })).toBe(123);
    expect(extractRecordId({ record_id: 42 })).toBe(42);
    expect(extractRecordId({ judge_id: '7' })).toBe(7);
  });

  it('从 data.result.id 中提取（compileInfo 结构）', () => {
    expect(extractRecordId({ result: { id: 620633 } })).toBe(620633);
  });

  it('无效输入返回 null', () => {
    expect(extractRecordId(null)).toBeNull();
    expect(extractRecordId('x')).toBeNull();
    expect(extractRecordId({})).toBeNull();
    expect(extractRecordId({ id: -1 })).toBeNull();
    expect(extractRecordId({ id: 'abc' })).toBeNull();
  });
});

describe('parseCompileInfoResponse', () => {
  it('解析成功响应（AC fixture）', () => {
    const parsed = parseCompileInfoResponse(readFixtureJson('compile_ac.json'));
    expect(parsed.recordId).toBe(620633);
    expect(parsed.result?.question_id).toBe(4118);
    expect(parsed.result?.status).toBe(0);
    expect(getTestPoints(parsed.result)).toHaveLength(10);
  });

  it('判题未完成（code 0）返回 null', () => {
    const parsed = parseCompileInfoResponse(readFixtureJson('compile_pending.json'));
    expect(parsed.result).toBeNull();
    expect(parsed.recordId).toBeNull();
  });

  it('CE 响应：result 存在但无测试点数组', () => {
    const parsed = parseCompileInfoResponse(readFixtureJson('compile_ce.json'));
    expect(parsed.result?.status).toBe(6);
    expect(shouldShowTestPoints(parsed.result!)).toBe(false);
    expect(getTestPoints(parsed.result)).toHaveLength(0);
  });

  it('无效输入返回 null', () => {
    expect(parseCompileInfoResponse(null).result).toBeNull();
    expect(parseCompileInfoResponse({}).result).toBeNull();
    expect(parseCompileInfoResponse({ code: 1, data: {} }).result).toBeNull();
  });
});

describe('shouldShowTestPoints', () => {
  it('0 / -1 / 8 显示测试点，其余不显示', () => {
    expect(shouldShowTestPoints({ status: 0 })).toBe(true);
    expect(shouldShowTestPoints({ status: -1 })).toBe(true);
    expect(shouldShowTestPoints({ status: 8 })).toBe(true);
    expect(shouldShowTestPoints({ status: 6 })).toBe(false);
    expect(shouldShowTestPoints({})).toBe(false);
  });
});

describe('isAcResult', () => {
  it('status 0 为 AC', () => {
    expect(isAcResult({ status: 0 })).toBe(true);
    expect(isAcResult({ status: 6 })).toBe(false);
  });

  it('结果文案含【AC】/ 答案正确 为 AC', () => {
    expect(isAcResult({ result: '答案正确【AC】' })).toBe(true);
    expect(isAcResult({ result: '答案错误【WA】' })).toBe(false);
  });

  it('total 为 100 视为满分（getResultAsync 信号）', () => {
    expect(isAcResult({ total: '100.00' })).toBe(true);
    expect(isAcResult({ total: '60.00' })).toBe(false);
  });

  it('无效输入为 false', () => {
    expect(isAcResult(null)).toBe(false);
    expect(isAcResult('x')).toBe(false);
  });
});

describe('extractErrorDetail', () => {
  it('CE fixture：真实错误详情藏在字符串化的 other_json.data 中', () => {
    const parsed = parseCompileInfoResponse(readFixtureJson('compile_ce.json'));
    const detail = extractErrorDetail(parsed.result!);
    expect(detail).toContain('undefined reference');
    expect(detail).toContain('collect2: error: ld returned 1 exit status');
  });

  it('err 为字符串时追加；数字码忽略', () => {
    expect(extractErrorDetail({ other_json: { err: 'boom' } })).toBe('boom');
    expect(extractErrorDetail({ other_json: { err: 7 } })).toBe('');
    expect(extractErrorDetail({ other_json: { data: '{"err":"CompileError","data":"ld failed"}' } })).toBe('ld failed');
  });
});

describe('parseMyCodeList', () => {
  it('解析列表（fixture）', () => {
    const list = parseMyCodeList(readFixtureJson('mycode_list.json'));
    expect(list).toEqual([{ id: 669672, question_id: 4325, source_id: 0 }]);
  });

  it('非列表返回空数组', () => {
    expect(parseMyCodeList({})).toEqual([]);
    expect(parseMyCodeList({ code: 1, data: { lists: 'x' } })).toEqual([]);
  });
});

describe('extractSubmitIdFromBody / extractQuestionIdFromRequest', () => {
  it('从 JSON 字符串/对象体中提取 submit_id', () => {
    expect(extractSubmitIdFromBody('{"submit_id":669555}')).toBe(669555);
    expect(extractSubmitIdFromBody({ submit_id: 669555 })).toBe(669555);
    expect(extractSubmitIdFromBody('{"id":1}')).toBeNull();
    expect(extractSubmitIdFromBody('not json')).toBeNull();
  });

  it('从请求体或 URL 提取题目 ID', () => {
    expect(extractQuestionIdFromRequest('/api/x', '{"id":4118}')).toBe(4118);
    expect(extractQuestionIdFromRequest('/api/x', { question_id: 893 })).toBe(893);
    expect(extractQuestionIdFromRequest('/api/x?question_id=1234', '')).toBe(1234);
    expect(extractQuestionIdFromRequest('/api/x', null)).toBeNull();
  });
});
