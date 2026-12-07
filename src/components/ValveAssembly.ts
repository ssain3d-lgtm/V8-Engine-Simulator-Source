/**
 * 밸브 어셈블리 (1개) — 뱅크 프레임 로컬 좌표에서 구성된다.
 * 원점 기준: ySeat = 밸브 좌(씨트) 평면 높이. y가 실린더 축 방향(+위).
 *
 * 움직이는 부품(moving): 밸브 헤드, 스템, 스프링 시트 와셔, 리테이너, 버킷 태페트.
 * 스프링은 헤드(블록)에 고정 — 밸브가 열릴 때 리테이너가 눌러 압축된다.
 *
 * 치수 정합: 버킷 윗면 y = ySeat + 1.13, 캠 기어 반경 0.16 → 캠 중심 y = ySeat + 1.29.
 * 캠 노즈 끝 반경 = 0.16 + VALVE_MAX_LIFT(0.12) = 0.28 → 최대 리프트 시 노즈 끝이
 * 열린 버킷 윗면(ySeat + 1.01)에 정확히 접한다.
 */

import * as THREE from 'three';
import { getMaterials, cachedCylinder, type MaterialSet } from './materials';
import { VALVE_MAX_LIFT } from '../core/constants';

const SPRING_LEN = 0.28;
const SPRING_Y0 = 0.645; // 시트 와셔 위 (밸브 로컬)

/** 밸브 스프링 나선 지오메트리 (하단이 y=0 — scale.y로 압축 표현) */
const springCache = new Map<string, THREE.TubeGeometry>();
export function springGeometry(radius = 0.082, wire = 0.017, len = SPRING_LEN, coils = 5.5): THREE.TubeGeometry {
  const key = `${radius}:${wire}:${len}:${coils}`;
  let g = springCache.get(key);
  if (!g) {
    const pts: THREE.Vector3[] = [];
    const n = 110;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const ang = t * Math.PI * 2 * coils;
      pts.push(new THREE.Vector3(radius * Math.cos(ang), t * len, radius * Math.sin(ang)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    g = new THREE.TubeGeometry(curve, 120, wire, 6, false);
    springCache.set(key, g);
  }
  return g;
}

export type ValveKind = 'intake' | 'exhaust';

export class ValveAssembly {
  /** 움직이는 부품 그룹 (리프트만큼 -y 방향으로 평행이동) */
  readonly moving: THREE.Group;
  /** 스프링 (고정, scale.y 만 변함) */
  readonly spring: THREE.Mesh;
  readonly cyl: number;
  readonly kind: ValveKind;
  private readonly ySeat: number;

  constructor(cyl: number, kind: ValveKind, x: number, ySeat: number) {
    this.cyl = cyl;
    this.kind = kind;
    this.ySeat = ySeat;
    const mats: MaterialSet = getMaterials();

    this.moving = new THREE.Group();
    this.moving.name = `valve-${cyl}-${kind}`;
    this.moving.position.set(x, ySeat, 0);

    // 밸브 헤드: 좌면 y=0, 아래로 볼록한 접시 — 흡기는 밝은 강철색, 배기는 열변색(구릿빛)
    const headMat = kind === 'intake' ? mats.valveHead : mats.exhaust;
    const head = new THREE.Mesh(cachedCylinder(0.185, 0.215, 0.05, 22), headMat);
    head.position.y = 0.025;
    const headCone = new THREE.Mesh(cachedCylinder(0.05, 0.17, 0.08, 18), headMat);
    headCone.position.y = 0.09;

    // 스템
    const stem = new THREE.Mesh(cachedCylinder(0.032, 0.032, 0.99, 12), mats.valveStem);
    stem.position.y = 0.525;

    // 스프링 하단 와셔 (헤드에 안착 — 움직이는 그룹에 속지만 시각적으로 시트)
    const washer = new THREE.Mesh(cachedCylinder(0.095, 0.095, 0.022, 18), mats.steel);
    washer.position.y = 0.634;

    // 리테이너 + 키핑
    const retainer = new THREE.Mesh(cachedCylinder(0.078, 0.062, 0.035, 16), mats.steelDark);
    retainer.position.y = 0.945;
    const collar = new THREE.Mesh(cachedCylinder(0.045, 0.045, 0.03, 12), mats.steelDark);
    collar.position.y = 0.975;

    // 버킷 태페트 (캠 로브가 직접 누르는 컵)
    const bucket = new THREE.Mesh(cachedCylinder(0.145, 0.145, 0.13, 22), mats.steelDark);
    bucket.position.y = 1.065;
    bucket.castShadow = true;

    this.moving.add(head, headCone, stem, washer, retainer, collar, bucket);

    // 스프링 — 별도 그룹에 추가 (헤드 고정)
    this.spring = new THREE.Mesh(springGeometry(), mats.spring);
    this.spring.position.set(x, ySeat + SPRING_Y0, 0);
  }

  /** 리프트 적용: 밸브를 -y(연소실 방향)로 내리고 스프링을 압축 */
  setLift(lift: number): void {
    const l = Math.min(VALVE_MAX_LIFT, Math.max(0, lift));
    this.moving.position.y = this.ySeat - l;
    this.spring.scale.y = (SPRING_LEN - l) / SPRING_LEN;
  }
}
