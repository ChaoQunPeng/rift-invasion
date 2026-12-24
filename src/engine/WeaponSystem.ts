import * as THREE from 'three';
import { MAGAZINE_SIZE } from '../state/GameState';
import type { Enemy } from './Enemy';
import type { EnemyManager } from './EnemyManager';

export interface ShotOutcome {
  fired: boolean;
  emptyClick: boolean;
  hit: boolean;
  isKill: boolean;
  isCrit: boolean;
  damage: number;
  enemy?: Enemy;
  muzzlePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  screenX: number;
  screenY: number;
}

const CENTER_NDC = new THREE.Vector2(0, 0);

/**
 * Procedural sci-fi energy weapon attached to the camera,
 * plus center-screen Raycaster shooting, magazine management, recoil, and muzzle flash.
 */
export class WeaponSystem {
  public readonly weaponGroup: THREE.Group;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly muzzleAnchor: THREE.Object3D;
  private readonly muzzleFlashMesh: THREE.Mesh;
  private readonly energyRailMat: THREE.MeshStandardMaterial;

  private ammo = MAGAZINE_SIZE;
  private readonly maxAmmo = MAGAZINE_SIZE;
  private isReloading = false;
  private reloadTimer = 0;
  private readonly reloadDuration = 1.35;

  private fireCooldown = 0;
  private readonly fireInterval = 0.135;
  private triggerHeld = false;

  // Visual recoil & flash state
  private recoilOffset = 0;
  private flashTimer = 0;
  private idleTime = 0;

  // Reusable vectors
  private readonly muzzleWorld = new THREE.Vector3();
  private readonly targetWorld = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.weaponGroup = new THREE.Group();
    // Positioned at lower-right foreground of camera view
    this.weaponGroup.position.set(0.24, -0.27, -0.52);

