/**
 * 弹窗扫描器：MutationObserver + 定时兜底（防止某些渲染路径下漏报）。
 */
export interface ScannerDeps {
  document: Document;
  /** MutationObserver 构造器（来自目标 window） */
  MutationObserver: typeof MutationObserver;
  /** 兜底扫描间隔（默认 1500ms） */
  intervalMs?: number;
  onScan(): void;
}

export interface Scanner {
  scan(): void;
  start(): void;
  stop(): void;
}

export function createScanner(deps: ScannerDeps): Scanner {
  const intervalMs = deps.intervalMs ?? 1500;
  let observer: MutationObserver | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let scanning = false;

  const scan = () => {
    if (scanning) return;
    scanning = true;
    try {
      deps.onScan();
    } finally {
      scanning = false;
    }
  };

  return {
    scan,
    start() {
      if (observer) return;
      observer = new deps.MutationObserver(scan);
      observer.observe(deps.document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class'],
      });
      timer = setInterval(scan, intervalMs);
      scan(); // 首次加载立即扫描
    },
    stop() {
      observer?.disconnect();
      observer = null;
      if (timer != null) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
