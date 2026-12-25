export const CLASSIC_DURATION = 90;
const warningStart = 65;
const battleStart = 70;
export const WARNING_DURATION = battleStart - warningStart;

/** 以局内已用秒数驱动刷怪和 HUD，interval 为零的阶段暂停常规刷怪。 */
const waves = [
  { id: 'intro', start: 0, title: '初次入侵 · 瞄准魔眼金色弱点', interval: 2.6 },
  { id: 'flanks', start: 10, title: '裂隙扩散 · 留意两侧', interval: 2.2 },
  { id: 'invasion', start: 25, title: '全面入侵 · 小心冲刺与护盾', interval: 1.8 },
  { id: 'supply', start: 40, title: '战场补给 · 趁机换弹', interval: 0 },
  { id: 'elite', start: 45, title: '精英波次 · 金环目标会连续攻击', interval: 2.1 },
  { id: 'warning', start: warningStart, title: '领主即将降临 · 寻找巨型裂隙', interval: 0 },
  { id: 'battle', start: battleStart, title: '最终决战', interval: 0 },
] as const;

export type Wave = typeof waves[number];

/** 找到已经开始的最后一波，暂停时主循环不会推进游戏时间。 */
export function waveAt(seconds: number): Wave {
  return waves.reduce((current, wave) => seconds >= wave.start ? wave : current, waves[0]);
}

export interface BossStatus {
  hp: number;
  max: number;
  left: number;
  right: number;
  hint: string;
}
