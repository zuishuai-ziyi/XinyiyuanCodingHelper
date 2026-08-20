/**
 * 测试点结果码 → 显示文案 / 颜色（与站点一致）。
 */
export interface ResultMeta {
  label: string;
  color: string;
}

export const RESULT_MAP: Readonly<Record<string, ResultMeta>> = {
  '0': { label: 'AC', color: '#67C23A' },
  '-1': { label: 'WA', color: '#F56C6C' },
  '1': { label: 'TLE', color: '#337ECC' },
  '2': { label: 'TLE', color: '#337ECC' },
  '3': { label: 'MLE', color: '#337ECC' },
  '4': { label: 'RE', color: '#BC4CE1' },
  '5': { label: 'UKE', color: '#DAE957' },
};

export function resultMeta(code: unknown): ResultMeta {
  return RESULT_MAP[String(code)] ?? { label: '?', color: '#909399' };
}
