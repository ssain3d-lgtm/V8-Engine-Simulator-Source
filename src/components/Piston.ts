/**
 * 피스톤 — 로컬 좌표: 원점 = 피스톤 핀, +Y = 실린더 축(크라운 방향).
 * 구성: 크라운, 링 벨트, 링 3개(홈 위), 스커트(속이 빈 관), 내부 Floor, 피스톤 핀.
 * 운동: 실린더 중심축을 따라 정확히 왕복 (기구학 결과가 매 프레임 적용됨).
 */

import * as THREE from 'three';
import { getMaterials, cachedCylinder, cachedBoreTube, cachedTorus, type MaterialSet } from './materials';
import { PISTON_RADIUS, cylBankAngle } from '../core/constants';
import type { CylinderKinematics } from '../core/EngineKinematics';

const CROWN_TOP = 0.3; // 핀 기준 크라운 윗면
const SKIRT_BOTTOM = -0.42;

export class Piston {
  readonly group: THREE.Group;
  readonly cyl: number;
  private readonly mats: MaterialSet;

  constructor(cyl: number) {
    this.cyl = cyl;
    this.mats = getMaterials();
    this.group = new THREE.Group();
    this.group.name = `piston-${cyl}`;

    const R = PISTON_RADIUS;

    // 크라운 + 링 벨트 (solid 원통, y 0.02 ~ CROWN_TOP)
    const crown = new THREE.Mesh(cachedCylinder(R, R, CROWN_TOP - 0.02, 28), this.mats.piston);
    crown.position.y = (CROWN_TOP + 0.02) / 2;
    crown.castShadow = true;

    // 링 3개 — 벨트보다 살짝 튀어나온 토러스 (압축링 2 + 유링 1)
    const ringGeo = cachedTorus(R + 0.004, 0.017, 8, 28);
    const ringYs = [0.245, 0.185, 0.115];
    const rings: THREE.Mesh[] = ringYs.map((y) => {
      const m = new THREE.Mesh(ringGeo, this.mats.ring);
      m.rotation.x = Math.PI / 2; // 토러스 평면을 XZ(수평)으로
      m.position.y = y;
      return m;
    });

    // 스커트 — 속이 빈 관 (아래는 열려 있음)
    const skirt = new THREE.Mesh(
      cachedBoreTube(R - 0.055, 0.055, 0.44, 28),
      this.mats.piston,
    );
    skirt.position.y = SKIRT_BOTTOM + 0.22;
    skirt.castShadow = true;

    // 스커트 내부 바닥 (크랭크케이스 쪽에서 들여다보이므로)
    const floorGeo = new THREE.CircleGeometry(R - 0.05, 24);
    floorGeo.rotateX(Math.PI / 2); // 아래를 향해
    const floor = new THREE.Mesh(floorGeo, this.mats.aluminumDark);
    floor.position.y = 0.02;

    // 피스톤 핀 — X축 방향
    const pinGeo = cachedCylinder(0.085, 0.085, 0.66, 16);
    pinGeo.rotateZ(Math.PI / 2);
    const pin = new THREE.Mesh(pinGeo, this.mats.steel);
    // 핀 끝 와셔(슬라이딩 버시)
    const bushGeo = cachedCylinder(0.105, 0.105, 0.06, 16);
    bushGeo.rotateZ(Math.PI / 2);
    const bushL = new THREE.Mesh(bushGeo, this.mats.bearing);
    bushL.position.x = -0.3;
    const bushR = new THREE.Mesh(bushGeo, this.mats.bearing);
    bushR.position.x = 0.3;

    this.group.add(crown, ...rings, skirt, floor, pin, bushL, bushR);

    // 뱅크각 고정 회전 (피스톤은 크랭크와 함께 회전하지 않고 병진만)
    this.group.rotation.x = cylBankAngle(cyl);
  }

  /** 기구학 결과 적용 (extra: 분해 오프셋 등 추가 변량) */
  applyKinematics(k: CylinderKinematics, extra?: THREE.Vector3): void {
    this.group.position.copy(k.pistonPin);
    if (extra) this.group.position.add(extra);
  }
}
