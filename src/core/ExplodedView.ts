/**
 * Exploded View — 부품들이 각자 축 방향으로 부드럽게 분해/조립.
 * factor(0=조립, 1=분해)를 smoothstep 기반 등속 보간으로 수렴시킨다.
 * 정적 그룹은 position 오프셋, 피스톤·로드·크랭크는 스칼라 오프셋으로 엔진이 적용.
 */

import * as THREE from 'three';

interface Item {
  obj: THREE.Object3D;
  base: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export class ExplodedView {
  factor = 0;
  target = 0;
  items: Item[] = [];

  /** 피스톤 추가 변위량 (실린더 축 u 방향 — 엔진이 곱해 적용) */
  pistonLift = 0;
  /** 로드/크랭크 하강 변위량 */
  rodDrop = 0;

  private readonly speed = 1.8; // factor 변화 속도 (1/초)

  register(obj: THREE.Object3D, dir: THREE.Vector3, dist: number): void {
    this.items.push({ obj, base: obj.position.clone(), dir: dir.clone().normalize(), dist });
  }

  setTarget(t: number): void {
    this.target = Math.min(1, Math.max(0, t));
  }

  toggle(): void {
    this.setTarget(this.target > 0.5 ? 0 : 1);
  }

  update(dt: number): void {
    if (this.factor !== this.target) {
      const d = this.target - this.factor;
      const step = this.speed * dt;
      this.factor = Math.abs(d) <= step ? this.target : this.factor + Math.sign(d) * step;
    }
    const f = smoothstep(this.factor);
    for (const it of this.items) {
      it.obj.position.copy(it.base).addScaledVector(it.dir, it.dist * f);
    }
    this.pistonLift = 0.55 * f;
    this.rodDrop = 0.95 * f;
  }
}
