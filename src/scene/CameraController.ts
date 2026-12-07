/**
 * CameraController — 카메라 프리셋 전환(부드러운 애니메이션), 실린더 추적.
 *
 * 프리셋: 전체 / 정면 / 측면 / 상단 / 크랭크샤프트 확대 / 실린더 추적.
 * 전환 중에는 댐핑 업데이트를 우회하고 보간 위치를 직접 대입하며,
 * 사용자가 드래그하면 전환을 즉시 취소한다.
 */

import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export type CameraPreset = 'overview' | 'front' | 'side' | 'top' | 'crank';

const PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  overview: { pos: new THREE.Vector3(7.5, 5.5, 8.5), target: new THREE.Vector3(0, 1.1, 0) },
  front: { pos: new THREE.Vector3(-9.8, 2.4, 0.6), target: new THREE.Vector3(0, 1.0, 0) },
  side: { pos: new THREE.Vector3(0.4, 2.6, 10.8), target: new THREE.Vector3(0, 1.2, 0) },
  top: { pos: new THREE.Vector3(0.01, 12.5, 0.02), target: new THREE.Vector3(0, 0.6, 0) },
  crank: { pos: new THREE.Vector3(-5.8, 0.2, 2.8), target: new THREE.Vector3(-0.6, -0.1, 0) },
};

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export class CameraController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private transitioning = false;
  private tFrom = 0;
  private tDur = 1.1;
  private fromPos = new THREE.Vector3();
  private fromTarget = new THREE.Vector3();
  private toPos = new THREE.Vector3();
  private toTarget = new THREE.Vector3();

  /** 실린더 추적 모드 (0 = 해제) */
  followCylinder = 0;
  private lastFollowPos = new THREE.Vector3();
  private hasLastFollow = false;

  constructor(camera: THREE.PerspectiveCamera, controls: OrbitControls) {
    this.camera = camera;
    this.controls = controls;
    // 사용자가 드래그하면 전환 취소
    controls.addEventListener('start', () => {
      this.transitioning = false;
    });
  }

  goToPreset(preset: CameraPreset): void {
    const p = PRESETS[preset];
    this.beginTransition(p.pos, p.target);
  }

  beginTransition(pos: THREE.Vector3, target: THREE.Vector3, dur = 1.1): void {
    this.fromPos.copy(this.camera.position);
    this.fromTarget.copy(this.controls.target);
    this.toPos.copy(pos);
    this.toTarget.copy(target);
    this.tFrom = 0;
    this.tDur = dur;
    this.transitioning = true;
    this.hasLastFollow = false;
  }

  /** 크랭크 프리셋 등 동적 대상(피스톤 위치)으로 이동 */
  goToDynamic(getPos: () => THREE.Vector3, offset: THREE.Vector3): void {
    const p = getPos();
    this.beginTransition(p.clone().add(offset), p.clone());
  }

  /** 매 프레임: 전환 보간 또는 실린더 추적 */
  update(dt: number): void {
    if (this.transitioning) {
      this.tFrom = Math.min(1, this.tFrom + dt / this.tDur);
      const e = smoothstep(this.tFrom);
      this.camera.position.lerpVectors(this.fromPos, this.toPos, e);
      this.controls.target.lerpVectors(this.fromTarget, this.toTarget, e);
      if (this.tFrom >= 1) this.transitioning = false;
      return;
    }

    if (this.followCylinder > 0) {
      // 추적: 타겟 변화를 카메라 위치에도 동일 가산 → 상대 자세 유지하며 따라감
      const target = this.getFollowTarget();
      if (this.hasLastFollow) {
        const delta = target.clone().sub(this.lastFollowPos);
        this.camera.position.add(delta);
      }
      this.controls.target.copy(target);
      this.lastFollowPos.copy(target);
      this.hasLastFollow = true;
    }
  }

  private getFollowTarget(): THREE.Vector3 {
    // EngineSimulation이 등록하는 피스톤 위치 getter
    return CameraController.followTargetProvider
      ? CameraController.followTargetProvider(this.followCylinder)
      : this.controls.target.clone();
  }

  /** 실린더 추적 대상 위치 공급자 (엔진이 주입) */
  static followTargetProvider: ((cyl: number) => THREE.Vector3) | null = null;

  setFollow(cyl: number): void {
    this.followCylinder = cyl;
    this.hasLastFollow = false;
    this.transitioning = false;
  }
}
