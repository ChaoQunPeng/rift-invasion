export type GamePhase = 'home' | 'playing' | 'paused' | 'victory' | 'defeat';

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
  type: EnemyType;
  /** Normalized X on radar (-1 left .. +1 right) */
  x: number;
  /** Normalized Y on radar (-1 front/top .. +1 back/bottom) */
  y: number;
  /** Distance in world units */
  distance: number;
  /** 0..1 danger urgency */
  danger: number;
}

export interface EdgeIndicator {
  id: string;
  /** Angle in radians around screen center (0 = top, PI/2 = right) */
  angle: number;
  /** 0..1 intensity based on proximity */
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
  createdAt: number;
}

export interface GameStats {
  survivalTime: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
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
