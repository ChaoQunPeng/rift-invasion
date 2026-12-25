import React, { useState } from 'react';
import { bestiary, endlessWave, type Species, useGameStore } from '../state/GameState';
import type { ControlMode, PermissionStatus } from '../types/game';

interface HomeScreenProps {
  onStart: (mode: ControlMode, useCameraInDesktop: boolean) => Promise<void>;
}

const STATUS_LABELS: Record<PermissionStatus, { text: string; tone: string }> = {
  unknown: { text: '待检测', tone: 'neutral' },
  prompt: { text: '点击开始时请求', tone: 'cyan' },
  granted: { text: '已授权', tone: 'ok' },
  denied: { text: '已拒绝', tone: 'danger' },
  unsupported: { text: '设备不支持', tone: 'warn' },
  error: { text: '异常', tone: 'danger' },
};

export const HomeScreen: React.FC<HomeScreenProps> = ({ onStart }) => {
  const mode = useGameStore(s => s.mode);
  // 首页只展示当前玩法的个人纪录，图鉴和涂装跨模式共享。
  const weapon = useGameStore(s => s.weapon);
  const record = useGameStore(s => s.records[s.mode]);
  const longest = useGameStore(s => s.longest);
  const discovered = useGameStore(s => s.discovered);
  const gold = useGameStore(s => s.gold);
  const violet = useGameStore(s => s.violet);
  const [starting, setStarting] = useState(false);
  const damageVibration = useGameStore(s => s.damageVibration);
  const killVibration = useGameStore(s => s.killVibration);
  const refraction = useGameStore(s => s.refraction);
  const detailedBug = useGameStore(s => s.detailedBug);
  const cameraPermission = useGameStore((s) => s.cameraPermission);
  const orientationPermission = useGameStore((s) => s.orientationPermission);
  const cameraError = useGameStore((s) => s.cameraError);
  const orientationError = useGameStore((s) => s.orientationError);
  const useCameraInDesktop = useGameStore((s) => s.useCameraInDesktop);
  const setUseCameraInDesktop = useGameStore((s) => s.setUseCameraInDesktop);

  /** 权限请求与首次模型加载期间锁定选择，避免重复创建摄像头流和开局。 */
  const start = async (control: ControlMode) => {
    setStarting(true);
    try {
      await onStart(control, control === 'desktop' && useCameraInDesktop);
    } finally {
      setStarting(false);
    }
  };

  const isSecureContext = typeof window !== 'undefined' ? window.isSecureContext : true;
  const camBadge = STATUS_LABELS[cameraPermission];
  const oriBadge = STATUS_LABELS[orientationPermission];

  return (
    <div className="home-screen">
      <div className="home-bg-grid" />
      <div className="home-rift-glow" />
      <div className="home-rift-ring ring-a" />
      <div className="home-rift-ring ring-b" />

      <div className="home-content">
        <div className="home-tag">AR MOTION SHOOTER // 3DoF TACTICAL PROTOTYPE</div>
        <h1 className="home-title">异界入侵</h1>
        <div className="home-subtitle">RIFT INVASION</div>

        <p className="home-desc">
          {mode === 'training' ? '60 秒内击破六个固定靶。先瞄准中心，再转向两侧、背后和高处。'
            : mode === 'endless' ? '每 20 秒进入下一波，前两次换波可选强化。生命耗尽时结算。'
            : mode === 'classic' ? '第 40、65 秒选择强化，最后 20 秒击破双核，消灭裂隙领主。' : '第 20、40 秒随机三选一，消灭来敌，坚持生存 60 秒！'}
        </p>

        <fieldset className="match-options" disabled={starting} aria-label="玩法与画面选项">
          <div>
            <button type="button" aria-pressed={mode === 'survival'} onClick={() => useGameStore.setState({ mode: 'survival' })}>
              生存 · 60 秒
            </button>
            <button type="button" aria-pressed={mode === 'classic'} onClick={() => useGameStore.setState({ mode: 'classic' })}>
              经典 · 90 秒
            </button>
          </div>
          <div>
            <button type="button" aria-pressed={mode === 'training'} onClick={() => useGameStore.setState({ mode: 'training' })}>训练 · 六向靶</button>
            <button type="button" aria-pressed={mode === 'endless'} onClick={() => useGameStore.setState({ mode: 'endless' })}>挑战 · 无尽生存</button>
          </div>
          <p>最高分 {record}{mode === 'endless' && longest > 0 && ` · 最长 ${longest.toFixed(1)} 秒 · 第 ${endlessWave(longest)} 波`}</p>
          <div>
            <button type="button" aria-pressed={weapon === 'rifle'} onClick={() => useGameStore.setState({ weapon: 'rifle' })}>脉冲步枪</button>
            <button type="button" aria-pressed={weapon === 'shotgun'} onClick={() => useGameStore.setState({ weapon: 'shotgun' })}>霰弹枪</button>
          </div>
          <p>{weapon === 'rifle' ? '精准连射 · 30 发 · 换弹 1.35 秒' : '七弹散射 · 6 发 · 换弹 1.9 秒'}</p>
          {'vibrate' in navigator && (
            <>
              <label>
                <input type="checkbox" checked={damageVibration} onChange={e => useGameStore.setState({ damageVibration: e.target.checked })} />
                受击震动
              </label>
              <label>
                <input type="checkbox" checked={killVibration} onChange={e => useGameStore.setState({ killVibration: e.target.checked })} />
                击杀震动
              </label>
            </>
          )}
          <label>
            <input type="checkbox" checked={refraction} onChange={e => useGameStore.setState({ refraction: e.target.checked })} />
            折射实验
          </label>
          <label>
            <input type="checkbox" checked={detailedBug} onChange={e => useGameStore.setState({ detailedBug: e.target.checked })} />
            精细异虫
          </label>
        </fieldset>
        <div className="home-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={starting}
            onClick={() => start('ar')}
          >
            <span className="btn-glow" />
            {starting ? '正在准备战场…' : '启动 AR 体感模式（手机推荐）'}
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={starting}
            onClick={() => start('desktop')}
          >
            启动桌面调试模式（鼠标拖动视角）
          </button>

          <label className="desktop-cam-toggle">
            <input
              type="checkbox"
              disabled={starting}
              checked={useCameraInDesktop}
              onChange={(e) => setUseCameraInDesktop(e.target.checked)}
            />
            <span>桌面模式同时开启摄像头背景测试</span>
          </label>
        </div>

        <details className="archive">
          <summary>怪物图鉴 {discovered.length} / {Object.keys(bestiary).length}　·　成就 {Number(gold) + Number(violet)} / 2</summary>
          <p>{gold ? '✓' : '○'} 首次击杀 · 金色枪身</p>
          <p>{violet ? '✓' : '○'} 击败裂隙领主 · 紫色枪身</p>
          <small>训练不解锁图鉴和成就。下局自动装备最高级涂装。</small>
          {(Object.keys(bestiary) as Species[]).map(key => (
            <p key={key}>{discovered.includes(key) ? bestiary[key] : '？ 尚未击杀'}</p>
          ))}
        </details>
        <div className="home-status-row">
          <div className={`status-pill tone-${camBadge.tone}`}>
            <span className="status-dot" />
            <span>后置摄像头：{camBadge.text}</span>
          </div>
          <div className={`status-pill tone-${oriBadge.tone}`}>
            <span className="status-dot" />
            <span>方向传感器：{oriBadge.text}</span>
          </div>
        </div>

        {!isSecureContext && (
          <div className="home-alert warn">
            当前非 HTTPS 安全上下文，手机浏览器可能无法调用摄像头和方向传感器。请使用 HTTPS 或 localhost 访问。
          </div>
        )}
        {cameraError && <div className="home-alert danger">{cameraError}</div>}
        {orientationError && <div className="home-alert danger">{orientationError}</div>}

        <div className="home-guide">
          <div className="guide-item">
            <strong>体感瞄准</strong>
            <span>水平 360° 转身、抬头低头寻找怪物</span>
          </div>
          <div className="guide-item">
            <strong>火力压制</strong>
            <span>轻触点射、长按连发，暂停可开启辅助瞄准和自动射击</span>
          </div>
          <div className="guide-item">
            <strong>全屏脉冲</strong>
            <span>用枪击杀 5 个目标后点按脉冲，对画面内的敌人造成 80 点伤害</span>
          </div>
          <div className="guide-item">
            <strong>空间预警</strong>
            <span>黄箭头提示方位，红色双箭头提示即将攻击</span>
          </div>
        </div>

        <div className="safety-notice">
          ⚠ 安全提示：请在空旷环境中站立或坐着游玩，无需走动，转动身体时注意周围障碍物。
        </div>
      </div>
    </div>
  );
};
