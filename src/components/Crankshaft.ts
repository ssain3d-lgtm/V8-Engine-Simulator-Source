/**
 * 크랭크샤프트 — 90도 V8 Cross-plane 구조.
 *
 * - 크랭크핀 4개, 위상 [315°, 45°, 225°, 135°] (_axially 90도 간격 = cross-plane)
 * - 각 핀은 좌·우 뱅크 실린더 1개씩(총 8개)을 공유한다.
 * - 메인 저널 5개, 웹(원판+로브+카운터웨이트), 프런트 풀리, 뒤 플라이휠.
 * - 그룹 전체가 rotation.x = crankAngle 로 회전한다 (핀 로컬 방향각 φ + θ = 월드 위상).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getMaterials, cachedBox, cachedHexBolt, type MaterialSet } from './materials';
import { CRANK_RADIUS as r, PIN_X, PIN_PHASE_DEG, DEG } from '../core/constants';

const MAIN_JOURNAL_X = [-3.0, -1.5, 0, 1.5, 3.0];

/** Y축 지오메트리 → X축 방향 (캐시) */
const xRot = new Map<string, THREE.BufferGeometry>();
function cylX(rt: number, rb: number, h: number, seg = 20): THREE.BufferGeometry {
  const key = `x:${rt}:${rb}:${h}:${seg}`;
  let g = xRot.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, false);
    g.rotateZ(-Math.PI / 2); // (0,1,0) → (1,0,0)
    xRot.set(key, g);
  }
  return g;
}

/** Z축 방향 토러스 → X축 방향 (캐시) */
const torusX = new Map<string, THREE.BufferGeometry>();
function torusXGeo(radius: number, tube: number, seg = 10, tubular = 36): THREE.BufferGeometry {
  const key = `tx:${radius}:${tube}:${seg}:${tubular}`;
  let g = torusX.get(key);
  if (!g) {
    g = new THREE.TorusGeometry(radius, tube, seg, tubular);
    g.rotateY(Math.PI / 2); // 토러스 축 Z → X
    torusX.set(key, g);
  }
  return g;
}

export class Crankshaft {
  /** 엔진이 rotation.x에 crankAngle을 대입한다 — 매 프레임 이 각도 하나만 바뀐다 */
  readonly group: THREE.Group;
  /** 회전 방향 표시 gizmo (크랭크 그룹과 별개, 토글 가능) */
  readonly directionArrow: THREE.Group;
  private readonly mats: MaterialSet;

  constructor() {
    this.mats = getMaterials();
    this.group = new THREE.Group();
    this.group.name = 'crankshaft';

    this.buildMains();
    this.buildThrows();
    this.buildFront();
    this.buildFlywheel();
    this.directionArrow = this.buildDirectionArrow();
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    return mesh;
  }

  private buildMains(): void {
    const g = cylX(0.3, 0.3, 0.42, 24);
    for (const x of MAIN_JOURNAL_X) this.group.add(this.mesh(g, this.mats.steelDark, x));
  }

  private buildThrows(): void {
    const pinGeo = cylX(0.26, 0.26, 0.92, 20);
    const discGeo = cylX(0.62, 0.62, 0.13, 26);
    const lobeGeo = cachedBox(0.13, 0.85, 0.54);
    // 카운터웨이트: 축 방향 원기둥 섹터. rotateZ(-90°) 후 theta t는 (y,z)=(-Rsin t, Rcos t) —
    // t=90°가 -Y 방향이므로, 핀(+Y) 반대편 섹터는 t∈[10°,170°].
    // 반경 0.80: 피스톤 스커트 아래 가장자리(BDC, 반경 ~0.81 이상)와 간섭 방지.
    const cwGeo = new THREE.CylinderGeometry(0.8, 0.8, 0.13, 22, 1, false, 10 * DEG, 160 * DEG);
    cwGeo.rotateZ(-Math.PI / 2);

    for (let k = 0; k < 4; k++) {
      const phi = PIN_PHASE_DEG[k] * DEG;
      const x = PIN_X[k];

      // 크랭크핀 (로컬 방향각 φ, 반경 r)
      const pin = this.mesh(pinGeo, this.mats.steel, x, r * Math.cos(phi), r * Math.sin(phi));
      this.group.add(pin);

      // 웹 2개 (핀 양옆) — 각 웹은 φ 만큼 회전된 로컬 프레임
      for (const side of [-1, 1]) {
        const web = new THREE.Group();
        web.position.x = x + side * 0.38;
        web.rotation.x = phi;
        web.add(this.mesh(discGeo, this.mats.steelDark));
        const lobe = this.mesh(lobeGeo, this.mats.steelDark, 0, 0.28, 0);
        web.add(lobe);
        const cw = this.mesh(cwGeo, this.mats.steelDark);
        cw.castShadow = true;
        web.add(cw);
        this.group.add(web);
      }
    }
  }

