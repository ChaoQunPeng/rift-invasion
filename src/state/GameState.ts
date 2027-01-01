import { readStorage, writeStorage } from '../engine/PlatformAdapter';
import { CLASSIC_DURATION, type BossStatus } from '../engine/Waves';
import { emptyLevels, type Upgrade } from '../engine/Progression';
import { create } from 'zustand';
import type {
  ControlMode,
  DamageNumberItem,
  DebugTelemetry,
  EdgeIndicator,
  GamePhase,
  GameStats,
  PermissionStatus,
  QualityLevel,
  RadarBlip,
} from '../types/game';

export const GAME_DURATION = 60;
export const MAX_HEALTH = 100;
export const MAGAZINE_SIZE = 30;

export type MatchMode = 'survival' | 'classic' | 'training' | 'endless';

export const bestiary = {
  eye: '果冻小幽灵 · 瞄准蓄力弱点暴击', bug: '独眼电球 · 优先拦截近身突袭',
  crystal: '棱镜盾灵 · 击碎四块护盾板', elite: '精英灵体 · 留意连续攻击',
  core: '领主核心 · 两侧都要击破', lord: '次元大眼领主 · 双核破坏后攻击主体',
};
export type Species = keyof typeof bestiary;

/** 无尽模式从零正计时，每 20 秒进入下一波。 */
export function endlessWave(seconds: number) {
  return 1 + Math.floor(seconds / 20);
}

export function matchDuration({ mode }: Pick<GameStore, 'mode'>) {
  return mode === 'endless' ? 0 : mode === 'classic' ? CLASSIC_DURATION : GAME_DURATION;
}

// 只持久化玩家主动选择的偏好和长期进度，战斗对象与权限留在内存。
const defaults = {
  mode: 'endless' as MatchMode,
  controlMode: 'ar' as ControlMode,
  useCameraInDesktop: false,
  aimAssist: false,
  autoFire: false,
  records: { survival: 0, classic: 0, training: 0, endless: 0 },
  longest: 0,
  discovered: [] as Species[],
  gold: false,
  violet: false,
};
const saveKey = 'rift-invasion.v1';

/** 解析并容错合并存档字符串，防止损坏数据、旧版残留字段或新增模式字段导致崩溃。 */
export function parseProfile(raw: string | null): typeof defaults {
  if (!raw) return { ...defaults, records: { ...defaults.records }, discovered: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<typeof defaults> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...defaults, records: { ...defaults.records }, discovered: [] };
    }
    const validModes: MatchMode[] = ['survival', 'classic', 'training', 'endless'];
    const validSpecies = new Set(Object.keys(bestiary) as Species[]);
    const records = { ...defaults.records };
    if (parsed.records && typeof parsed.records === 'object') {
      for (const m of validModes) {
        const val = parsed.records[m];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) records[m] = val;
      }
    }
    return {
      mode: validModes.includes(parsed.mode as MatchMode) ? (parsed.mode as MatchMode) : defaults.mode,
      controlMode: parsed.controlMode === 'desktop' ? 'desktop' : 'ar',
      useCameraInDesktop: Boolean(parsed.useCameraInDesktop),
      aimAssist: Boolean(parsed.aimAssist),
      // 仅允许手动开火，忽略旧存档中的自动射击设置。
      autoFire: false,
      records,
      longest: typeof parsed.longest === 'number' && Number.isFinite(parsed.longest) && parsed.longest >= 0 ? parsed.longest : 0,
      discovered: Array.isArray(parsed.discovered)
        ? parsed.discovered.filter((s): s is Species => validSpecies.has(s as Species))
        : [],
      gold: Boolean(parsed.gold),
      violet: Boolean(parsed.violet),
    };
  } catch {
    return { ...defaults, records: { ...defaults.records }, discovered: [] };
  }
}

const profile: typeof defaults = parseProfile(readStorage(saveKey));

// 强化、护盾和战绩只属于当前对局。选择时创建新层数对象，不修改初始值。
const initialCombat = {
  levels: emptyLevels,
  choices: [] as Upgrade[],
  shieldActive: false,
  // 无尽模式的拾取增益在新局统一重置。
  barriers: 0,
  attackBonus: 0,
  pelletsPerShot: 1,
  burstSeconds: 0,
  pickupMessage: '',
  pulseCharge: 0,
  pulseAt: 0,
  combo: 0,
  comboRemaining: 0,
  bestCombo: 0,
  crits: 0,
  score: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,
};

