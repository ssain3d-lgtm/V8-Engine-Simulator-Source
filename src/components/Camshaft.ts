/**
 * 캠샤프트 (뱅크당 1개, 총 2개) — OHC 구조.
 *
 * 회전각 = 크랭크각의 정확히 1/2. 캠 그룹은 뱅크 프레임(기울기 포함)의 자식으로 두고
 * rotation.x = camAngle 을 대입한다.
 *
 * 로브 위상 유도: 로브의 로컬 방향각 ψ + 캠각 A가 최대 리프트 시점에 밸브 방향(아래, 180°)을
 * 가리켜야 한다. A = θ/2 이고 최대 리프트는 θ = fire + 270(배기) 또는 fire + 450(흡기)이므로
 *   ψ_exh = 180 - (fire + 270)/2 = 45 - fire/2
 *   ψ_int = 180 - (fire + 450)/2 = -45 - fire/2   (단위: 도)
 */

import * as THREE from 'three';
import { getMaterials, cachedSphere, type MaterialSet } from './materials';
import { FIRE_ANGLE, DEG, cylAxisX } from '../core/constants';

/** Y축 → X축 지오메트리 (캐시) */
const xRot = new Map<string, THREE.BufferGeometry>();
function cylX(rt: number, rb: number, h: number, seg = 18): THREE.BufferGeometry {
  const key = `cx:${rt}:${rb}:${h}:${seg}`;
  let g = xRot.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, false);
    g.rotateZ(-Math.PI / 2);
    xRot.set(key, g);
  }
  return g;
}

export const CAM_Y = 3.95; // 뱅크 프레임 기준 캠 중심 높이 (ySeat 2.66 + 1.29)

export class Camshaft {
  readonly group: THREE.Group;
  private readonly mats: MaterialSet;

  /** 이 캠샤프트가 담당하는 실린더 번호 목록 (예: 좌 뱅크 [1,3,5,7]) */
  readonly cylinders: number[];

  constructor(cylinders: number[]) {
    this.cylinders = cylinders;
    this.mats = getMaterials();
    this.group = new THREE.Group();
    this.group.name = 'camshaft';
    this.group.position.set(0, CAM_Y, 0);

    // 캠샤프트 축
    const shaft = new THREE.Mesh(cylX(0.125, 0.125, 5.7, 18), this.mats.steel);
    shaft.castShadow = true;
    this.group.add(shaft);

    // 베어링 저널 5개
    const journalGeo = cylX(0.17, 0.17, 0.12, 18);
    for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) {
      const j = new THREE.Mesh(journalGeo, this.mats.steelDark);
      j.position.x = x;
      this.group.add(j);
    }

    // 프런트 스프로켓
    const sprocket = new THREE.Mesh(cylX(0.34, 0.34, 0.07, 26), this.mats.steelDark);
    sprocket.position.x = -2.95;
    this.group.add(sprocket);

    // 로브: 실린더당 흡기 1 + 배기 1 (흡기 x-0.26, 배기 x+0.26 — 밸브 축방향 오프셋과 일치)
    const baseGeo = cylX(0.16, 0.16, 0.14, 20);
    const noseGeo = cylX(0.075, 0.075, 0.115, 14);
    const tipGeo = cachedSphere(0.075, 12);
    for (const cyl of cylinders) {
      const fire = FIRE_ANGLE[cyl - 1];
      const xBase = cylAxisX(cyl);
      this.addLobe(xBase - 0.26, -45 - fire / 2, baseGeo, noseGeo, tipGeo, 'intake');
      this.addLobe(xBase + 0.26, 45 - fire / 2, baseGeo, noseGeo, tipGeo, 'exhaust');
    }
  }

  private addLobe(
    x: number,
    psiDeg: number,
    baseGeo: THREE.BufferGeometry,
    noseGeo: THREE.BufferGeometry,
    tipGeo: THREE.BufferGeometry,
    kind: 'intake' | 'exhaust',
  ): void {
    const lobe = new THREE.Group();
    lobe.name = `lobe-${kind}`;
    lobe.position.x = x;
    lobe.rotation.x = psiDeg * DEG;

    const base = new THREE.Mesh(baseGeo, this.mats.steel);
    base.castShadow = true;
    const nose = new THREE.Mesh(noseGeo, this.mats.steel);
    nose.position.y = 0.1475; // 중심에서 0.09 ~ 0.205
    const tip = new THREE.Mesh(tipGeo, this.mats.steel);
    tip.position.y = 0.205; // 노즈 끝 반경 0.28 = 기어반경 0.16 + 최대리프트 0.12
    lobe.add(base, nose, tip);
    this.group.add(lobe);
  }

  /** 캠각(라디안) 대입 — 엔진이 매 프레임 크랭크각/2 를 전달 */
  setAngle(camRad: number): void {
    this.group.rotation.x = camRad;
  }
}
