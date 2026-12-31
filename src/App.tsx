import React, { useEffect, useRef, useState } from 'react';
import { BestiaryModal } from './components/BestiaryModal';
import { DebugPanel } from './components/DebugPanel';
import { HomeScreen } from './components/HomeScreen';
import { HUD } from './components/HUD';
import { PauseModal } from './components/PauseModal';
import { ResultScreen } from './components/ResultScreen';
import { UpgradeModal } from './components/UpgradeModal';
import { GameEngine } from './engine/GameEngine';
import { useGameStore } from './state/GameState';
import type { ControlMode } from './types/game';

const IS_DEV = import.meta.env.DEV;

export const App: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const cameraActive = useGameStore((s) => s.cameraActive);
  const showDebugPanel = useGameStore((s) => s.showDebugPanel);
  const setShowDebugPanel = useGameStore((s) => s.setShowDebugPanel);
  const controlMode = useGameStore((s) => s.controlMode);
  // 阵亡结算沿用褪色背景，避免突然恢复彩色。
  const deathScene = useGameStore(s => s.phase === 'dying' || (s.phase === 'defeat' && s.health === 0));
  const pulseActive = useGameStore((s) => s.pulseAt > 0 && s.phase === 'playing');
  const screenShakeSeq = useGameStore((s) => s.screenShakeSeq);
  const screenShakeKind = useGameStore((s) => s.screenShakeKind);
  const screenShakeAt = useGameStore((s) => s.screenShakeAt);
  const [showBestiary, setShowBestiary] = useState(false);
  const [viewportShakeClass, setViewportShakeClass] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  useEffect(() => {
    if (phase !== 'paused') {
      setShowBestiary(false);
    }
  }, [phase]);

  // 无硬件震动设备降级：通过交替关键帧名对整个视口触发微震动，避免重挂载摄像头与画布。
  useEffect(() => {
    if ((phase !== 'playing' && phase !== 'dying') || !screenShakeSeq || !screenShakeAt) {
      setViewportShakeClass('');
      return;
    }
    const duration = screenShakeKind === 'damage' ? 260 : 140;
    const remaining = duration - (performance.now() - screenShakeAt);
    if (remaining <= 0) {
      setViewportShakeClass('');
      return;
    }
    const parity = screenShakeSeq % 2 === 0 ? 'a' : 'b';
    setViewportShakeClass(`shake-${screenShakeKind}-${parity}`);
    const timer = window.setTimeout(() => setViewportShakeClass(''), remaining);
    return () => window.clearTimeout(timer);
  }, [phase, screenShakeSeq, screenShakeKind, screenShakeAt]);

  // Initialize GameEngine once and dispose cleanly on unmount
  useEffect(() => {
    const engine = new GameEngine();
    engineRef.current = engine;

    if (canvasHostRef.current) {
      engine.mount(canvasHostRef.current, videoRef.current);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Desktop keyboard shortcuts (R = reload, Esc = pause, C = recalibrate, D = debug)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const currentPhase = useGameStore.getState().phase;

      // 选卡时仅接受数字快捷键，阻止长按键跨阶段触发操作。
      if (currentPhase === 'upgrading') {
        if (!e.repeat && /^[123]$/.test(e.key)) {
          engine.chooseUpgrade(useGameStore.getState().choices[Number(e.key) - 1]);
        }
        return;
      }
      if (e.code === 'KeyQ' && !e.repeat) {
        engine.releasePulse();
      } else if (e.key === 'r' || e.key === 'R') {
        if (currentPhase === 'playing') engine.triggerReload();
      } else if (e.key === 'Escape') {
        if (currentPhase === 'playing') engine.pause();
        else if (currentPhase === 'paused') engine.resume();
      } else if (e.key === 'c' || e.key === 'C') {
        if (currentPhase === 'playing') engine.recalibrate();
      } else if (IS_DEV && (e.key === 'd' || e.key === 'D')) {
        if (currentPhase !== 'home') {
          setShowDebugPanel(!useGameStore.getState().showDebugPanel);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setShowDebugPanel]);

  /** 首页在权限与模型准备完成前保持加载状态。 */
  const handleStart = async (mode: ControlMode, useCameraInDesktop: boolean) => {
    await engineRef.current?.requestPermissionsAndStart(mode, useCameraInDesktop);
  };

  const handleCanvasClick = () => {
    // Allow clicking anywhere on canvas to fire in desktop mode (after non-drag click)
    if (controlMode === 'desktop' && phase === 'playing') {
      engineRef.current?.fireOnceFromDesktopClick();
    }
  };

  return (
    <div className="game-viewport">
      <div className={`game-viewport-stage ${viewportShakeClass} ${deathScene ? 'death-scene' : ''}`}>
        {/* Layer 1 (Bottom): Real Rear Camera Video Feed */}
        <video
          ref={videoRef}
          className={`camera-layer ${pulseActive ? 'pulse-impact' : ''} ${cameraActive && phase !== 'home' ? 'visible' : ''}`}
          playsInline
          muted
          autoPlay
        />

        {/* Layer 2 (Middle): Transparent Three.js 3D Overlay */}
        <div
          ref={canvasHostRef}
          className={`three-layer ${pulseActive ? 'pulse-impact' : ''} ${phase === 'home' ? 'hidden' : ''}`}
          onClick={handleCanvasClick}
        />

        {/* Layer 3 (Top): Sci-Fi HUD & Screens */}
        <div className="ui-layer">
        {phase === 'home' && <HomeScreen onStart={handleStart} />}

        {(phase === 'playing' || phase === 'dying') && (
          <HUD
            onFireStart={() => engineRef.current?.setTriggerHeld(true)}
            onFireEnd={() => engineRef.current?.setTriggerHeld(false)}
            onReload={() => engineRef.current?.triggerReload()}
            onPulse={() => engineRef.current?.releasePulse()}
            onPause={() => {
              setShowBestiary(false);
              engineRef.current?.pause();
            }}
            onRecalibrate={() => engineRef.current?.recalibrate()}
            onOpenBestiary={() => {
              setShowBestiary(true);
              engineRef.current?.pause();
            }}
            onToggleDebug={IS_DEV ? () => setShowDebugPanel(!showDebugPanel) : undefined}
          />
        )}

        {/* 心电轨迹随两次心跳展开，归零后显示生命状态。 */}
        {deathScene && (
          <div className="death-overlay">
            <div className="death-signal">
              <svg viewBox="0 0 300 64" aria-hidden="true">
                <path d="M0 34 H26 l6 -7 6 12 7 -33 8 51 6 -23 H108 l6 -5 6 9 7 -23 8 33 6 -14 H300" />
              </svg>
              <div>生命体征消失<small>VITAL SIGNS LOST</small></div>
            </div>
          </div>
        )}

        {phase === 'upgrading' && (
          <UpgradeModal onChoose={key => engineRef.current?.chooseUpgrade(key)} />
        )}

        {phase === 'paused' && showBestiary && (
          <BestiaryModal
            onClose={() => {
              setShowBestiary(false);
              engineRef.current?.resume();
            }}
          />
        )}

        {phase === 'paused' && !showBestiary && (
          <PauseModal
            onResume={() => engineRef.current?.resume()}
            onRecalibrate={() => engineRef.current?.recalibrate()}
            onRestart={() => engineRef.current?.startNewMatch()}
            onReturnHome={() => engineRef.current?.returnToHome()}
          />
        )}

        {(phase === 'victory' || phase === 'defeat') && (
          <ResultScreen
            victory={phase === 'victory'}
            onRestart={() => engineRef.current?.startNewMatch()}
            onReturnHome={() => engineRef.current?.returnToHome()}
          />
        )}

        {IS_DEV && showDebugPanel && phase !== 'home' && phase !== 'upgrading' && (
          <DebugPanel
            onClose={() => setShowDebugPanel(false)}
            onChangeMode={(mode) => engineRef.current?.setControlModeLive(mode)}
            onToggleCamera={(enable) => engineRef.current?.toggleDesktopCamera(enable)}
            onToggleNoReload={(enable) => engineRef.current?.setDebugNoReload(enable)}
            onRecalibrate={() => engineRef.current?.recalibrate()}
          />
        )}
        </div>
      </div>
    </div>
  );
};

export default App;