interface GameStore extends Readonly<typeof initialCombat>, Readonly<typeof defaults> {
  boss: BossStatus | null;
  phase: GamePhase;
  showDebugPanel: boolean;
  debugNoReload: boolean;


  // Permissions & errors
  cameraPermission: PermissionStatus;
  orientationPermission: PermissionStatus;
  cameraActive: boolean;
  cameraError: string | null;
  orientationError: string | null;

  // Player & combat HUD
  health: number;
  maxHealth: number;
  timeRemaining: number;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadProgress: number;

  // Visual feedback
  hitMarkerAt: number;
  hitMarker: 'hit' | 'crit' | 'kill';
  damageFlashAt: number;
  damageFlashEnhanced: boolean;
  screenShakeAt: number;
  screenShakeKind: 'kill' | 'damage';
  screenShakeSeq: number;
  recalibratedAt: number;
  damageNumbers: DamageNumberItem[];

  // Spatial awareness
  radarBlips: RadarBlip[];
  edgeIndicators: EdgeIndicator[];

  // Telemetry
  telemetry: DebugTelemetry;

  // Actions
  setPhase: (phase: GamePhase) => void;
  setControlMode: (mode: ControlMode) => void;
  setUseCameraInDesktop: (useCamera: boolean) => void;
  setShowDebugPanel: (show: boolean) => void;
  setAimAssist: (enabled: boolean) => void;
  setDebugNoReload: (enabled: boolean) => void;
  setCameraStatus: (status: PermissionStatus, active: boolean, error?: string | null) => void;
  setOrientationStatus: (status: PermissionStatus, error?: string | null) => void;

  resetMatch: () => void;
  updateHudMetrics: (partial: {
    boss?: BossStatus;
    health?: number;
    timeRemaining?: number;
    ammo?: number;
    isReloading?: boolean;
    reloadProgress?: number;
  }) => void;
  triggerHitMarker: (isKill: boolean, isCrit: boolean) => void;
  triggerDamageFlash: (enhanced?: boolean) => void;
  triggerScreenShake: (kind: 'kill' | 'damage') => void;
  triggerRecalibrated: () => void;
  pushDamageNumber: (item: Omit<DamageNumberItem, 'id' | 'createdAt'>) => void;
  pruneDamageNumbers: (now: number) => void;
  updateSpatialAwareness: (blips: RadarBlip[], indicators: EdgeIndicator[]) => void;
  updateTelemetry: (telemetry: DebugTelemetry) => void;
  getFinalStats: () => GameStats;
}

let damageNumberSeq = 1;

const defaultTelemetry: DebugTelemetry = {
  fps: 60,
  enemyCount: 0,
  yawDeg: 0,
  pitchDeg: 0,
  rollDeg: 0,
  quality: 'high' as QualityLevel,
  orientation: {
    alpha: null,
    beta: null,
    gamma: null,
    absolute: false,
    screenAngle: 0,
    hasSignal: false,
  },
};

