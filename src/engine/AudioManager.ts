import * as THREE from 'three';

/**
 * Procedural Web Audio API sound engine with 3D spatial panning (HRTF).
 * Zero external audio assets required; handles iOS Safari unlock on user gesture.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private readonly forwardVec = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3();

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.7;
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Ignore if not in user gesture yet
      });
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.02);
    }
  }

  public updateListener(camera: THREE.Camera): void {
    if (!this.ctx || this.ctx.state !== 'running') return;

    const listener = this.ctx.listener;
    this.forwardVec.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.upVec.set(0, 1, 0).applyQuaternion(camera.quaternion);

    const now = this.ctx.currentTime;
    if (listener.forwardX) {
      listener.positionX.setValueAtTime(0, now);
      listener.positionY.setValueAtTime(0, now);
      listener.positionZ.setValueAtTime(0, now);
      listener.forwardX.setValueAtTime(this.forwardVec.x, now);
      listener.forwardY.setValueAtTime(this.forwardVec.y, now);
      listener.forwardZ.setValueAtTime(this.forwardVec.z, now);
      listener.upX.setValueAtTime(this.upVec.x, now);
      listener.upY.setValueAtTime(this.upVec.y, now);
      listener.upZ.setValueAtTime(this.upVec.z, now);
    } else {
      // Safari legacy fallback
      listener.setPosition(0, 0, 0);
      listener.setOrientation(
        this.forwardVec.x,
        this.forwardVec.y,
        this.forwardVec.z,
        this.upVec.x,
        this.upVec.y,
        this.upVec.z
      );
    }
  }

  /** 拾取时播放短促上扬提示音，与枪声区分。 */
  public playPickup(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1350, now + 0.14);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playShoot(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    // Plasma energy bolt oscillator
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.11);

    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.13);

    // High-frequency crisp transient
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(220, now);
    sub.frequency.exponentialRampToValueAtTime(65, now + 0.08);
    subGain.gain.setValueAtTime(0.22, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    sub.connect(subGain);
    subGain.connect(this.masterGain!);
    sub.start(now);
    sub.stop(now + 0.095);
  }

  public playEmpty(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.04);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playReload(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.42);
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playHit(isKill: boolean, isCrit = false, enhancedFeedback = false): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isKill ? 1280 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(isKill ? 1760 : 640, now + 0.07);

    gain.gain.setValueAtTime(isKill ? 0.24 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.085);

    // 无硬件震动时，击杀叠加短促低频敲击感，补足触觉反馈。
    if (isKill && enhancedFeedback) {
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(118, now);
      thump.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      thumpGain.gain.setValueAtTime(0.32, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      thump.connect(thumpGain);
      thumpGain.connect(this.masterGain!);
      thump.start(now);
      thump.stop(now + 0.1);
    }

    // 暴击叠加清脆高频泛音，与普通命中区分开。
    if (isCrit) {
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1560, now);
      ping.frequency.exponentialRampToValueAtTime(2340, now + 0.09);
      pingGain.gain.setValueAtTime(0.2, now);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      ping.connect(pingGain);
      pingGain.connect(this.masterGain!);
      ping.start(now);
      ping.stop(now + 0.105);
    }
  }

  /** 护盾受击弹开音与破盾清脆碎裂音。 */
  public playShieldHit(broken: boolean): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    if (!broken) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.07);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.08);
      return;
    }

    // 破盾：三层错落晶碎高音 + 短带通噪声冲击
    const shards = [2400, 1850, 3100];
    shards.forEach((freq, i) => {
      const t = now + i * 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.42, t + 0.14);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.16);
    });

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain!);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  /** 全屏脉冲释放冲击波音效。 */
  public playPulse(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subFilter = ctx.createBiquadFilter();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(1600, now);
    subFilter.frequency.exponentialRampToValueAtTime(180, now + 0.42);
    subGain.gain.setValueAtTime(0.36, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this.masterGain!);
    sub.start(now);
    sub.stop(now + 0.46);

    const sweep = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweep.type = 'triangle';
    sweep.frequency.setValueAtTime(1800, now);
    sweep.frequency.exponentialRampToValueAtTime(190, now + 0.36);
    sweepGain.gain.setValueAtTime(0.2, now);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sweep.connect(sweepGain);
    sweepGain.connect(this.masterGain!);
    sweep.start(now);
    sweep.stop(now + 0.39);
  }

  /** 裂隙领主转阶段低频空间共鸣。 */
  public playBossPhase(worldPos: THREE.Vector3): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const panner = this.createPanner(worldPos);
    panner.connect(this.masterGain!);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1350, now + 0.24);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.56);
    filter.connect(panner);

    for (const detune of [-4, 4]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(112 + detune, now);
      osc.frequency.exponentialRampToValueAtTime(168 + detune, now + 0.26);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.56);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
      osc.stop(now + 0.6);
    }
  }

  /** 裂隙领主激光扫射前的双脉冲空间警示音。 */
  public playLaserWarning(worldPos: THREE.Vector3): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const panner = this.createPanner(worldPos);
    panner.connect(this.masterGain!);

    const beeps: [number, number, number][] = [
      [0, 880, 1280],
      [0.12, 1100, 1660],
    ];
    for (const [offset, startFreq, endFreq] of beeps) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.08);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(panner);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  public playEnemySpawn(worldPos: THREE.Vector3): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const panner = this.createPanner(worldPos);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.5);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.25, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.54);
  }

  public playEnemyDeath(worldPos: THREE.Vector3): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const panner = this.createPanner(worldPos);

    // Sub bass burst
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.36);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.36);

    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playEnemyAttack(worldPos: THREE.Vector3): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const panner = this.createPanner(worldPos);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.18);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playPlayerDamage(enhancedFeedback = false): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);

    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 0.27);

    // 无硬件震动时，受击叠加双脉冲低频闷击与短促冲击噪声，模拟双震手感。
    if (enhancedFeedback) {
      for (const offset of [0, 0.085]) {
        const t = now + offset;
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(92, t);
        sub.frequency.exponentialRampToValueAtTime(34, t + 0.08);
        subGain.gain.setValueAtTime(0.34, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        sub.connect(subGain);
        subGain.connect(this.masterGain!);
        sub.start(t);
        sub.stop(t + 0.09);
      }

      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(640, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.14);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain!);
      noise.start(now);
      noise.stop(now + 0.16);
    }
  }

  /** 用音频时钟安排两次低频心跳和监护仪长鸣。 */
  public playVitalSignsLost(): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    for (const offset of [0.6, 0.94, 1.2]) {
      const monitor = offset === 1.2;
      const start = now + offset;
      const end = start + (monitor ? 0.56 : 0.2);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(monitor ? 880 : 145, start);
      if (!monitor) osc.frequency.exponentialRampToValueAtTime(60, end);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(monitor ? 0.075 : 0.4, start + 0.015);
      if (monitor) gain.gain.setValueAtTime(0.075, end - 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, end);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(end);
    }
  }

  public playGameEnd(victory: boolean): void {
    if (!this.ensureReady()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const notes = victory ? [523.25, 659.25, 783.99, 1046.5] : [329.63, 277.18, 220, 146.83];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.floor(ctx.sampleRate * 0.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private ensureReady(): boolean {
    if (this.muted) return false;
    if (!this.ctx || !this.masterGain) {
      this.unlock();
    }
    return Boolean(this.ctx && this.masterGain && this.ctx.state === 'running');
  }

  private createPanner(worldPos: THREE.Vector3): PannerNode {
    const ctx = this.ctx!;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.5;
    panner.maxDistance = 35;
    panner.rolloffFactor = 1.1;

    const now = ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, now);
      panner.positionY.setValueAtTime(worldPos.y, now);
      panner.positionZ.setValueAtTime(worldPos.z, now);
    } else {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }
    return panner;
  }
}
