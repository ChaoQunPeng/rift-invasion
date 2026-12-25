import React from 'react';
import { bestiary, type Species, useGameStore } from '../state/GameState';

interface BestiaryModalProps {
  onClose: () => void;
}

const SPECIES_KEYS = Object.keys(bestiary) as Species[];

export const BestiaryModal: React.FC<BestiaryModalProps> = ({ onClose }) => {
  const discovered = useGameStore((s) => s.discovered);
  const gold = useGameStore((s) => s.gold);
  const violet = useGameStore((s) => s.violet);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card bestiary-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-tag">FIELD ARCHIVE</div>
        <h2 className="modal-title">怪物图鉴</h2>
        <div className="bestiary-summary">
          图鉴 {discovered.length} / {SPECIES_KEYS.length} · 成就 {Number(gold) + Number(violet)} / 2
        </div>

        <div className="bestiary-section">
          <div className={`bestiary-row ${gold ? 'unlocked' : ''}`}>
            <span>{gold ? '✓' : '○'} 首次击杀 · 金色枪身</span>
          </div>
          <div className={`bestiary-row ${violet ? 'unlocked' : ''}`}>
            <span>{violet ? '✓' : '○'} 击败次元大眼领主 · 紫色枪身</span>
          </div>
          <p className="bestiary-note">训练模式不解锁图鉴与成就，下局自动装备最高级涂装。</p>
        </div>

        <div className="bestiary-section">
          {SPECIES_KEYS.map((key) => {
            const seen = discovered.includes(key);
            return (
              <div key={key} className={`bestiary-row ${seen ? 'unlocked' : 'locked'}`}>
                <span>{seen ? bestiary[key] : '？ 尚未击杀'}</span>
              </div>
            );
          })}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            返回防线
          </button>
        </div>
      </div>
    </div>
  );
};
