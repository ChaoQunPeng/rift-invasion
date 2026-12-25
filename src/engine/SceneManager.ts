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
  private readonly ambientDust: THREE.InstancedMesh;
  private readonly hemi = new THREE.HemisphereLight(0xbdf6ff, 0x4c1d95, 1.15);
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

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(6, 12, 8);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe879f9, 1.05);
    rimLight.position.set(-8, -4, -10);
    this.scene.add(rimLight);

    // Dynamic muzzle flash light near camera origin
    this.muzzleLight = new THREE.PointLight(0x67e8f9, 0, 12, 1.5);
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
    this.hemi.intensity = active ? THREE.MathUtils.damp(this.hemi.intensity, target, 3, dt) : 1.15;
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

  private createAmbientDust(): THREE.InstancedMesh {
    const count = 64;
    const geo = new THREE.SphereGeometry(0.065, 6, 5);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const palette = [0x67e8f9, 0xc084fc, 0xf9a8d4, 0xfde047];
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = 4.5 + Math.random() * 20;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.65,
        r * Math.sin(phi) * Math.sin(theta)
      );
      const s = 0.65 + Math.random() * 1.15;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(palette[i % palette.length]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  /**
   * 桌面调试模式用的霓虹暮色空间参照穹顶（摄像头未开启时显示），
   * 保留清晰的地平线与方位信标，同时让果冻灵体色彩明亮跳脱。
   */
  private createDesktopEnvironment(): THREE.Group {
    const group = new THREE.Group();

    // Soft twilight indigo-violet sky dome
    const domeGeo = new THREE.SphereGeometry(55, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x0c1028,
      side: THREE.BackSide,
    });
    group.add(new THREE.Mesh(domeGeo, domeMat));

    // Soft mint-violet floor grid
    const grid = new THREE.GridHelper(60, 30, 0x22d3ee, 0x2b2459);
    grid.position.y = -3.2;
    group.add(grid);

    // Distance rings on floor
    const ringRadii = [5, 10, 16, 24];
    for (const radius of ringRadii) {
      const ringGeo = new THREE.RingGeometry(radius - 0.045, radius + 0.045, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: radius === 5 ? 0xf472b6 : 0x67e8f9,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: radius === 5 ? 0.34 : 0.18,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -3.18;
      group.add(ring);
    }

    // Horizon neon halo ring
    const horizonGeo = new THREE.RingGeometry(34.78, 35, 72);
    const horizonMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.28,
    });
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.rotation.x = Math.PI / 2;
    group.add(horizon);

    // 8 surrounding neon beacons for 360° orientation reference
    const pillarGeo = new THREE.CylinderGeometry(0.11, 0.11, 12, 8);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const isNorth = i === 0;
      const pillarMat = new THREE.MeshBasicMaterial({
        color: isNorth ? 0x67e8f9 : i % 2 === 0 ? 0xa78bfa : 0xf472b6,
        transparent: true,
        opacity: isNorth ? 0.62 : 0.2,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(Math.sin(angle) * 28, 2.5, -Math.cos(angle) * 28);
      group.add(pillar);
    }

    return group;
  }
}
