/**
 * 커넥팅로드 — 로컬 좌표: 원점 = 빅엔드 중심(크랭크핀 위), +Y = 스몰엔드 방향.
 * 빅엔드 베어링 bore 축은 로컬 X — 로드는 X축 주위로만 회전하므로
 * bore 축은 크랭크핀 축과 평행을 유지한다.
 * 중심 간 거리(빅엔드~스몰엔드) = ROD_LENGTH 이며 회전 내내 일정하다.
 */

import * as THREE from 'three';
import {
  getMaterials,
  cachedBoreTube,
  cachedBox,
  cachedHexBolt,
  type MaterialSet,
} from './materials';
import { ROD_LENGTH, ROD_BIGEND_OFFSET } from '../core/constants';
import type { CylinderKinematics } from '../core/EngineKinematics';

const L = ROD_LENGTH;

/** Y축 방향 지오메트리를 X축 방향으로 회전 (캐시 — 반복 생성 금지) */
const xRotCache = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
function alongX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = xRotCache.get(g);
  if (hit) return hit;
  const c = g.clone();
  c.rotateZ(-Math.PI / 2); // (0,1,0) → (1,0,0)
  xRotCache.set(g, c);
  return c;
}

export class ConnectingRod {
  readonly group: THREE.Group;
  readonly cyl: number;
  /** 축방향 오프셋: 공유 크랭크핀 위 좌·우 로드 간 축방향 간섭 방지 */
  readonly axialOffset: number;

  constructor(cyl: number) {
    this.cyl = cyl;
    const mats: MaterialSet = getMaterials();
    this.group = new THREE.Group();
    this.group.name = `rod-${cyl}`;

    // 좌 뱅크(홀수)는 -X 방향, 우 뱅크(짝수)는 +X 방향으로 오프셋
    this.axialOffset = (cyl % 2 === 1 ? -1 : 1) * ROD_BIGEND_OFFSET;

    // ── 빅엔드: 크랭크핀을 감싸는 눈 (bore 축 = 로컬 X) ──
    const bigEye = new THREE.Mesh(alongX(cachedBoreTube(0.26, 0.085, 0.22, 24)), mats.steel);
    bigEye.castShadow = true;

    // 베어링 라이너 (구릿빛 브론즈 합금)
    const liner = new THREE.Mesh(alongX(cachedBoreTube(0.252, 0.014, 0.23, 24)), mats.bearing);

    // 빅엔드 캡 볼트 2개 (로드 축과 나란히, 캡 분리면 양옆)
    const boltGeo = cachedHexBolt(0.038, 0.3);
    const boltA = new THREE.Mesh(boltGeo, mats.steelDark);
    boltA.position.set(0, -0.05, -0.28);
    const boltB = new THREE.Mesh(boltGeo, mats.steelDark);
    boltB.position.set(0, -0.05, 0.28);

    // ── 로드 몸체 (I-beam: 웹 + 플렌지 2) ──
    const shankH = L - 0.62;
    const shankY = 0.3 + shankH / 2;
    const web = new THREE.Mesh(cachedBox(0.062, shankH, 0.17), mats.steel);
    web.position.y = shankY;
    web.castShadow = true;
    const flangeGeo = cachedBox(0.15, shankH, 0.042);
    const flangeA = new THREE.Mesh(flangeGeo, mats.steel);
    flangeA.position.set(0, shankY, 0.105);
    const flangeB = new THREE.Mesh(flangeGeo, mats.steel);
    flangeB.position.set(0, shankY, -0.105);

    // ── 스몰엔드: 피스톤 핀 눈 (bore 축 = 로컬 X), y = L ──
    const smallEye = new THREE.Mesh(alongX(cachedBoreTube(0.088, 0.062, 0.2, 20)), mats.steel);
    smallEye.position.y = L;

    this.group.add(bigEye, liner, boltA, boltB, web, flangeA, flangeB, smallEye);
  }

  /** 기구학 결과 적용: 빅엔드 = 크랭크핀(+축방향 오프셋), 회전 = rodRotationX (extra: 분해 오프셋) */
  applyKinematics(k: CylinderKinematics, extra?: THREE.Vector3): void {
    this.group.position.set(
      k.crankPin.x + this.axialOffset + (extra ? extra.x : 0),
      k.crankPin.y + (extra ? extra.y : 0),
      k.crankPin.z + (extra ? extra.z : 0),
    );
    this.group.rotation.x = k.rodRotationX;
  }
}
