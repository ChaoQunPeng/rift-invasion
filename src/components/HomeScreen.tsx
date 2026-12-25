import React, { useState } from 'react';
import { supportsVibration } from '../engine/PlatformAdapter';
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const damageVibration = useGameStore((s) => s.damageVibration);
  const killVibration = useGameStore((s) => s.killVibration);
  const cameraError = useGameStore((s) => s.cameraError);
  const orientationError = useGameStore((s) => s.orientationError);
  const useCameraInDesktop = useGameStore((s) => s.useCameraInDesktop);
  const setUseCameraInDesktop = useGameStore((s) => s.setUseCameraInDesktop);

  const vibrationSupported = supportsVibration();

  /** 权限请求期间锁定选择，避免重复创建摄像头流和开局。 */
  const start = async (control: ControlMode) => {
    setSettingsOpen(false);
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

      {/* Top-right settings trigger & vibration popover */}
      <div className="home-top-actions">
        <button
          type="button"
          className={`icon-btn home-settings-btn ${settingsOpen ? 'active' : ''}`}
          aria-label="设置"
          aria-expanded={settingsOpen}
          title="震动设置"
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
        </button>

        {settingsOpen && (
          <>
            <div className="popover-backdrop" onClick={() => setSettingsOpen(false)} />
            <div className="home-settings-popover" role="dialog" aria-label="震动设置">
              <div className="settings-popover-header">
                <span>触觉反馈设置</span>
                <button
                  type="button"
                  className="settings-close-btn"
                  aria-label="关闭设置"
                  onClick={() => setSettingsOpen(false)}
                >
                  ✕
                </button>
              </div>
              <label className={`settings-toggle-row ${!vibrationSupported ? 'disabled' : ''}`}>
                <span>受击震动</span>
                <input
                  type="checkbox"
                  disabled={!vibrationSupported}
                  checked={damageVibration}
                  onChange={(e) => useGameStore.setState({ damageVibration: e.target.checked })}
                />
              </label>
              <label className={`settings-toggle-row ${!vibrationSupported ? 'disabled' : ''}`}>
                <span>击杀震动</span>
                <input
                  type="checkbox"
                  disabled={!vibrationSupported}
                  checked={killVibration}
                  onChange={(e) => useGameStore.setState({ killVibration: e.target.checked })}
                />
              </label>
              {!vibrationSupported && (
                <p className="settings-unsupported-hint">当前设备或浏览器暂不支持震动反馈</p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="home-hero">
        <div className="home-tag">AR 霓虹果冻灵体 · 3DoF 体感射击</div>
        <h1 className="home-title">守卫果冻</h1>
        <div className="home-subtitle">JELLY GUARD</div>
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
            <span className="btn-glow" />
            {starting ? '正在准备防线…' : '开始守护'}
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
