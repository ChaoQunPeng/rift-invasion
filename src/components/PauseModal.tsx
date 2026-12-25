import React from 'react';
import { useGameStore } from '../state/GameState';
import { Loadout } from './UpgradeModal';

interface PauseModalProps {
  onResume: () => void;
  onRecalibrate: () => void;
  onRestart: () => void;
  onReturnHome: () => void;
}

const IS_DEV = import.meta.env.DEV;

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRecalibrate,
  onRestart,
  onReturnHome,
}) => {
  const aimAssist = useGameStore((s) => s.aimAssist);
  const autoFire = useGameStore((s) => s.autoFire);
  const setAimAssist = useGameStore((s) => s.setAimAssist);
  const setAutoFire = useGameStore((s) => s.setAutoFire);
  const showDebugPanel = useGameStore((s) => s.showDebugPanel);
  const setShowDebugPanel = useGameStore((s) => s.setShowDebugPanel);

  return (
    <div className="modal-backdrop">
      <div className="modal-card pause-card">
        <div className="modal-tag">TACTICAL PAUSE</div>
        <h2 className="modal-title">战斗已暂停</h2>
        <Loadout />
        {/* 两个选项独立生效，自动射击不触发擦边修正。 */}
        <div className="shooting-options">
          <label>
            <span>辅助瞄准<small>手动射击时修正擦边弹</small></span>
            <input type="checkbox" checked={aimAssist} onChange={(e) => setAimAssist(e.target.checked)} />
          </label>
          <label>
            <span>自动射击<small>准星对准敌人时自动开火</small></span>
            <input type="checkbox" checked={autoFire} onChange={(e) => setAutoFire(e.target.checked)} />
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onResume}>
            继续战斗
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              onRecalibrate();
              onResume();
            }}
          >
            重新校准视角并继续
          </button>
          {IS_DEV && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowDebugPanel(!showDebugPanel)}
            >
              {showDebugPanel ? '隐藏调试面板' : '显示调试面板'}
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onRestart}>
            重新开始本局
          </button>
          <button type="button" className="btn-ghost" onClick={onReturnHome}>
            返回首页（释放摄像头）
          </button>
        </div>
      </div>
    </div>
  );
};