export const useGameStore = create<GameStore>((set, get) => ({
  ...profile,
  boss: null,
  phase: 'home',
  showDebugPanel: false,
  debugNoReload: false,

  cameraPermission: 'prompt',
  orientationPermission: 'prompt',
  cameraActive: false,
  cameraError: null,
  orientationError: null,

  health: MAX_HEALTH,
  maxHealth: MAX_HEALTH,
  timeRemaining: GAME_DURATION,
  ammo: MAGAZINE_SIZE,
  maxAmmo: MAGAZINE_SIZE,
  isReloading: false,
  reloadProgress: 0,
  ...initialCombat,

  hitMarkerAt: 0,
  hitMarker: 'hit',
  damageFlashAt: 0,
  damageFlashEnhanced: false,
  screenShakeAt: 0,
  screenShakeKind: 'kill',
  screenShakeSeq: 0,
  recalibratedAt: 0,
  damageNumbers: [],

  radarBlips: [],
  edgeIndicators: [],

  telemetry: defaultTelemetry,

  setPhase: (phase) => set({ phase }),
  setControlMode: (controlMode) => set({ controlMode }),
  setUseCameraInDesktop: (useCameraInDesktop) => set({ useCameraInDesktop }),
  setShowDebugPanel: (showDebugPanel) => set({ showDebugPanel }),
  setAimAssist: (aimAssist) => set({ aimAssist }),
  setDebugNoReload: (debugNoReload) => set({ debugNoReload }),

  setCameraStatus: (cameraPermission, cameraActive, error = null) =>
    set({ cameraPermission, cameraActive, cameraError: error }),

  setOrientationStatus: (orientationPermission, error = null) =>
    set({ orientationPermission, orientationError: error }),

  resetMatch: () =>
    set({
      health: MAX_HEALTH,
      maxHealth: MAX_HEALTH,
      timeRemaining: matchDuration(get()),
      boss: null,
      ammo: MAGAZINE_SIZE,
      maxAmmo: MAGAZINE_SIZE,
      isReloading: false,
      reloadProgress: 0,
      ...initialCombat,
      hitMarkerAt: 0,
      hitMarker: 'hit',
      damageFlashAt: 0,
      damageFlashEnhanced: false,
      screenShakeAt: 0,
      screenShakeKind: 'kill',
      screenShakeSeq: 0,
      recalibratedAt: 0,
      damageNumbers: [],
      radarBlips: [],
      edgeIndicators: [],
    }),

  updateHudMetrics: (partial) => set(partial),

  // 暴击击杀时保留红色击杀标记，金色飘字仍显示暴击。
  triggerHitMarker: (isKill, isCrit) =>
    set({ hitMarkerAt: performance.now(), hitMarker: isKill ? 'kill' : isCrit ? 'crit' : 'hit' }),

  triggerDamageFlash: (enhanced = false) =>
    set({ damageFlashAt: performance.now(), damageFlashEnhanced: enhanced }),

  triggerScreenShake: (kind) =>
    set((state) => ({
      screenShakeAt: performance.now(),
      screenShakeKind: kind,
      screenShakeSeq: state.screenShakeSeq + 1,
    })),

  triggerRecalibrated: () => set({ recalibratedAt: performance.now() }),

  pushDamageNumber: (item) =>
    set((state) => {
      const now = performance.now();
      const next: DamageNumberItem = {
        ...item,
        id: damageNumberSeq++,
        createdAt: now,
      };
      const filtered = state.damageNumbers.filter((d) => now - d.createdAt < 750);
      return { damageNumbers: [...filtered.slice(-11), next] };
    }),

  pruneDamageNumbers: (now) =>
    set((state) => {
      const filtered = state.damageNumbers.filter((d) => now - d.createdAt < 750);
      if (filtered.length === state.damageNumbers.length) return state;
      return { damageNumbers: filtered };
    }),

  updateSpatialAwareness: (radarBlips, edgeIndicators) =>
    set({ radarBlips, edgeIndicators }),

  updateTelemetry: (telemetry) => set({ telemetry }),

  getFinalStats: () => {
    const s = get();
    return {
      survivalTime: s.mode === 'endless' ? s.timeRemaining : Math.max(0, Math.min(matchDuration(s), matchDuration(s) - s.timeRemaining)),
      kills: s.kills,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      crits: s.crits,
      bestCombo: s.bestCombo,
      score: s.score,
    };
  },
}));

// HUD 每帧更新，只有存档字段发生变化才写入浏览器。
const keys = Object.keys(defaults) as (keyof typeof defaults)[];
useGameStore.subscribe((state, previous) => {
  if (keys.some(key => state[key] !== previous[key])) {
    writeStorage(saveKey, JSON.stringify(Object.fromEntries(keys.map(key => [key, state[key]]))));
  }
});

/** 首次击杀和首次击败领主分别永久解锁金色、紫色枪身。 */
export function discover(species: Species) {
  const state = useGameStore.getState();
  if (state.discovered.includes(species)) return;
  useGameStore.setState({
    discovered: [...state.discovered, species],
    gold: true,
    violet: state.violet || species === 'lord',
  });
}