  private buildFront(): void {
    // 프런트 스내우트 + 풀리 + 크랭크 볼트
    this.group.add(this.mesh(cylX(0.2, 0.2, 0.75, 18), this.mats.steelDark, -3.375));
    this.group.add(this.mesh(cylX(0.55, 0.55, 0.14, 28), this.mats.steel, -3.62));
    this.group.add(this.mesh(torusXGeo(0.52, 0.028), this.mats.steelDark, -3.585));
    this.group.add(this.mesh(torusXGeo(0.52, 0.028), this.mats.steelDark, -3.655));
    const noseBolt = this.mesh(cachedHexBolt(0.09, 0.09), this.mats.steel, -3.73);
    noseBolt.rotation.z = Math.PI / 2; // 육각 축을 X 방향으로
    this.group.add(noseBolt);
  }

  private buildFlywheel(): void {
    // 리어 플렌지 + 플라이휠 + 링기어(치차 36개 merged) + 마찰판 + 볼트 6개
    this.group.add(this.mesh(cylX(0.45, 0.45, 0.1, 22), this.mats.steelDark, 3.26));
    this.group.add(this.mesh(cylX(1.15, 1.15, 0.16, 40), this.mats.flywheel, 3.38));
    this.group.add(this.mesh(torusXGeo(1.18, 0.045, 10, 48), this.mats.steel, 3.38));
    this.group.add(this.mesh(cylX(1.02, 1.02, 0.035, 36), this.mats.steel, 3.478));

    // 링기어 치차
    const teeth: THREE.BufferGeometry[] = [];
    const toothGeo = new THREE.BoxGeometry(0.15, 0.055, 0.07);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const g = toothGeo.clone();
      // YZ 평면 반경 1.23에 배치, 접선 방향 — rotateX로 축 X 두께 유지
      m.makeRotationX(a);
      m.setPosition(3.38, 1.23 * Math.cos(a), 1.23 * Math.sin(a));
      g.applyMatrix4(m);
      teeth.push(g);
    }
    toothGeo.dispose();
    const gearRing = mergeGeometries(teeth);
    if (gearRing) {
      const ring = new THREE.Mesh(gearRing, this.mats.steel);
      ring.castShadow = true;
      this.group.add(ring);
    }

    // 플라이휠 볼트 6개 (볼트 원 r 0.55)
    const boltGeo = cachedHexBolt(0.05, 0.07);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = this.mesh(boltGeo, this.mats.steelDark, 3.48, 0.55 * Math.cos(a), 0.55 * Math.sin(a));
      b.rotation.z = Math.PI / 2;
      this.group.add(b);
    }
  }

  /**
   * 회전 방향 표시 gizmo — 풀리 앞쪽 YZ 평면에 호+화살촉.
   * θ가 증가하면 핀은 +Y → +Z 방향(앞에서 보면 시계 방향)으로 간다.
   */
  private buildDirectionArrow(): THREE.Group {
    const g = new THREE.Group();
    g.name = 'rotation-arrow';
    const R = 1.35;
    const a0 = 20 * DEG;
    const a1 = 110 * DEG;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = a0 + ((a1 - a0) * i) / 16;
      pts.push(new THREE.Vector3(0, R * Math.cos(a), R * Math.sin(a)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 24, 0.032, 8, false);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffa23a, toneMapped: false });
    g.add(new THREE.Mesh(tube, mat));

    // 화살촉: 끝점 접선 방향 (미분: (-sin a, cos a))
    const end = pts[pts.length - 1];
    const tangent = new THREE.Vector3(0, -Math.sin(a1), Math.cos(a1)).normalize();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 12), mat);
    cone.position.copy(end);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    g.add(cone);

    g.position.x = -3.95;
    return g;
  }
}
