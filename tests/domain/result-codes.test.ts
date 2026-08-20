import { describe, expect, it } from 'vitest';
import { resultMeta } from '../../src/domain/result-codes';

describe('result-codes', () => {
  it('结果码映射与站点一致', () => {
    expect(resultMeta(0)).toEqual({ label: 'AC', color: '#67C23A' });
    expect(resultMeta(-1)).toEqual({ label: 'WA', color: '#F56C6C' });
    expect(resultMeta('-1')).toEqual({ label: 'WA', color: '#F56C6C' });
    expect(resultMeta(1)).toEqual({ label: 'TLE', color: '#337ECC' });
    expect(resultMeta(2)).toEqual({ label: 'TLE', color: '#337ECC' });
    expect(resultMeta(3)).toEqual({ label: 'MLE', color: '#337ECC' });
    expect(resultMeta(4)).toEqual({ label: 'RE', color: '#BC4CE1' });
    expect(resultMeta(5)).toEqual({ label: 'UKE', color: '#DAE957' });
  });

  it('未知结果码显示 ? 灰色', () => {
    expect(resultMeta(9)).toEqual({ label: '?', color: '#909399' });
    expect(resultMeta(null)).toEqual({ label: '?', color: '#909399' });
  });
});
