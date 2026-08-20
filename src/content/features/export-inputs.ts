/**
 * 测试数据导出（免费下载输入数据）。
 *
 * 提交给判题机的代码原样回显输入，因此每个测试点的程序输出 == 该测试点的
 * 输入数据。用户确认后提交一份回显代码，等待判题完成，把各测试点输出
 * 打包为 ZIP 下载。任何记录（含低于 50 分、CE 等）都提供插件下载。
 */
import { getTestPoints, parseCompileInfoResponse } from '../../domain/models';
import { fetchCompileInfoJson, submitEchoCode } from '../../services/api';
import { pollUntil } from '../../services/poller';
import { buildZip, downloadBlob } from '../../services/zip';
import { ContentState } from '../state';

/** 提交给判题机的回显代码：原样输出输入 */
const OUTPUT_CPP = `#include <iostream>

int main() {
    char ch;
    while (std::cin.get(ch)) std::cout.put(ch);

    return 0;
}`;

export interface ExportDeps {
  document: Document;
  alert(message: string): void;
  state: ContentState;
  fetchLike: (url: string, init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }) => Promise<{ json(): Promise<unknown> }>;
  readToken(): string | null;
  showConfirm(message: string): Promise<boolean>;
  createObjectUrl(blob: Blob): string;
  revokeObjectUrl(url: string): void;
  intervalMs?: number;
  timeoutMs?: number;
}

export interface ExportFeature {
  /** 在"编译信息"弹窗整理"测试数据下载"区块（原样迁移自旧版） */
  ensureDownloadSection(body: HTMLElement): void;
}

