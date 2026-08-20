/**
 * 站点登录 token 读取。
 *
 * 站点把 token 写入名为 "token" 的 cookie（前端 document.cookie 写入，
 * 值为 encodeURIComponent(token)，path=/，非 HttpOnly）；兜底读 localStorage。
 */
export interface TokenEnv {
  getCookie(): string;
  getLocalStorageItem(key: string): string | null;
}

export function readToken(env: TokenEnv): string | null {
  try {
    const match = env.getCookie().match(/(?:^|;\s*)token=([^;]*)/);
    if (match && match[1]) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const v = env.getLocalStorageItem('token');
    if (v) return v;
  } catch {
    /* ignore */
  }
  return null;
}
