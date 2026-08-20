/**
 * 内容脚本状态与页面消息处理。
 */
import { isPageMessage } from '../domain/messages';
import { MyCodeRecord, parseMyCodeList } from '../domain/models';

export interface LatestSubmit {
  recordId: number;
  questionId: number | null;
}

export interface ResultInfo {
  recordId: number;
  /** getResultAsync 响应的 data（含 total 总分） */
  result: unknown;
}

export interface ContentState {
  /** 最近一次提交（page-hook 捕获） */
  latestSubmit: LatestSubmit | null;
  /** 最近一次拦截到的 /user/compileInfo 完整响应 */
  compileInfo: unknown;
  /** 当前编译信息弹窗所展示的判题记录 ID */
  currentRecordId: number | null;
  /** 最近一次拦截到的判题结果（data 含 total 总分） */
  resultInfo: ResultInfo | null;
  /** 站点"恭喜"图片地址（缓存，防止资源名变化） */
  congratulationImg: string | null;
  /** 我的代码记录：recordId → {question_id, source_id} */
  myCodeRecords: Record<string, MyCodeRecord>;
}

export function createState(): ContentState {
  return {
    latestSubmit: null,
    compileInfo: null,
    currentRecordId: null,
    resultInfo: null,
    congratulationImg: null,
    myCodeRecords: {},
  };
}

export type PageMessageKind = 'submit' | 'compile' | 'result' | 'mycode' | null;

/** 处理一条页面消息（写状态），返回消息种类（供调用方做即时联动） */
export function handlePageMessage(state: ContentState, data: unknown): PageMessageKind {
  if (!isPageMessage(data)) return null;
  switch (data.type) {
    case 'xy-test-points:submit':
      state.latestSubmit = { recordId: data.recordId, questionId: data.questionId ?? null };
      state.resultInfo = null;
      return 'submit';
    case 'xy-test-points:compile':
      state.compileInfo = data.data;
      state.currentRecordId = data.recordId ?? null;
      return 'compile';
    case 'xy-test-points:result':
      state.resultInfo = {
        recordId: data.recordId,
        result: (data.data as { data?: unknown } | null)?.data ?? null,
      };
      return 'result';
    case 'xy-test-points:mycode': {
      for (const r of parseMyCodeList(data.data)) {
        state.myCodeRecords[String(r.id)] = r;
      }
      return 'mycode';
    }
    default:
      return null;
  }
}
