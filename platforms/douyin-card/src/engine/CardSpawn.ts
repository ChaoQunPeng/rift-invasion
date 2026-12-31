// 兴趣卡每 20 秒一波。第六波起固定刷怪节奏，怪物速度和种类仍按原进度变化。
const stages = [
  { interval: 1.5, limit: 4 },
  { interval: 1, limit: 6 },
  { interval: 0.7, limit: 8 },
  { interval: 0.5, limit: 10 },
  { interval: 0.4, limit: 12 },
  { interval: 0.3, limit: 12 },
] as const

/** 按无尽波次读取同屏上限与基础间隔，复用配置对象。 */
export function cardSpawnStage(wave: number) {
  return stages[Math.min(wave, stages.length) - 1]
}

/** 以校准正前方为中心，70% 落在 ±35°，其余均分到左右两侧。 */
export function cardAzimuth() {
  const degrees = Math.random() < 0.7
    ? Math.random() * 70 - 35
    : (Math.random() < 0.5 ? -1 : 1) * (35 + Math.random() * 25)
  return degrees * Math.PI / 180
}

/** 两次均匀采样相加，让 ±30° 内的出生点更集中在视线高度。 */
export function cardElevation() {
  return (Math.random() + Math.random() - 1) * Math.PI / 6
}
