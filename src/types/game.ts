export type GamePhase = 'home' | 'playing' | 'dying' | 'paused' | 'upgrading' | 'victory' | 'defeat';

export type ControlMode = 'ar' | 'desktop';

export type PermissionStatus =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'error';

export type EnemyType = 'eye' | 'bug' | 'crystal';

export type EnemyBehaviorState = 'spawning' | 'approaching' | 'attacking' | 'dying' | 'dead';

export type QualityLevel = 'high' | 'medium' | 'low';

export interface RadarBlip {
  id: string;
  /** 普通怪按外观配色，精英、核心和领主优先显示身份标记。 */
  type: 'sky' | 'flame' | 'sprout' | 'spark' | 'prism' | 'elite' | 'core' | 'lord';
  /** Normalized X on radar (-1 left .. +1 right) */
  x: number;
  /** Normalized Y on radar (-1 front/top .. +1 back/bottom) */
  y: number;
  /** Distance in world units */
  distance: number;
  urgent: boolean;
}

export interface EdgeIndicator {
  urgent: boolean;
  id: string;
  /** 预计距离下次攻击的秒数，用于同方向威胁排序。 */
  secondsToAttack: number;
  /** Angle in radians around screen center (0 = top, PI/2 = right) */
  angle: number;
  /** 0..1，越接近攻击时刻越亮 */
  intensity: number;
  /** Distance in meters */
  distance: number;
}

export interface DamageNumberItem {
  id: number;
  value: number;
  /** Screen percentage 0..100 */
  x: number;
  y: number;
  isCrit: boolean;
  shieldHit?: 'absorb' | 'break';
  createdAt: number;
}

export interface GameStats {
  survivalTime: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  crits: number;
  bestCombo: number;
  score: number;
}

export interface OrientationRawData {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean;
  screenAngle: number;
  hasSignal: boolean;
}

export interface DebugTelemetry {
  fps: number;
  enemyCount: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  quality: QualityLevel;
  orientation: OrientationRawData;
}
