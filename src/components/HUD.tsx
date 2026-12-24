import React, { useEffect, useState } from 'react';
import { useGameStore } from '../state/GameState';

interface HUDProps {
  onFireStart: () => void;
  onFireEnd: () => void;
  onReload: () => void;
  onPause: () => void;
  onRecalibrate: () => void;
  onToggleDebug: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  onFireStart,
  onFireEnd,
  onReload,
  onPause,
  onRecalibrate,
  onToggleDebug,
}) => {
  const health = useGameStore((s) => s.health);
  const maxHealth = useGameStore((s) => s.maxHealth);
  const timeRemaining = useGameStore((s) => s.timeRemaining);
  const ammo = useGameStore((s) => s.ammo);
  const maxAmmo = useGameStore((s) => s.maxAmmo);
  const isReloading = useGameStore((s) => s.isReloading);
  const reloadProgress = useGameStore((s) => s.reloadProgress);
  const score = useGameStore((s) => s.score);
  const kills = useGameStore((s) => s.kills);
  const radarBlips = useGameStore((s) => s.radarBlips);
  const edgeIndicators = useGameStore((s) => s.edgeIndicators);
  const damageNumbers = useGameStore((s) => s.damageNumbers);
  const hitMarkerAt = useGameStore((s) => s.hitMarkerAt);
  const hitMarkerKill = useGameStore((s) => s.hitMarkerKill);
  const damageFlashAt = useGameStore((s) => s.damageFlashAt);
  const recalibratedAt = useGameStore((s) => s.recalibratedAt);
  const controlMode = useGameStore((s) => s.controlMode);
  const cameraError = useGameStore((s) => s.cameraError);
  const orientationError = useGameStore((s) => s.orientationError);

  const [showHitMarker, setShowHitMarker] = useState(false);
  const [showDamageFlash, setShowDamageFlash] = useState(false);
  const [showCalibToast, setShowCalibToast] = useState(false);

  useEffect(() => {
    if (!hitMarkerAt) return;
    setShowHitMarker(true);
    const t = window.setTimeout(() => setShowHitMarker(false), 140);
    return () => window.clearTimeout(t);
  }, [hitMarkerAt]);

  useEffect(() => {
    if (!damageFlashAt) return;
    setShowDamageFlash(true);
    const t = window.setTimeout(() => setShowDamageFlash(false), 260);
    return () => window.clearTimeout(t);
  }, [damageFlashAt]);

  useEffect(() => {
    if (!recalibratedAt) return;
    setShowCalibToast(true);
    const t = window.setTimeout(() => setShowCalibToast(false), 1400);
    return () => window.clearTimeout(t);
  }, [recalibratedAt]);

  const healthPct = Math.max(0, Math.min(100, (health / maxHealth) * 100));
  const ammoPct = Math.max(0, Math.min(100, (ammo / maxAmmo) * 100));
  const seconds = Math.ceil(timeRemaining);
  const timerFormatted = `00:${String(seconds).padStart(2, '0')}`;
  const isLowHealth = healthPct <= 30;
  const isLowTime = seconds <= 10;

  return (
    <div className="hud-root">
      {/* Screen-edge red damage flash */}
      <div className={`damage-vignette ${showDamageFlash ? 'active' : ''}`} />

      {/* Off-screen directional red danger indicators */}
      <div className="edge-indicators-layer">
        {edgeIndicators.map((ind) => {
          const deg = (ind.angle * 180) / Math.PI;
          const radiusX = 43;
          const radiusY = 39;
          const left = 50 + Math.sin(ind.angle) * radiusX;
          const top = 50 - Math.cos(ind.angle) * radiusY;
          return (
            <div
              key={ind.id}
              className="edge-indicator"
              style={{
                left: `${left}%`,
                top: `${top}%`,
                opacity: 0.3 + ind.intensity * 0.7,
                transform: `translate(-50%, -50%) rotate(${deg}deg) scale(${0.85 + ind.intensity * 0.4})`,
              }}
            >
              <div className="edge-arrow" />
            </div>
          );
        })}
      </div>

      {/* Top HUD bar */}
      <div className="hud-top">
        {/* Top-left: Health */}
        <div className={`hud-panel health-panel ${isLowHealth ? 'danger' : ''}`}>
          <div className="hud-label">护盾生命 HP</div>
          <div className="health-value">{Math.ceil(health)}</div>
          <div className="bar-track">
            <div className="bar-fill health-fill" style={{ width: `${healthPct}%` }} />
          </div>
        </div>

        {/* Top-center: Survival Countdown */}
        <div className={`hud-timer ${isLowTime ? 'urgent' : ''}`}>
          <div className="timer-label">生存倒计时</div>
          <div className="timer-value">{timerFormatted}</div>
        </div>

        {/* Top-right: Kills, Score, and Quick Actions */}
        <div className="hud-top-right">
          <div className="hud-panel score-panel">
            <div className="stat-pair">
              <span className="hud-label">击杀</span>
              <span className="stat-num cyan">{kills}</span>
            </div>
            <div className="stat-pair">
              <span className="hud-label">得分</span>
              <span className="stat-num">{score}</span>
            </div>
          </div>

          <div className="hud-quick-actions">
            <button
              type="button"
              className="icon-btn"
              title="重新校准视角 (C)"
              onClick={onRecalibrate}
            >
              ⌖
            </button>
            <button
              type="button"
              className="icon-btn"
              title="调试面板 (D)"
              onClick={onToggleDebug}
            >
              ⚙
            </button>
            <button
              type="button"
              className="icon-btn"
              title="暂停 (Esc)"
              onClick={onPause}
            >
              ⏸
            </button>
          </div>
        </div>
      </div>

      {/* Warning banner if sensor/camera fallback active */}
      {(cameraError || orientationError) && (
        <div className="hud-warning-strip">
          {orientationError || cameraError}
        </div>
      )}

      {showCalibToast && <div className="hud-toast">视角已重新校准</div>}

      {/* Floating damage numbers */}
      <div className="damage-numbers-layer">
        {damageNumbers.map((d) => (
          <div
            key={d.id}
            className={`damage-number ${d.isCrit ? 'crit' : ''}`}
            style={{ left: `${d.x}%`, top: `${d.y}%` }}
          >
            {d.value}
            {d.isCrit ? '!' : ''}
          </div>
        ))}
      </div>

      {/* Center Dynamic Crosshair */}
      <div className={`crosshair ${isReloading ? 'reloading' : ''}`}>
        <div className="crosshair-ring" />
        <div className="crosshair-line top" />
        <div className="crosshair-line bottom" />
        <div className="crosshair-line left" />
        <div className="crosshair-line right" />
        <div className="crosshair-dot" />

        {showHitMarker && (
          <div className={`hit-marker ${hitMarkerKill ? 'kill' : ''}`}>
            <span className="hm-bar b1" />
            <span className="hm-bar b2" />
            <span className="hm-bar b3" />
            <span className="hm-bar b4" />
          </div>
        )}

        {isReloading && (
          <div className="crosshair-reload-label">
            充能中 {Math.round(reloadProgress * 100)}%
          </div>
        )}
      </div>

      {/* Bottom HUD controls */}
      <div className="hud-bottom">
        {/* Bottom-left: 360° Mini Radar */}
        <div className="radar-box">
          <div className="radar-fov-cone" />
          <div className="radar-ring r1" />
          <div className="radar-ring r2" />
          <div className="radar-cross-h" />
          <div className="radar-cross-v" />
          <div className="radar-player" />
          {radarBlips.map((b) => (
            <div
              key={b.id}
              className={`radar-blip type-${b.type} ${b.danger > 0.72 ? 'urgent' : ''}`}
              style={{
                left: `${50 + b.x * 46}%`,
                top: `${50 + b.y * 46}%`,
              }}
            />
          ))}
          <div className="radar-tag">360° RADAR</div>
        </div>

        {/* Bottom-center: Ammo Display */}
        <div className="ammo-panel">
          <div className="ammo-nums">
            <span className={`ammo-current ${ammo <= 6 ? 'low' : ''}`}>
              {isReloading ? '--' : ammo}
            </span>
            <span className="ammo-sep">/</span>
            <span className="ammo-max">{maxAmmo}</span>
          </div>
          <div className="bar-track ammo-track">
            <div
              className={`bar-fill ammo-fill ${isReloading ? 'reloading' : ''}`}
              style={{ width: `${isReloading ? reloadProgress * 100 : ammoPct}%` }}
            />
          </div>
          <div className="ammo-hint">
            {isReloading
              ? '能量弹匣充能中...'
              : controlMode === 'desktop'
                ? '拖动转向 · 点击射击 · R 换弹'
                : '能量脉冲步枪'}
          </div>
        </div>

        {/* Bottom-right: Reload & Fire Buttons */}
        <div className="combat-controls">
          <button
            type="button"
            className="reload-btn"
            disabled={isReloading || ammo >= maxAmmo}
            onPointerDown={(e) => {
              e.stopPropagation();
              onReload();
            }}
          >
            <span>R</span>
            <small>换弹</small>
          </button>

          <button
            type="button"
            className="fire-btn"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onFireStart();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onFireEnd();
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              onFireEnd();
            }}
            onLostPointerCapture={() => onFireEnd()}
          >
            <span className="fire-btn-inner">射击</span>
          </button>
        </div>
      </div>
    </div>
  );
};
