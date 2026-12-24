import React from 'react';
import { useGameStore } from '../state/GameState';

interface PauseModalProps {
  onResume: () => void;
  onRecalibrate: () => void;
  onRestart: () => void;
  onReturnHome: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRecalibrate,
  onRestart,
  onReturnHome,
}) => {
  const showDebugPanel = useGameStore((s) => s.showDebugPanel);
  const setShowDebugPanel = useGameStore((s) => s.setShowDebugPanel);

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-tag">TACTICAL PAUSE</div>
        <h2 className="modal-title">战斗已暂停</h2>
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
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setShowDebugPanel(!showDebugPanel)}
          >
            {showDebugPanel ? '隐藏调试面板' : '显示调试面板'}
          </button>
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
