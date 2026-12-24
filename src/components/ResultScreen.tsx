import React from 'react';
import { useGameStore } from '../state/GameState';

interface ResultScreenProps {
  victory: boolean;
  onRestart: () => void;
  onReturnHome: () => void;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({
  victory,
  onRestart,
  onReturnHome,
}) => {
  const getFinalStats = useGameStore((s) => s.getFinalStats);
  const stats = getFinalStats();
  const accuracy =
    stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;

  return (
    <div className="modal-backdrop">
      <div className={`modal-card result-card ${victory ? 'victory' : 'defeat'}`}>
        <div className="modal-tag">
          {victory ? 'RIFT CONTAINED // MISSION COMPLETE' : 'CRITICAL FAILURE // BREACH'}
        </div>
        <h2 className="modal-title">{victory ? '成功守住空间防线！' : '防线失守'}</h2>

        <div className="result-grid">
          <div className="result-stat">
            <span className="result-label">生存时间</span>
            <span className="result-val">{stats.survivalTime.toFixed(1)}s</span>
          </div>
          <div className="result-stat">
            <span className="result-label">击杀数量</span>
            <span className="result-val cyan">{stats.kills}</span>
          </div>
          <div className="result-stat">
            <span className="result-label">射击次数</span>
            <span className="result-val">{stats.shotsFired}</span>
          </div>
          <div className="result-stat">
            <span className="result-label">命中率</span>
            <span className="result-val">{accuracy}%</span>
          </div>
        </div>

        <div className="result-score-box">
          <span className="result-label">最终战术得分</span>
          <span className="result-score">{stats.score}</span>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onRestart}>
            重新开始
          </button>
          <button type="button" className="btn-secondary" onClick={onReturnHome}>
            返回首页
          </button>
        </div>
      </div>
    </div>
  );
};
