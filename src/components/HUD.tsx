import { endlessWave } from '../state/GameState';
import { CLASSIC_DURATION, waveAt } from '../engine/Waves';
import { COMBO_SECONDS, comboMultiplier, PULSE_COST } from '../engine/Progression';
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../state/GameState';

interface HUDProps {
  onFireStart: () => void;
  onFireEnd: () => void;
  onReload: () => void;
  onPulse: () => void;
  onPause: () => void;
  onRecalibrate: () => void;
  onOpenBestiary: () => void;
  onToggleDebug?: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  onFireStart,
  onFireEnd,
  onReload,
  onPulse,
  onPause,
  onRecalibrate,
  onOpenBestiary,
  onToggleDebug,
}) => {
  const classic = useGameStore((s) => s.mode === 'classic');
  const boss = useGameStore((s) => s.boss);
  const health = useGameStore((s) => s.health);
  const maxHealth = useGameStore((s) => s.maxHealth);
  const timeRemaining = useGameStore((s) => s.timeRemaining);
  const ammo = useGameStore((s) => s.ammo);
  const maxAmmo = useGameStore((s) => s.maxAmmo);
  const isReloading = useGameStore((s) => s.isReloading);
  const reloadProgress = useGameStore((s) => s.reloadProgress);
  const score = useGameStore((s) => s.score);
  const kills = useGameStore((s) => s.kills);
  const combo = useGameStore(s => s.combo);
  const comboRemaining = useGameStore(s => s.comboRemaining);
  const shieldActive = useGameStore(s => s.shieldActive);
  const pulseCharge = useGameStore(s => s.pulseCharge);
  const pulseAt = useGameStore(s => s.pulseAt);
  const targetMode = useGameStore(s => s.mode === 'training');
  const endless = useGameStore(s => s.mode === 'endless');
  const charged = pulseCharge === PULSE_COST;
  const radarBlips = useGameStore((s) => s.radarBlips);
  const edgeIndicators = useGameStore((s) => s.edgeIndicators);
  const damageNumbers = useGameStore((s) => s.damageNumbers);
  const hitMarkerAt = useGameStore((s) => s.hitMarkerAt);
  const hitMarker = useGameStore((s) => s.hitMarker);
  const damageFlashAt = useGameStore((s) => s.damageFlashAt);
  const damageFlashEnhanced = useGameStore((s) => s.damageFlashEnhanced);
  const screenShakeAt = useGameStore((s) => s.screenShakeAt);
  const screenShakeKind = useGameStore((s) => s.screenShakeKind);
  const screenShakeSeq = useGameStore((s) => s.screenShakeSeq);
  const recalibratedAt = useGameStore((s) => s.recalibratedAt);
  const controlMode = useGameStore((s) => s.controlMode);
  // 临时火力与调试免换弹共用弹药显示，倒计时只属于拾取效果。
  const burstSeconds = useGameStore(s => s.burstSeconds);
  const unlimitedAmmo = useGameStore(s => s.debugNoReload) || burstSeconds > 0;
  const barriers = useGameStore(s => s.barriers);
  const attackStacks = useGameStore(s => s.attackStacks);
  const spreadStacks = useGameStore(s => s.spreadStacks);
  const pickupMessage = useGameStore(s => s.pickupMessage);
  const aimAssist = useGameStore((s) => s.aimAssist);
  const cameraError = useGameStore((s) => s.cameraError);
  const orientationError = useGameStore((s) => s.orientationError);

  const [showHitMarker, setShowHitMarker] = useState(false);
  const [showDamageFlash, setShowDamageFlash] = useState(false);
  const [showKillFeedback, setShowKillFeedback] = useState(false);
  const [showCalibToast, setShowCalibToast] = useState(false);

  useEffect(() => {
    // 暂停会卸载 HUD，恢复时跳过已经过期的命中动画。
    const remaining = 140 - (performance.now() - hitMarkerAt);
    if (!hitMarkerAt || remaining <= 0) return;
    setShowHitMarker(true);
    const t = window.setTimeout(() => setShowHitMarker(false), remaining);
    return () => window.clearTimeout(t);
  }, [hitMarkerAt]);

  useEffect(() => {
    // 选卡和暂停结束后不重播已经过期的受击及校准提示。
    const duration = damageFlashEnhanced ? 320 : 260;
    const remaining = duration - (performance.now() - damageFlashAt);
    if (!damageFlashAt || remaining <= 0) return;
    setShowDamageFlash(true);
    const t = window.setTimeout(() => setShowDamageFlash(false), remaining);
    return () => window.clearTimeout(t);
  }, [damageFlashAt, damageFlashEnhanced]);

  useEffect(() => {
    if (screenShakeKind !== 'kill' || !screenShakeAt || !screenShakeSeq) return;
    const remaining = 240 - (performance.now() - screenShakeAt);
    if (remaining <= 0) return;
    setShowKillFeedback(true);
    const t = window.setTimeout(() => setShowKillFeedback(false), remaining);
    return () => window.clearTimeout(t);
  }, [screenShakeAt, screenShakeKind, screenShakeSeq]);

  useEffect(() => {
    const remaining = 1400 - (performance.now() - recalibratedAt);
    if (!recalibratedAt || remaining <= 0) return;
    setShowCalibToast(true);
    const t = window.setTimeout(() => setShowCalibToast(false), remaining);
    return () => window.clearTimeout(t);
  }, [recalibratedAt]);

  const healthPct = Math.max(0, Math.min(100, (health / maxHealth) * 100));
  const ammoPct = Math.max(0, Math.min(100, (ammo / maxAmmo) * 100));
  const seconds = endless ? Math.floor(timeRemaining) : Math.ceil(timeRemaining);
  const timerFormatted = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const wave = classic ? waveAt(CLASSIC_DURATION - seconds) : null;
  const isLowHealth = healthPct <= 30;
  const isLowTime = !endless && seconds <= 10;
  // 弹药栏显示本局已开启的射击选项，换弹期间优先显示进度。
  const fireMode = aimAssist ? '辅助瞄准' : '霓虹脉冲';

  return (
    <div className="hud-root">
      {/* Screen-edge red damage flash */}
      <div className={`damage-vignette ${showDamageFlash ? 'active' : ''} ${damageFlashEnhanced ? 'enhanced' : ''}`} />
      {showKillFeedback && <div key={`kill-flash-${screenShakeSeq}`} className="kill-feedback-flash" />}
      {pulseAt > 0 && performance.now() - pulseAt < 1000 && (
        <div key={pulseAt} className="pulse-wave" aria-hidden="true">
          {/* 三道波前共用释放时间，动画在 CSS 中错峰扩散。 */}
          <i /><i /><i />
        </div>
      )}

      {/* 同方向只显示最紧急的威胁，红色双箭头代表即将攻击 */}
      <div className="edge-indicators-layer">
        {edgeIndicators.map((ind) => {
          const deg = (ind.angle * 180) / Math.PI;
          const radiusX = 43;
          const radiusY = 39;
          const left = 50 + Math.sin(ind.angle) * radiusX;
          const top = 50 - Math.cos(ind.angle) * radiusY;
          // 顶部箭头绕开波次条，横屏保留中心瞄准空间。
          const inset = boss ? 180 : classic ? 148 : 108;
          return (
            <div
              key={ind.id}
              className={`edge-indicator ${ind.urgent ? 'urgent' : ''}`}
              style={{
                left: `${left}%`,
                // 正后方箭头要避开底部射击键，横屏时限制预留高度。
                top: `clamp(min(37%, ${inset}px + var(--safe-top)), ${top}%, 100% - min(36%, 140px + var(--safe-bottom)))`,
                opacity: 0.3 + ind.intensity * 0.7,
                transform: `translate(-50%, -50%) rotate(${deg}deg) scale(${0.85 + ind.intensity * 0.4})`,
              }}
            >
              <div className="edge-arrow" />
            </div>
          );
        })}
      </div>

      {pickupMessage && <div className="pickup-notice">{pickupMessage}</div>}
      {/* Top HUD bar */}
      <div className="hud-top">
        {/* Top-left: Health */}
        <div className={`hud-panel health-panel ${isLowHealth ? 'danger' : ''}`}>
          <div className="hud-label">生命 HP {(shieldActive || barriers > 0) && <b className="shield-ready">盾 ×{barriers || 1}</b>}</div>
          <div className="health-value">{Math.ceil(health)}</div>
          <div className="bar-track">
            <div className="bar-fill health-fill" style={{ width: `${healthPct}%` }} />
          </div>
          {endless && (attackStacks > 0 || spreadStacks > 0) && (
            <div className="pickup-stats">
              {attackStacks > 0 && <span>攻击 +{attackStacks * 20}%</span>}
              {spreadStacks > 0 && <span>{1 + spreadStacks * 2} 发齐射</span>}
            </div>
          )}
          {combo > 0 && (
            <div className="combo-meter">
              {combo} 连杀 · ×{comboMultiplier(combo)}
              <i style={{ width: `${100 * comboRemaining / COMBO_SECONDS}%` }} />
            </div>
          )}
        </div>

        {/* Top-center: Survival Countdown */}
        <div className={`hud-timer ${isLowTime ? 'urgent' : ''}`}>
          <div className="timer-label">{endless ? `第 ${endlessWave(seconds)} 波` : targetMode ? '训练倒计时' : classic ? '经典倒计时' : '生存倒计时'}</div>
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
              title="怪物图鉴"
              aria-label="怪物图鉴"
              onClick={onOpenBestiary}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </button>
            <button
              type="button"
              className="icon-btn"
              title="重新校准视角 (C)"
              aria-label="重新校准视角"
              onClick={onRecalibrate}
            >
              ⌖
            </button>
            {onToggleDebug && (
              <button
                type="button"
                className="icon-btn"
                title="调试面板 (D)"
                aria-label="调试面板"
                onClick={onToggleDebug}
              >
                ⚙
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              title="暂停 (Esc)"
              aria-label="暂停"
              onClick={onPause}
            >
              ⏸
            </button>
          </div>
        </div>
      </div>

      {/* 同一列排布波次和权限提示，避免覆盖双核血量。 */}
      <div className="hud-messages">
        {boss ? (
          <div className="wave-banner boss-banner">
            <div className="boss-title">
              <strong>次元大眼领主</strong>
              <span>{boss.hint}</span>
            </div>
            <progress aria-label="领主生命" max={boss.max} value={boss.hp} />
            {(boss.left > 0 || boss.right > 0) && (
              <div className="core-status">
                <span>左核 {boss.left || '已破'}</span>
                <span>右核 {boss.right || '已破'}</span>
              </div>
            )}
          </div>
        ) : wave && (
          <div className={`wave-banner ${wave.id}`}>{wave.title}</div>
        )}
        {showCalibToast ? (
          <div className="hud-toast">视角已重新校准</div>
        ) : (cameraError || orientationError) && (
          <div className="hud-warning-strip">{orientationError || cameraError}</div>
        )}
      </div>

      {/* Floating damage numbers */}
      <div className="damage-numbers-layer">
        {damageNumbers.map((d) => (
          <div
            key={d.id}
            className={`damage-number ${d.shieldHit ? 'shield' : d.isCrit ? 'crit' : ''}`}
            style={{
              // 连发时在准星两侧交替飘字，给下一发留出瞄准区域。
              left: `calc(${d.x}% + ${d.id % 2 ? 52 : -52}px)`,
              top: `calc(${d.y}% - 30px)`,
            }}
          >
            {d.shieldHit === 'break' ? '破盾' : (
              <>{d.shieldHit && '盾 '}{d.value}{d.isCrit ? '!' : ''}</>
            )}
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
          <div key={hitMarkerAt} className={`hit-marker ${hitMarker}`}>
            <span className="hm-bar b1" />
            <span className="hm-bar b2" />
            <span className="hm-bar b3" />
            <span className="hm-bar b4" />
          </div>
        )}

        {showKillFeedback && (
          <div key={`kill-ring-${screenShakeSeq}`} className="kill-shockwave" />
        )}

        {isReloading && (
          <div className="crosshair-reload-label">
            充能中 {Math.round(reloadProgress * 100)}%
          </div>
        )}
      </div>

      {/* Bottom HUD controls */}
      <div className="hud-bottom">
        {/* 脉冲独立于射击与换弹，尚未充满时仅展示进度。 */}
        {!targetMode && (
          <button type="button" className="pulse-button" disabled={!charged} onClick={onPulse}
            title="释放 360° 脉冲，清除普通怪、击破护盾并重创精英和领主 (Q)">
            {/* 环形进度从顶部顺时针增长，仅重建闪电以重播获得能量的反馈。 */}
            <svg className="pulse-meter" viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="16" opacity=".24" />
              <circle cx="18" cy="18" r="16" pathLength="100" strokeDasharray="100"
                strokeDashoffset={100 * (1 - pulseCharge / PULSE_COST)} transform="rotate(-90 18 18)" />
              <path key={pulseCharge} className={pulseCharge > 0 ? 'pulse-gain' : undefined}
                d="M21 6 9 20h8l-2 10 12-15h-8z" />
            </svg>
            <span>
              {charged ? (controlMode === 'desktop' ? 'Q · 脉冲' : '脉冲就绪') : '脉冲充能'}
              <strong>{charged ? '点击释放' : `${pulseCharge}/${PULSE_COST}`}</strong>
            </span>
          </button>
        )}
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
              className={`radar-blip type-${b.type} ${b.urgent ? 'urgent' : ''}`}
              style={{
                left: `${50 + b.x * 46}%`,
                top: `${50 + b.y * 46}%`,
              }}
            />
          ))}
          <div className="radar-tag">360° RADAR</div>
        </div>

        {/* Bottom-center: Hero Fire Button */}
        <div className="fire-control-center">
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
            <span className="fire-btn-ring" />
            <span className="fire-btn-inner">射击</span>
          </button>
        </div>

        {/* Bottom-right: Integrated Weapon Status & Reload Dock */}
        <div
          className={`weapon-dock ${!unlimitedAmmo && ammo <= maxAmmo * 0.2 && !isReloading ? 'low-ammo' : ''} ${isReloading ? 'reloading' : ''}`}
        >
          <div className="weapon-status">
            <div className="ammo-nums">
              <span className={`ammo-current ${!unlimitedAmmo && ammo <= maxAmmo * 0.2 ? 'low' : ''}`}>
                {unlimitedAmmo ? '∞' : isReloading ? '--' : ammo}
              </span>
              {!unlimitedAmmo && (
                <>
                  <span className="ammo-sep">/</span>
                  <span className="ammo-max">{maxAmmo}</span>
                </>
              )}
            </div>
            <div className="bar-track ammo-track">
              <div
                className={`bar-fill ammo-fill ${isReloading ? 'reloading' : ''}`}
                style={{
                  width: `${unlimitedAmmo ? 100 : isReloading ? reloadProgress * 100 : ammoPct}%`,
                }}
              />
            </div>
            <div className="ammo-hint">
              {burstSeconds > 0 ? <b className="burst-time">无限火力 {burstSeconds}s</b> : unlimitedAmmo
                ? '无限弹药'
                : isReloading
                  ? `充能 ${Math.round(reloadProgress * 100)}%`
                  : fireMode}
            </div>
          </div>

          <button
            type="button"
            className={`reload-btn ${!unlimitedAmmo && !isReloading && ammo < maxAmmo ? 'ready' : ''}`}
            disabled={unlimitedAmmo || isReloading || ammo >= maxAmmo}
            onPointerDown={(e) => {
              e.stopPropagation();
              onReload();
            }}
          >
            <span className="reload-key">{controlMode === 'desktop' ? 'R' : '↻'}</span>
            <span className="reload-text">
              {unlimitedAmmo ? '免换弹' : isReloading ? '充能中' : '换弹'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
