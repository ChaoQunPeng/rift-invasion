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

interface GameStore {
  phase: GamePhase;
  controlMode: ControlMode;
  useCameraInDesktop: boolean;
  showDebugPanel: boolean;
  debugTargetMode: boolean;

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
  score: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;

  // Visual feedback
  hitMarkerAt: number;
  hitMarkerKill: boolean;
  damageFlashAt: number;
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
  setDebugTargetMode: (enabled: boolean) => void;
  setCameraStatus: (status: PermissionStatus, active: boolean, error?: string | null) => void;
  setOrientationStatus: (status: PermissionStatus, error?: string | null) => void;

  resetMatch: () => void;
  updateHudMetrics: (partial: {
    health?: number;
    timeRemaining?: number;
    ammo?: number;
    isReloading?: boolean;
    reloadProgress?: number;
    score?: number;
    kills?: number;
    shotsFired?: number;
    shotsHit?: number;
  }) => void;
  triggerHitMarker: (isKill: boolean) => void;
  triggerDamageFlash: () => void;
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
  phase: 'home',
  controlMode: 'ar',
  useCameraInDesktop: false,
  showDebugPanel: false,
  debugTargetMode: false,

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
  score: 0,
  kills: 0,
  shotsFired: 0,
  shotsHit: 0,

  hitMarkerAt: 0,
  hitMarkerKill: false,
  damageFlashAt: 0,
  recalibratedAt: 0,
  damageNumbers: [],

  radarBlips: [],
  edgeIndicators: [],

  telemetry: defaultTelemetry,

  setPhase: (phase) => set({ phase }),
  setControlMode: (controlMode) => set({ controlMode }),
  setUseCameraInDesktop: (useCameraInDesktop) => set({ useCameraInDesktop }),
  setShowDebugPanel: (showDebugPanel) => set({ showDebugPanel }),
  setDebugTargetMode: (debugTargetMode) => set({ debugTargetMode }),

  setCameraStatus: (cameraPermission, cameraActive, error = null) =>
    set({ cameraPermission, cameraActive, cameraError: error }),

  setOrientationStatus: (orientationPermission, error = null) =>
    set({ orientationPermission, orientationError: error }),

  resetMatch: () =>
    set({
      health: MAX_HEALTH,
      maxHealth: MAX_HEALTH,
      timeRemaining: GAME_DURATION,
      ammo: MAGAZINE_SIZE,
      maxAmmo: MAGAZINE_SIZE,
      isReloading: false,
      reloadProgress: 0,
      score: 0,
      kills: 0,
      shotsFired: 0,
      shotsHit: 0,
      hitMarkerAt: 0,
      hitMarkerKill: false,
      damageFlashAt: 0,
      damageNumbers: [],
      radarBlips: [],
      edgeIndicators: [],
    }),

  updateHudMetrics: (partial) => set(partial),

  triggerHitMarker: (isKill) =>
    set({ hitMarkerAt: performance.now(), hitMarkerKill: isKill }),

  triggerDamageFlash: () => set({ damageFlashAt: performance.now() }),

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
      survivalTime: Math.max(0, Math.min(GAME_DURATION, GAME_DURATION - s.timeRemaining)),
      kills: s.kills,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      score: s.score,
    };
  },
}));
