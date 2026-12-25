import { describe, expect, it } from 'vitest';
import { CLASSIC_DURATION, WARNING_DURATION, waveAt } from '../Waves';

describe('Waves 经典模式波次推进', () => {
  it('按时间节点切换各个阶段', () => {
    expect(waveAt(-1).id).toBe('intro');
    expect(waveAt(0).id).toBe('intro');
    expect(waveAt(9.9).id).toBe('intro');
    expect(waveAt(10).id).toBe('flanks');
    expect(waveAt(25).id).toBe('invasion');
    expect(waveAt(40).id).toBe('supply');
    expect(waveAt(45).id).toBe('elite');
    expect(waveAt(65).id).toBe('warning');
    expect(waveAt(70).id).toBe('battle');
    expect(waveAt(CLASSIC_DURATION).id).toBe('battle');
  });

  it('补给、预警与决战阶段暂停常规刷怪', () => {
    expect(waveAt(40).interval).toBe(0);
    expect(waveAt(65).interval).toBe(0);
    expect(waveAt(70).interval).toBe(0);
    expect(WARNING_DURATION).toBe(5);
  });
});
