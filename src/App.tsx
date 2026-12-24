import React, { useEffect, useRef } from 'react';
import { DebugPanel } from './components/DebugPanel';
import { HomeScreen } from './components/HomeScreen';
import { HUD } from './components/HUD';
import { PauseModal } from './components/PauseModal';
import { ResultScreen } from './components/ResultScreen';
import { GameEngine } from './engine/GameEngine';
import { useGameStore } from './state/GameState';
import type { ControlMode } from './types/game';

export const App: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const cameraActive = useGameStore((s) => s.cameraActive);
  const showDebugPanel = useGameStore((s) => s.showDebugPanel);
  const setShowDebugPanel = useGameStore((s) => s.setShowDebugPanel);
  const controlMode = useGameStore((s) => s.controlMode);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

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

      if (e.key === 'r' || e.key === 'R') {
        if (currentPhase === 'playing') engine.triggerReload();
      } else if (e.key === 'Escape') {
        if (currentPhase === 'playing') engine.pause();
        else if (currentPhase === 'paused') engine.resume();
      } else if (e.key === 'c' || e.key === 'C') {
        if (currentPhase === 'playing') engine.recalibrate();
      } else if (e.key === 'd' || e.key === 'D') {
        if (currentPhase !== 'home') {
          setShowDebugPanel(!useGameStore.getState().showDebugPanel);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setShowDebugPanel]);

  const handleStart = (mode: ControlMode, useCameraInDesktop: boolean) => {
    engineRef.current?.requestPermissionsAndStart(mode, useCameraInDesktop);
  };

  const handleCanvasClick = () => {
    // Allow clicking anywhere on canvas to fire in desktop mode (after non-drag click)
    if (controlMode === 'desktop' && phase === 'playing') {
      engineRef.current?.fireOnceFromDesktopClick();
    }
  };

  return (
    <div className="game-viewport">
      {/* Layer 1 (Bottom): Real Rear Camera Video Feed */}
      <video
        ref={videoRef}
        className={`camera-layer ${cameraActive && phase !== 'home' ? 'visible' : ''}`}
        playsInline
        muted
        autoPlay
      />

      {/* Layer 2 (Middle): Transparent Three.js 3D Overlay */}
      <div
        ref={canvasHostRef}
        className={`three-layer ${phase === 'home' ? 'hidden' : ''}`}
        onClick={handleCanvasClick}
      />

      {/* Layer 3 (Top): Sci-Fi HUD & Screens */}
      <div className="ui-layer">
        {phase === 'home' && <HomeScreen onStart={handleStart} />}

        {phase === 'playing' && (
          <HUD
            onFireStart={() => engineRef.current?.setTriggerHeld(true)}
            onFireEnd={() => engineRef.current?.setTriggerHeld(false)}
            onReload={() => engineRef.current?.triggerReload()}
            onPause={() => engineRef.current?.pause()}
            onRecalibrate={() => engineRef.current?.recalibrate()}
            onToggleDebug={() => setShowDebugPanel(!showDebugPanel)}
          />
        )}

        {phase === 'paused' && (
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

        {showDebugPanel && phase !== 'home' && (
          <DebugPanel
            onClose={() => setShowDebugPanel(false)}
            onChangeMode={(mode) => engineRef.current?.setControlModeLive(mode)}
            onToggleCamera={(enable) => engineRef.current?.toggleDesktopCamera(enable)}
            onToggleTargetMode={(enable) => engineRef.current?.setDebugTargetMode(enable)}
            onRecalibrate={() => engineRef.current?.recalibrate()}
          />
        )}
      </div>
    </div>
  );
};

export default App;
