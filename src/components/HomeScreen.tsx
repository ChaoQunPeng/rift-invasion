import React from 'react';
import { useGameStore } from '../state/GameState';
import type { ControlMode, PermissionStatus } from '../types/game';

interface HomeScreenProps {
  onStart: (mode: ControlMode, useCameraInDesktop: boolean) => void;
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
  const cameraPermission = useGameStore((s) => s.cameraPermission);
  const orientationPermission = useGameStore((s) => s.orientationPermission);
  const cameraError = useGameStore((s) => s.cameraError);
  const orientationError = useGameStore((s) => s.orientationError);
  const useCameraInDesktop = useGameStore((s) => s.useCameraInDesktop);
  const setUseCameraInDesktop = useGameStore((s) => s.setUseCameraInDesktop);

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
          现实空间已出现异次元裂缝。举起手机环顾 360° 周围空间，利用真实体感瞄准并消灭正在逼近的异界生物，坚持生存 60 秒！
        </p>

        <div className="home-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onStart('ar', false)}
          >
            <span className="btn-glow" />
            启动 AR 体感模式（手机推荐）
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => onStart('desktop', useCameraInDesktop)}
          >
            启动桌面调试模式（鼠标拖动视角）
          </button>

          <label className="desktop-cam-toggle">
            <input
              type="checkbox"
              checked={useCameraInDesktop}
              onChange={(e) => setUseCameraInDesktop(e.target.checked)}
            />
            <span>桌面模式同时开启摄像头背景测试</span>
          </label>
        </div>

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
            <span>点击或长按射击键连发，注意弹匣换弹</span>
          </div>
          <div className="guide-item">
            <strong>空间预警</strong>
            <span>观察左下角雷达与屏幕边缘红色箭头</span>
          </div>
        </div>

        <div className="safety-notice">
          ⚠ 安全提示：请在空旷环境中站立或坐着游玩，无需走动，转动身体时注意周围障碍物。
        </div>
      </div>
    </div>
  );
};
