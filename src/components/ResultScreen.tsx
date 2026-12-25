import React from 'react';
import { useGameStore, endlessWave } from '../state/GameState';
import { rateMatch } from '../engine/Progression';
import { Loadout } from './UpgradeModal';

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
  const mode = useGameStore(s => s.mode);
  const classic = mode === 'classic';
  const training = mode === 'training';
  const record = useGameStore(s => s.records[s.mode]);
  const timeout = useGameStore(s => s.timeRemaining === 0);
  // 经典模式要求限时击杀，区分超时和生命耗尽。
  const title = training ? '训练结束' : mode === 'endless' ? `抵达第 ${endlessWave(getFinalStats().survivalTime)} 波` : victory
    ? (classic ? '次元大眼领主已击败' : '成功守住空间防线！')
    : (classic && timeout ? '超时 · 领主未被击败' : '防线失守');
  const stats = getFinalStats();
  const accuracy =
    stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
  // 采用界面显示的整数命中率评级，确保玩家能直接核对每个条件。
  const { grade, goals } = rateMatch(victory, accuracy, stats.bestCombo);

  return (
    <div className="modal-backdrop">
      <div className={`modal-card result-card ${victory ? 'victory' : 'defeat'}`}>
        <div className="modal-tag">
          {training ? 'TRAINING REPORT' : victory ? 'RIFT CONTAINED // MISSION COMPLETE' : 'CRITICAL FAILURE // BREACH'}
        </div>
        <h2 className="modal-title">{title}</h2>

        <div className="result-grid">
          <div className="result-stat">
            <span className="result-label">{training ? '训练用时' : '生存时间'}</span>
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
          <div className="result-stat">
            <span className="result-label">最高连杀</span>
            <span className="result-val cyan">{stats.bestCombo}</span>
          </div>
          <div className="result-stat">
            <span className="result-label">暴击次数</span>
            <span className="result-val">{stats.crits}</span>
          </div>
        </div>

        {!training && <Loadout />}
        <div className="result-score-box">
          <div className="rating-summary">
            <div><div className="result-label">最终战术得分</div><span className="result-score">{stats.score}</span></div>
            {!training && <div><div className="result-label">战斗评级</div><strong>{grade}</strong></div>}
          </div>
          <span className="result-label">模式最高分 {record} · 命中 {stats.shotsHit} 枪</span>
          {!training && <><div className="rating-goals">
            {goals.map(goal => (
              <span key={goal.label} className={goal.met ? 'met' : ''}>{goal.met ? '✓' : '○'} {goal.label}</span>
            ))}
          </div>
          <span className="result-label">每达成一项升一级 · C → B → A → S</span></>}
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
