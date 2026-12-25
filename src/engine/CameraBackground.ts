import { type Texture, VideoTexture } from 'three';
import type { PermissionStatus } from '../types/game';

export interface RiftFeed {
  texture: Texture;
  cropX: number;
  cropY: number;
}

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

  private texture: VideoTexture | null = null;
  private readonly feedInfo: RiftFeed = { texture: null as unknown as Texture, cropX: 1, cropY: 1 };
  private readonly sample = this.createLightSampler();
  private sampleIn = 0;
  private light = 1.1;

  /** 只读回 64 个像素，避免为环境光采样分配全尺寸画布。 */
  private createLightSampler() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    return canvas.getContext('2d', { willReadFrequently: true })!;
  }

  /** 每秒四次缩采样，仅在本地计算平均亮度，不存储视频帧。 */
  lighting(dt: number) {
    const video = this.videoElement;
    if (!this.active || !video || video.readyState < 2) return 1.1;
    this.sampleIn -= dt;
    if (this.sampleIn <= 0) {
      this.sampleIn = .25;
      // 仅统计居中裁切后实际可见的区域，避免横向画面两侧的窗户干扰竖屏亮度。
      const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
      const width = video.clientWidth / scale;
      const height = video.clientHeight / scale;
      this.sample.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2,
        width, height, 0, 0, 8, 8);
      const pixels = this.sample.getImageData(0, 0, 8, 8).data;
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        sum += pixels[i] * .21 + pixels[i + 1] * .72 + pixels[i + 2] * .07;
      }
      this.light = .85 + sum / (64 * 255) * 1.65;
    }
    return this.light;
  }

  /** 只有折射实验需要上传视频纹理，等待首帧解码后创建，并同步计算居中裁剪比例。 */
  riftFeed(): RiftFeed | null {
    const video = this.videoElement;
    if (!this.active || !video || video.readyState < 2 || !video.clientHeight || !video.videoHeight) {
      return null;
    }
    const texture = (this.texture ??= new VideoTexture(video));
    const ratio = (video.clientWidth / video.clientHeight) / (video.videoWidth / video.videoHeight);
    this.feedInfo.texture = texture;
    this.feedInfo.cropX = Math.min(1, ratio);
    this.feedInfo.cropY = Math.min(1, 1 / ratio);
    return this.feedInfo;
  }

  public attachVideoElement(video: HTMLVideoElement | null): void {
    if (video !== this.videoElement) {
      this.texture?.dispose();
      this.texture = null;
    }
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
    this.texture?.dispose();
    this.texture = null;
    this.sampleIn = 0;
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