    // Build procedural futuristic pulse emitter
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.35,
      metalness: 0.85,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.7,
    });
    this.energyRailMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });

    // Main receiver chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.38), bodyMat);
    this.weaponGroup.add(chassis);

    // Top holographic shroud
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, 0.28), accentMat);
    shroud.position.set(0, 0.055, -0.02);
    this.weaponGroup.add(shroud);

    // Left & right plasma rails
    const railGeo = new THREE.BoxGeometry(0.016, 0.022, 0.36);
    const leftRail = new THREE.Mesh(railGeo, this.energyRailMat);
    leftRail.position.set(-0.058, 0.015, -0.06);
    this.weaponGroup.add(leftRail);

    const rightRail = new THREE.Mesh(railGeo, this.energyRailMat);
    rightRail.position.set(0.058, 0.015, -0.06);
    this.weaponGroup.add(rightRail);

    // Barrel emitter ring
    const barrelRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.008, 8, 20),
      this.energyRailMat
    );
    barrelRing.position.set(0, 0.01, -0.22);
    this.weaponGroup.add(barrelRing);

    // Muzzle anchor
    this.muzzleAnchor = new THREE.Object3D();
    this.muzzleAnchor.position.set(0, 0.01, -0.25);
    this.weaponGroup.add(this.muzzleAnchor);

    // Muzzle flash star
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), flashMat);
    this.muzzleFlashMesh.position.set(0, 0.01, -0.26);
    this.weaponGroup.add(this.muzzleFlashMesh);

    this.camera.add(this.weaponGroup);
  }

  public getAmmo(): number {
    return this.ammo;
  }

  public getMaxAmmo(): number {
    return this.maxAmmo;
  }

  public getIsReloading(): boolean {
    return this.isReloading;
  }

  public getReloadProgress(): number {
    return this.isReloading ? Math.min(1, 1 - this.reloadTimer / this.reloadDuration) : 0;
  }

  public setTriggerHeld(held: boolean): void {
    this.triggerHeld = held;
  }

  public startReload(): boolean {
    if (this.isReloading || this.ammo >= this.maxAmmo) return false;
    this.isReloading = true;
    this.reloadTimer = this.reloadDuration;
    return true;
  }

  public reset(): void {
    this.ammo = this.maxAmmo;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.triggerHeld = false;
    this.recoilOffset = 0;
    this.flashTimer = 0;
  }

  public update(
    dt: number,
    enemyManager: EnemyManager
  ): { shot: ShotOutcome | null; reloadStarted: boolean; reloadCompleted: boolean } {
    this.idleTime += dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    let reloadStarted = false;
    let reloadCompleted = false;

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.reloadTimer = 0;
        this.ammo = this.maxAmmo;
        reloadCompleted = true;
      }
    }

    // Auto-fire while trigger is held
    let shot: ShotOutcome | null = null;
    if (this.triggerHeld && this.fireCooldown <= 0) {
      if (this.isReloading) {
        // Wait for reload to finish
      } else if (this.ammo > 0) {
        shot = this.executeShot(enemyManager);
        if (this.ammo === 0) {
          reloadStarted = this.startReload();
        }
      } else {
        reloadStarted = this.startReload();
      }
    }

    // Update weapon animation (sway, recoil kickback, reload tilt)
    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, dt * 16));
    const swayX = Math.sin(this.idleTime * 1.8) * 0.005;
    const swayY = Math.cos(this.idleTime * 3.6) * 0.004;

    const reloadTilt = this.isReloading
      ? Math.sin(this.getReloadProgress() * Math.PI) * 0.45
      : 0;

    this.weaponGroup.position.set(
      0.24 + swayX,
      -0.27 + swayY - reloadTilt * 0.12,
      -0.52 + this.recoilOffset
    );
    this.weaponGroup.rotation.set(
      this.recoilOffset * 1.4 - reloadTilt * 0.8,
      0,
      reloadTilt * 0.35
    );

    // Muzzle flash fade
    const flashMat = this.muzzleFlashMesh.material as THREE.MeshBasicMaterial;
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const p = Math.max(0, this.flashTimer / 0.06);
      flashMat.opacity = p * 0.95;
      this.muzzleFlashMesh.scale.setScalar(0.7 + p * 0.9);
      this.muzzleFlashMesh.rotation.z += dt * 35;
    } else {
      flashMat.opacity = 0;
    }

    // Pulse weapon rail color when reloading or low ammo
    if (this.isReloading) {
      this.energyRailMat.emissive.setHex(0xa855f7);
      this.energyRailMat.emissiveIntensity = 1.2 + Math.sin(this.idleTime * 16) * 0.8;
    } else if (this.ammo <= 6) {
      this.energyRailMat.emissive.setHex(0xf43f5e);
      this.energyRailMat.emissiveIntensity = 1.5;
    } else {
      this.energyRailMat.emissive.setHex(0x06b6d4);
      this.energyRailMat.emissiveIntensity = 1.8;
    }

    return { shot, reloadStarted, reloadCompleted };
  }

  public tryFireOnce(enemyManager: EnemyManager): {
    shot: ShotOutcome | null;
    reloadStarted: boolean;
  } {
    if (this.isReloading || this.fireCooldown > 0) {
      return { shot: null, reloadStarted: false };
    }
    if (this.ammo <= 0) {
      const reloadStarted = this.startReload();
      return {
        shot: {
          fired: false,
          emptyClick: true,
          hit: false,
          isKill: false,
          isCrit: false,
          damage: 0,
          muzzlePos: new THREE.Vector3(),
          targetPos: new THREE.Vector3(),
          screenX: 50,
          screenY: 50,
        },
        reloadStarted,
      };
    }

    const shot = this.executeShot(enemyManager);
    let reloadStarted = false;
    if (this.ammo === 0) {
      reloadStarted = this.startReload();
    }
    return { shot, reloadStarted };
  }

  public dispose(): void {
    this.camera.remove(this.weaponGroup);
    this.weaponGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }

  private executeShot(enemyManager: EnemyManager): ShotOutcome {
    this.ammo = Math.max(0, this.ammo - 1);
    this.fireCooldown = this.fireInterval;
    this.recoilOffset = 0.065;
    this.flashTimer = 0.06;

    this.camera.updateMatrixWorld(true);
    this.muzzleAnchor.getWorldPosition(this.muzzleWorld);

    this.raycaster.setFromCamera(CENTER_NDC, this.camera);
    this.rayDir.copy(this.raycaster.ray.direction);

    const targets = enemyManager.getRaycastTargets();
    const hits = this.raycaster.intersectObjects(targets, false);

    if (hits.length > 0) {
      const firstHit = hits[0];
      const enemyId = firstHit.object.userData.enemyId as string | undefined;
      const enemy = enemyId ? enemyManager.getEnemyById(enemyId) : undefined;

      if (enemy && enemy.isAlive()) {
        // Compute slight damage variation & critical hit near center
        const distFromEnemyCenter = firstHit.point.distanceTo(enemy.root.position);
        const isCrit = distFromEnemyCenter < enemy.config.hitRadius * 0.45;
        const baseDmg = 24;
        const damage = Math.round((isCrit ? baseDmg * 1.45 : baseDmg) + (Math.random() * 4 - 2));
        const isKill = enemy.takeDamage(damage, this.rayDir);

        // Project hit point to screen percentage for floating damage number
        this.projVec.copy(firstHit.point).project(this.camera);
        const screenX = (this.projVec.x * 0.5 + 0.5) * 100 + (Math.random() * 6 - 3);
        const screenY = (-this.projVec.y * 0.5 + 0.5) * 100 + (Math.random() * 4 - 2);

        return {
          fired: true,
          emptyClick: false,
          hit: true,
          isKill,
          isCrit,
          damage,
          enemy,
          muzzlePos: this.muzzleWorld.clone(),
          targetPos: firstHit.point.clone(),
          screenX,
          screenY,
        };
      }
    }

    // Missed shot: beam goes 32m forward along center ray
    this.targetWorld.copy(this.raycaster.ray.origin).addScaledVector(this.rayDir, 32);
    return {
      fired: true,
      emptyClick: false,
      hit: false,
      isKill: false,
      isCrit: false,
      damage: 0,
      muzzlePos: this.muzzleWorld.clone(),
      targetPos: this.targetWorld.clone(),
      screenX: 50,
      screenY: 50,
    };
  }
}