export function createExportFeature(deps: ExportDeps): ExportFeature {
  const { document, state } = deps;

  /** 点击"下载输入数据"后的完整流程（recordId 为当前编译信息弹窗的记录） */
  async function handleDownloadClick(recordId: number | null): Promise<void> {
    if (!recordId) {
      deps.alert('未获取到当前记录编号，请重新打开"编译信息"后重试。');
      return;
    }

    // 目标题目 ID：优先用拦截到的 myCode 列表；缺失时从 compileInfo 获取（权威来源）
    let questionId: number | null = null;
    const rec = state.myCodeRecords[String(recordId)];
    if (rec && rec.question_id) {
      questionId = rec.question_id;
    } else {
      try {
        const json = await fetchCompileInfoJson(deps.fetchLike, deps.readToken(), recordId);
        const result = parseCompileInfoResponse(json).result;
        if (result && result.question_id) questionId = result.question_id;
      } catch {
        /* 忽略 */
      }
    }
    if (!questionId) {
      deps.alert('未能获取该记录的题目 ID，请刷新页面后重试。');
      return;
    }

    const ok = await deps.showConfirm(
      '该操作将通过提交一份输出输入数据的代码以获取输入数据，' +
        '此操作会产生一次 WA 提交记录，是否继续？'
    );
    if (!ok) return;

    try {
      // 1) 提交特殊代码
      const newRecordId = await submitEchoCode(deps.fetchLike, deps.readToken(), questionId, OUTPUT_CPP);
      if (!newRecordId) {
        deps.alert('提交代码失败，请确认已登录后重试。');
        return;
      }
      // 2) 等待判题完成
      const result = await waitForCompileInfo(newRecordId);
      if (!result) {
        deps.alert('判题超时，请稍后重试。');
        return;
      }
      // 3) 安全校验：新记录必须确实是目标题目，否则中止（防止下错数据）
      if (result.question_id != null && Number(result.question_id) !== Number(questionId)) {
        deps.alert(
          `题目不匹配（目标题目 ${questionId}，实际判到 ${result.question_id}），已中止，请刷新后重试。`
        );
        return;
      }
      // 4) 提取各测试点的输出（即输入数据）
      const testPoints = getTestPoints(result);
      if (!testPoints.length) {
        deps.alert('未能获取测试点输入数据。');
        return;
      }
      const files: { name: string; data: Uint8Array }[] = [];
      let truncated = 0;
      const encoder = new TextEncoder();
      testPoints.forEach((tp) => {
        const out = tp.output != null ? String(tp.output) : '';
        if (tp.output_oversize || out === 'size limited') truncated++;
        files.push({
          name: String(tp.test_case != null ? tp.test_case : files.length + 1).padStart(2, '0') + '.in',
          data: encoder.encode(out),
        });
      });
      // 5) 打包并下载
      const zip = await buildZip(files);
      downloadBlob(deps.document, deps.createObjectUrl, deps.revokeObjectUrl, zip, `question_${questionId}_inputs.zip`);
      deps.alert(
        `已下载 ${files.length} 个测试点输入文件。${truncated ? `（其中 ${truncated} 个因输出超限可能不完整）` : ''}`
      );
    } catch (e) {
      deps.alert('下载失败：' + (e instanceof Error ? e.message : String(e)));
    }
  }

  /** 轮询 compileInfo 直到判题完成，返回 result */
  async function waitForCompileInfo(recordId: number) {
    const token = deps.readToken();
    const outcome = await pollUntil({
      attempt: async () => {
        try {
          const json = await fetchCompileInfoJson(deps.fetchLike, token, recordId);
          return parseCompileInfoResponse(json).result;
        } catch {
          return null; // 重试
        }
      },
      intervalMs: deps.intervalMs ?? 1000,
      timeoutMs: deps.timeoutMs ?? 30000,
    });
    return outcome.ok ? outcome.value : null;
  }

  function ensureDownloadSection(body: HTMLElement): void {
    // 收集所有"测试数据下载"区块；站点原版区块优先
    const sections: HTMLElement[] = [];
    let siteSection: HTMLElement | null = null;
    body.querySelectorAll('.info-container').forEach((sec) => {
      const htmlSec = sec as HTMLElement;
      const t = htmlSec.querySelector('.title');
      if (!t || !t.textContent || t.textContent.trim() !== '测试数据下载') return;
      sections.push(htmlSec);
      if (htmlSec.querySelector('.flex-container')) siteSection = htmlSec;
    });
    const keep = siteSection || sections[0] || null;
    sections.forEach((sec) => {
      if (sec !== keep) sec.remove();
    });

    // 站点区块不存在时新建一个（站点仅 status 8 且 ≥50% 才显示原版下载）
    let dlSection = keep;
    if (!dlSection) {
      dlSection = document.createElement('div');
      dlSection.className = 'info-container';
      dlSection.innerHTML =
        '<p class="title" style="font-size:16px;font-weight:600;color:#000;margin:0 0 8px;">测试数据下载</p>';
      body.appendChild(dlSection);
    }
    // 标记区块，用于让"原版下载:"标签与站点内容同行。
    // 注意：必须用 contains 守卫，避免每次 scan 都写 class 触发 MutationObserver 死循环
    if (!dlSection.classList.contains('xy-tp-dl-section')) {
      dlSection.classList.add('xy-tp-dl-section');
    }

    if (dlSection.querySelector('.xy-tp-dl-btn')) return; // 插件内容已加过

    // 原版下载标签（仅站点原版区块存在时）
    if (siteSection && !dlSection.querySelector('.xy-tp-dl-original')) {
      const label = document.createElement('span');
      label.className = 'xy-tp-dl-label xy-tp-dl-original';
      label.textContent = '原版下载: ';
      const flex = dlSection.querySelector('.flex-container');
      if (flex) dlSection.insertBefore(label, flex);
      else dlSection.appendChild(label);
    }

    // 插件下载行（按钮样式与原版"保存输入/保存输出"一致）
    const row = document.createElement('div');
    row.className = 'xy-tp-dl-row';
    row.innerHTML = '<span class="xy-tp-dl-label">插件下载: </span>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'xy-tp-dl-btn el-button el-button--primary el-button--small';
    btn.textContent = '下载输入数据';
    btn.addEventListener('click', () => {
      void handleDownloadClick(state.currentRecordId);
    });
    row.appendChild(btn);
    dlSection.appendChild(row);

    // 说明
    const note = document.createElement('p');
    note.className = 'xy-tp-dl-note';
    note.textContent =
      '注: 插件下载通过提交“原样输出测试点输入”的代码获取全部测试点的输入数据并打包为 zip，' +
      '不受得分限制；会产生几次 WA 提交记录。';
    dlSection.appendChild(note);
  }

  return { ensureDownloadSection };
}
