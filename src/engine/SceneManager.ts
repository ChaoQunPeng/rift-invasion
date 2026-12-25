import * as THREE from 'three';
import type { QualityLevel } from '../types/game';

/**
 * Manages the Three.js WebGLRenderer (transparent overlay for AR),
 * lighting, adaptive pixel ratio, and the procedural desktop debug environment.
 */
export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly muzzleLight: THREE.PointLight;

  private readonly desktopEnvGroup: THREE.Group;
  private readonly ambientDust: THREE.Points;
  private readonly hemi = new THREE.HemisphereLight(0x88d8ff, 0x2a1448, 1.1);
  private quality: QualityLevel = 'high';
  private container: HTMLElement | null = null;

  constructor() {
    this.scene = new THREE.Scene();

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.applyQuality('high');

    // Lighting setup
    this.scene.add(this.hemi);

    const keyLight = new THREE.DirectionalLight(0xeef8ff, 1.6);
    keyLight.position.set(6, 12, 8);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa855f7, 0.9);
    rimLight.position.set(-8, -4, -10);
    this.scene.add(rimLight);

    // Dynamic muzzle flash light near camera origin
    this.muzzleLight = new THREE.PointLight(0x38e8ff, 0, 12, 1.5);
    this.muzzleLight.position.set(0, -0.2, -0.8);
    this.scene.add(this.muzzleLight);

    // Subtle floating dimensional dust particles around player
    this.ambientDust = this.createAmbientDust();
    this.scene.add(this.ambientDust);

    // Procedural desktop debug arena (hidden when live camera is active)
    this.desktopEnvGroup = this.createDesktopEnvironment();
    this.desktopEnvGroup.visible = false;
    this.scene.add(this.desktopEnvGroup);
  }

  public mount(container: HTMLElement): void {
    this.container = container;
    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);
    this.resize();
  }

  public resize(): { width: number; height: number; aspect: number } {
    const width = this.container?.clientWidth || window.innerWidth;
    const height = this.container?.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    return { width, height, aspect: width / Math.max(1, height) };
  }

  public setDesktopEnvVisible(visible: boolean): void {
    this.desktopEnvGroup.visible = visible;
  }

  public applyQuality(level: QualityLevel): void {
    this.quality = level;
    const dpr = window.devicePixelRatio || 1;
    const maxDpr = level === 'high' ? 2 : level === 'medium' ? 1.35 : 1;
    this.renderer.setPixelRatio(Math.min(dpr, maxDpr));
  }

  /** 平滑跟随环境亮度，关闭摄像头立即恢复桌面默认值。 */
  public adaptLight(target: number, dt: number, active: boolean) {
    this.hemi.intensity = active ? THREE.MathUtils.damp(this.hemi.intensity, target, 3, dt) : 1.1;
  }

  public getQuality(): QualityLevel {
    return this.quality;
  }

  public update(dt: number, elapsed: number): void {
    this.ambientDust.rotation.y += dt * 0.04;
    this.ambientDust.rotation.x = Math.sin(elapsed * 0.25) * 0.05;

    if (this.muzzleLight.intensity > 0.01) {
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 32);
    }
  }

  public render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera);
  }

  public dispose(): void {
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
    this.container = null;
  }

  private createAmbientDust(): THREE.Points {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c1 = new THREE.Color(0x38e8ff);
    const c2 = new THREE.Color(0xa855f7);

    for (let i = 0; i < count; i++) {
      const r = 4 + Math.random() * 22;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.7;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const mix = Math.random() > 0.45 ? c1 : c2;
      colors[i * 3] = mix.r;
      colors[i * 3 + 1] = mix.g;
      colors[i * 3 + 2] = mix.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    return new THREE.Points(geo, mat);
  }

  /**
   * Procedural holographic tactical dome for Desktop Debug Mode when live camera is off.
   * Includes floor grid, horizon rings, and cardinal pillars so 360° orientation is unmistakable.
   */
  private createDesktopEnvironment(): THREE.Group {
    const group = new THREE.Group();

    // Dark cosmic sky sphere
    const domeGeo = new THREE.SphereGeometry(55, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x060b1a,
      side: THREE.BackSide,
    });
    group.add(new THREE.Mesh(domeGeo, domeMat));

    // Floor tactical grid
    const grid = new THREE.GridHelper(60, 30, 0x22d3ee, 0x16324f);
    grid.position.y = -3.2;
    group.add(grid);

    // Distance rings on floor
    const ringRadii = [5, 10, 16, 24];
    for (const radius of ringRadii) {
      const ringGeo = new THREE.RingGeometry(radius - 0.04, radius + 0.04, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: radius === 5 ? 0xef4444 : 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: radius === 5 ? 0.35 : 0.2,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -3.18;
      group.add(ring);
    }

    // Horizon holographic ring
    const horizonGeo = new THREE.RingGeometry(34.8, 35, 72);
    const horizonMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    });
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.rotation.x = Math.PI / 2;
    group.add(horizon);

    // 8 surrounding neon beacons for spatial orientation reference
    const pillarGeo = new THREE.CylinderGeometry(0.12, 0.12, 12, 8);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const isNorth = i === 0;
      const pillarMat = new THREE.MeshBasicMaterial({
        color: isNorth ? 0x38e8ff : 0x6366f1,
        transparent: true,
        opacity: isNorth ? 0.65 : 0.22,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(Math.sin(angle) * 28, 2.5, -Math.cos(angle) * 28);
      group.add(pillar);
    }

    return group;
  }
}
