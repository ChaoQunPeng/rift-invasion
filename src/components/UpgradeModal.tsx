import { type Upgrade, upgrades } from '../engine/Progression';
import { useGameStore } from '../state/GameState';

/** 暂停和补给时都能回顾已选效果，消耗过的护盾仍占用本局的选择次数。 */
export function Loadout() {
  const levels = useGameStore(s => s.levels);
  const shieldActive = useGameStore(s => s.shieldActive);
  const equipped = (Object.keys(levels) as Upgrade[]).filter(key => levels[key] > 0);
  if (!equipped.length) return null;
  return (
    <div className="loadout">
      {equipped.map(key => (
        <span key={key}>
          {upgrades[key].name}
          {key === 'shield' ? (shieldActive ? ' · 就绪' : ' · 已消耗') : ' ×' + levels[key]}
        </span>
      ))}
    </div>
  );
}

/** 候选项在进入补给阶段时确定，界面重绘不会重抽。 */
export function UpgradeModal({ onChoose }: { onChoose: (key: Upgrade) => void }) {
  const choices = useGameStore(s => s.choices);
  const levels = useGameStore(s => s.levels);
  const desktop = useGameStore(s => s.controlMode === 'desktop');
  return (
    <div className="modal-backdrop">
      <section className="modal-card upgrade-card" role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
        <div className="modal-tag">FIELD SUPPLY // 战斗已暂停</div>
        <h2 className="modal-title" id="upgrade-title">选择一项强化</h2>
        <Loadout />
        <div className="upgrade-list">
          {choices.map((key, i) => {
            const item = upgrades[key];
            return (
              <button key={key} type="button" onClick={() => onChoose(key)}>
                <b>{i + 1}</b>
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.max === 1 ? '限选一次' : `第 ${levels[key] + 1} / ${item.max} 层`}</small>
                  <span>{item.detail}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p>{desktop ? '点击或按 1 / 2 / 3 选择' : '轻触选择'} · 仅本局生效</p>
      </section>
    </div>
  );
}
