import type { PermissionStatus } from '../types/game';

export interface CameraStartResult {
  status: PermissionStatus;
  active: boolean;
  error?: string;
}

/**
 * Manages the rear-facing live camera feed via MediaDevices.getUserMedia.
 * Ensures proper aspect ratio (CSS object-fit: cover), iOS Safari playsInline,
 * graceful error handling, and clean track disposal.
 */
export class CameraBackground {
  private videoElement: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private active = false;

  public attachVideoElement(video: HTMLVideoElement | null): void {
    this.videoElement = video;
    if (video && this.stream) {
      this.bindStreamToVideo(video, this.stream);
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public async start(): Promise<CameraStartResult> {
    if (this.active && this.stream) {
      if (this.videoElement && this.videoElement.srcObject !== this.stream) {
        await this.bindStreamToVideo(this.videoElement, this.stream);
      }
      return { status: 'granted', active: true };
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const isSecure = typeof window !== 'undefined' ? window.isSecureContext : false;
      const hint = !isSecure
        ? '摄像头需要 HTTPS 安全上下文（或 localhost）才能访问。'
        : '当前设备或浏览器不支持摄像头 API（MediaDevices）。';
      return { status: 'unsupported', active: false, error: hint };
    }

    try {
      // Prefer rear-facing environment camera
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (primaryErr) {
        // Fallback if specific constraints fail (e.g. desktop webcam)
        if (
          primaryErr instanceof DOMException &&
          (primaryErr.name === 'OverconstrainedError' || primaryErr.name === 'NotFoundError')
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        } else {
          throw primaryErr;
        }
      }

      this.stream = stream;
      this.active = true;

      if (this.videoElement) {
        await this.bindStreamToVideo(this.videoElement, stream);
      }

      return { status: 'granted', active: true };
    } catch (err) {
      this.stop();
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          return {
            status: 'denied',
            active: false,
            error: '摄像头权限被拒绝，请在浏览器地址栏或系统设置中允许摄像头访问。',
          };
        }
        if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          return {
            status: 'unsupported',
            active: false,
            error: '未检测到可用摄像头设备。',
          };
        }
        if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          return {
            status: 'error',
            active: false,
            error: '摄像头正被其他应用占用，请关闭后重试。',
          };
        }
      }
      const message = err instanceof Error ? err.message : '未知摄像头错误';
      return { status: 'error', active: false, error: `启动摄像头失败：${message}` };
    }
  }

  public stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
    }
    this.active = false;
  }

  public dispose(): void {
    this.stop();
    this.videoElement = null;
  }

  private async bindStreamToVideo(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.srcObject = stream;

    try {
      await video.play();
    } catch {
      // Autoplay might be deferred until next user gesture; keep stream attached
    }
  }
}
