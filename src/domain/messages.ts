/**
 * 页面消息协议（MAIN world 钩子 ↔ ISOLATED world 内容脚本，经 window.postMessage）。
 *
 * 字符串常量与旧版保持一致，保证两个世界间的兼容。
 */
export const MSG_SOURCE = '__XY_TESTPOINTS__';

export type SubmitMessageType = 'xy-test-points:submit';
export type CompileMessageType = 'xy-test-points:compile';
export type ResultMessageType = 'xy-test-points:result';
export type MyCodeMessageType = 'xy-test-points:mycode';
export type ConfirmRequestMessageType = 'xy-test-points:confirm-request';
export type ConfirmResultMessageType = 'xy-test-points:confirm-result';

export interface SubmitMessage {
  source: typeof MSG_SOURCE;
  type: SubmitMessageType;
  recordId: number;
  questionId: number | null;
  url: string;
}

export interface CompileMessage {
  source: typeof MSG_SOURCE;
  type: CompileMessageType;
  recordId: number | null;
  data: unknown;
  url: string;
}

export interface ResultMessage {
  source: typeof MSG_SOURCE;
  type: ResultMessageType;
  recordId: number;
  data: unknown;
  url: string;
}

export interface MyCodeMessage {
  source: typeof MSG_SOURCE;
  type: MyCodeMessageType;
  recordId: null;
  data: unknown;
  url: string;
}

export interface ConfirmRequestMessage {
  source: typeof MSG_SOURCE;
  type: ConfirmRequestMessageType;
  id: string;
  message: string;
}

export interface ConfirmResultMessage {
  source: typeof MSG_SOURCE;
  type: ConfirmResultMessageType;
  id: string;
  ok: boolean | null;
}

export type PageMessage =
  | SubmitMessage
  | CompileMessage
  | ResultMessage
  | MyCodeMessage
  | ConfirmRequestMessage
  | ConfirmResultMessage;

/** 判断 postMessage 事件携带的数据是否为本协议消息 */
export function isPageMessage(data: unknown): data is PageMessage {
  if (!data || typeof data !== 'object') return false;
  return (data as Record<string, unknown>).source === MSG_SOURCE;
}

export function buildSubmitMessage(
  recordId: number,
  questionId: number | null,
  url: string
): SubmitMessage {
  return { source: MSG_SOURCE, type: 'xy-test-points:submit', recordId, questionId, url };
}

export function buildCompileMessage(recordId: number | null, data: unknown, url: string): CompileMessage {
  return { source: MSG_SOURCE, type: 'xy-test-points:compile', recordId, data, url };
}

export function buildResultMessage(recordId: number, data: unknown, url: string): ResultMessage {
  return { source: MSG_SOURCE, type: 'xy-test-points:result', recordId, data, url };
}

export function buildMyCodeMessage(data: unknown, url: string): MyCodeMessage {
  return { source: MSG_SOURCE, type: 'xy-test-points:mycode', recordId: null, data, url };
}

export function buildConfirmRequestMessage(id: string, message: string): ConfirmRequestMessage {
  return { source: MSG_SOURCE, type: 'xy-test-points:confirm-request', id, message };
}

export function buildConfirmResultMessage(id: string, ok: boolean | null): ConfirmResultMessage {
  return { source: MSG_SOURCE, type: 'xy-test-points:confirm-result', id, ok };
}
