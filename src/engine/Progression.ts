/** 局内强化的说明与上限共用一份配置，数值型强化按层数相加。 */
export const upgrades = {
  haste: { name: '射速提升', detail: '每层射速提高 25%，换弹时间不变', max: 2 },
  power: { name: '伤害提升', detail: '每层提高 30% 枪械基础伤害', max: 2 },
  shield: { name: '一次护盾', detail: '完全抵挡下一次攻击，消耗后失效', max: 1 },
  pierce: { name: '穿透', detail: '子弹穿过首个目标，对后方一个目标造成基础伤害', max: 1 },
  split: { name: '多重射击', detail: '命中后对准星 25° 内最多两个其他目标造成一半基础伤害', max: 1 },
  chain: { name: '闪电链', detail: '从命中点连续跳跃两次，每跳对 10 米内最近的敌人造成 18 点伤害', max: 1 },
  frost: { name: '冰冻', detail: '子弹命中冻结目标 0.6 秒，重复命中刷新时长', max: 1 },
  drain: { name: '击杀回血', detail: '每层每次击杀回复 5 点生命，最多回满', max: 2 },
};

export type Upgrade = keyof typeof upgrades;
export type Levels = Record<Upgrade, number>;
export const emptyLevels: Levels = {
  haste: 0, power: 0, shield: 0, pierce: 0, split: 0, chain: 0, frost: 0, drain: 0,
};

/** 经典首轮固定供给。之后只在未满级的选项中无放回抽取。 */
export function offerUpgrades(levels: Levels, fixed: boolean): Upgrade[] {
  if (fixed) return ['haste', 'power', 'shield'];
  const pool = (Object.keys(upgrades) as Upgrade[]).filter(key => levels[key] < upgrades[key].max);
  const choices: Upgrade[] = [];
  while (choices.length < 3 && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

/** 每次释放脉冲所需的击杀数，脉冲自身造成的击杀不计入充能。 */
export const PULSE_COST = 10;
export const COMBO_SECONDS = 4;

/** 第一只按原分值计算，从第二只开始每次增加 0.25 倍，五连杀封顶。 */
export function comboMultiplier(combo: number) {
  return 1 + Math.min(4, Math.max(0, combo - 1)) * 0.25;
}

/** 每达成一项目标提升一级，结算页逐项展示本局达成情况。 */
export function rateMatch(victory: boolean, accuracy: number, bestCombo: number) {
  const goals = [
    { label: '取得胜利', met: victory },
    { label: '命中率 ≥ 50%', met: accuracy >= 50 },
    { label: '最高连杀 ≥ 5', met: bestCombo >= 5 },
  ];
  return { grade: 'CBAS'[goals.filter(goal => goal.met).length], goals };
}
