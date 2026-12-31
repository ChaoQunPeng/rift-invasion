import React, { useState } from 'react';
import { endlessWave, useGameStore } from '../state/GameState';
import type { ControlMode } from '../types/game';

interface HomeScreenProps {
  onStart: (mode: ControlMode, useCameraInDesktop: boolean) => Promise<void>;
}

const IS_DEV = import.meta.env.DEV;

export const HomeScreen: React.FC<HomeScreenProps> = ({ onStart }) => {
  // 当前仅开放无尽挑战模式，首页直接展示无尽个人纪录。
  const record = useGameStore((s) => s.records.endless);
  const longest = useGameStore((s) => s.longest);
  const [starting, setStarting] = useState(false);
  const cameraError = useGameStore((s) => s.cameraError);
  const orientationError = useGameStore((s) => s.orientationError);
  const useCameraInDesktop = useGameStore((s) => s.useCameraInDesktop);
  const setUseCameraInDesktop = useGameStore((s) => s.setUseCameraInDesktop);

  /** 权限请求期间锁定选择，避免重复创建摄像头流和开局。 */
  const start = async (control: ControlMode) => {
    setStarting(true);
    useGameStore.setState({ mode: 'endless' });
    try {
      await onStart(control, control === 'desktop' && useCameraInDesktop);
    } finally {
      setStarting(false);
    }
  };

  const isSecureContext = typeof window !== 'undefined' ? window.isSecureContext : true;

  return (
    <div className="home-screen">
      <div className="home-bg-grid" />
      <div className="home-rift-glow" />
      <div className="home-jelly-orb orb-cyan" />
      <div className="home-jelly-orb orb-pink" />
      <div className="home-jelly-orb orb-amber" />
      <div className="home-rift-ring ring-a" />
      <div className="home-rift-ring ring-b" />

      <div className="home-hero">
        <div className="home-tag">AR 霓虹果冻灵体 · 3DoF 体感射击</div>
        <h1 className="home-title">果冻来袭</h1>
        <div className="home-subtitle">JELLY INVASION</div>
        <p className="home-record">
          无尽挑战 · 最高分 {record}
          {longest > 0 && ` · 最长 ${longest.toFixed(1)} 秒 · 第 ${endlessWave(longest)} 波`}
        </p>
      </div>

      <div className="home-content">
        <div className="home-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={starting}
            onClick={() => start('ar')}
          >
            {/* 两种状态都使用四字文案，准备期间用图标提示进度。 */}
            {starting && <span className="start-spinner" aria-hidden="true" />}
            <span>{starting ? '正在准备' : '立即迎战'}</span>
          </button>

          {IS_DEV && (
            <>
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
            </>
          )}
        </div>

        {!isSecureContext && (
          <div className="home-alert warn">
            当前非 HTTPS 安全上下文，手机浏览器可能无法调用摄像头和方向传感器。请使用 HTTPS 或 localhost 访问。
          </div>
        )}
        {cameraError && <div className="home-alert danger">{cameraError}</div>}
        {orientationError && <div className="home-alert danger">{orientationError}</div>}

        <div className="safety-notice">
          ⚠ 安全提示：请在空旷环境中站立或坐着游玩，无需走动，转动身体时注意周围障碍物。
        </div>
      </div>
    </div>
  );
};
