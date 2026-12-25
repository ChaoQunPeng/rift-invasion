import React from 'react';
import { useGameStore } from '../state/GameState';
import type { ControlMode } from '../types/game';

interface DebugPanelProps {
  onClose: () => void;
  onChangeMode: (mode: ControlMode) => void;
  onToggleCamera: (enable: boolean) => void;
  onToggleNoReload: (enable: boolean) => void;
  onRecalibrate: () => void;
}

export const DebugPanel: React.FC<DebugPanelProps> = ({
  onClose,
  onChangeMode,
  onToggleCamera,
  onToggleNoReload,
  onRecalibrate,
}) => {
  const telemetry = useGameStore((s) => s.telemetry);
  const controlMode = useGameStore((s) => s.controlMode);
  const cameraPermission = useGameStore((s) => s.cameraPermission);
  const orientationPermission = useGameStore((s) => s.orientationPermission);
  const cameraActive = useGameStore((s) => s.cameraActive);
  const bugModel = useGameStore(s => s.bugModel);
  const refraction = useGameStore(s => s.refraction);
  const debugNoReload = useGameStore((s) => s.debugNoReload);

  // 折射依赖视频流，中途降画质后仍保留用户选择。
  const refractionStatus = !cameraActive ? '无摄像头' : telemetry.quality === 'low' ? '低画质停用' : '开启';
  const fmt = (v: number | null) => (v === null ? 'null' : `${v.toFixed(1)}°`);

  return (
    <div className="debug-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="debug-header">
        <span>DEV TELEMETRY</span>
        <button type="button" className="debug-close" onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="debug-rows">
        <div>
          FPS: <strong>{telemetry.fps}</strong> ({telemetry.quality.toUpperCase()})
        </div>
        <div>异虫模型 · {bugModel}</div>
        <div>
          存活怪物: <strong>{telemetry.enemyCount}</strong>
        </div>
        <div>
          摄像机朝向: Y <strong>{telemetry.yawDeg}°</strong> / P{' '}
          <strong>{telemetry.pitchDeg}°</strong> / R <strong>{telemetry.rollDeg}°</strong>
        </div>
        <div>
          传感器原始: α {fmt(telemetry.orientation.alpha)} · β{' '}
          {fmt(telemetry.orientation.beta)} · γ {fmt(telemetry.orientation.gamma)}
        </div>
        <div>
          屏幕角度: {telemetry.orientation.screenAngle}° · 信号:{' '}
          <strong>{telemetry.orientation.hasSignal ? 'LIVE' : 'NONE'}</strong>
        </div>
        <div>
          权限: CAM={cameraPermission} ({cameraActive ? 'ON' : 'OFF'}) | ORI=
          {orientationPermission}
        </div>
      </div>

      <div className="debug-controls">
        <button
          type="button"
          className="debug-btn"
          onClick={() => onChangeMode(controlMode === 'ar' ? 'desktop' : 'ar')}
        >
          模式：{controlMode === 'ar' ? 'AR 体感' : '桌面鼠标'}
        </button>
        <button
          type="button"
          className="debug-btn"
          onClick={() => onToggleCamera(!cameraActive)}
        >
          摄像头：{cameraActive ? '开' : '关'}
        </button>
        <button
          type="button"
          className={`debug-btn ${debugNoReload ? 'active' : ''}`}
          onClick={() => onToggleNoReload(!debugNoReload)}
        >
          无需换弹：{debugNoReload ? '开' : '关'}
        </button>
        <button
          type="button"
          className={`debug-btn debug-btn-wide ${refraction ? 'active' : ''}`}
          aria-pressed={refraction}
          onClick={() => useGameStore.setState({ refraction: !refraction })}
        >
          折射实验 · {refraction ? refractionStatus : '关闭'}
        </button>
        <button type="button" className="debug-btn debug-btn-wide" onClick={onRecalibrate}>
          重新校准
        </button>
      </div>
    </div>
  );
};
