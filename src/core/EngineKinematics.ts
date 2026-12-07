/**
 * 엔진 기구학 — 슬라이더-크랭크 관계식.
 *
 * 모든 부품의 위치는 오직 크랭크각 θ 하나에서 결정된다 (단일 진실 공급원).
 * 실린더 중심축 단위벡터 u, 수직벡터 v, 크랭크핀 위치 q(크랭크 중심 기준)일 때
 * 피스톤 핀의 축방향 위치 s:
 *
 *   s = dot(q, u) + sqrt(L² - dot(q, v)²)
 *
 * 크랭크핀은 YZ 평면(크랭크축에 수직인 평면) 위에서 공전하므로 q의 축방향(X) 성분은
 * 기구학에 영향을 주지 않는다. 실린더 중심축은 크랭크핀의 축방향 위치 x를 지나간다.
 */

import * as THREE from 'three';
import {
  CRANK_RADIUS as r,
  ROD_LENGTH as L,
  cylBankAngle,
  cylPinPhase,
  cylAxisX,
} from './constants';

/** 실린더별 기구학 결과 (재사용 버퍼) */
export interface CylinderKinematics {
  /** 실린더 번호 (1~8) */
  cyl: number;
  /** 크랭크핀 중심 (월드) */
  crankPin: THREE.Vector3;
  /** 피스톤 핀 중심 (월드) */
  pistonPin: THREE.Vector3;
  /** 피스톤 핀의 실린더 축방향 위치 s (크랭크 중심 기준) */
  s: number;
  /** 피스톤 축방향 속도 ds/dθ (크랭크 라디안당) */
  dsdTheta: number;
  /** 커넥팅로드 방향 (빅엔드 → 스몰엔드, 정규화) */
  rodDir: THREE.Vector3;
  /** 커넥팅로드 X축 회전각 (라디안) — 로드는 로컬 +Y 방향이 rodDir을 가리킴 */
  rodRotationX: number;
  /** 실린더 중심축 단위벡터 */
  u: THREE.Vector3;
}

/** 새 기구학 버퍼 생성 (테스트·검증용) */
export function makeKinematicsBuffer(cyl: number): CylinderKinematics {
  return {
    cyl,
    crankPin: new THREE.Vector3(),
    pistonPin: new THREE.Vector3(),
    s: 0,
    dsdTheta: 0,
    rodDir: new THREE.Vector3(),
    rodRotationX: 0,
    u: new THREE.Vector3(),
  };
}

const _u = new THREE.Vector3();

/**
 * 크랭크각 θ(라디안)에서 실린더 cyl의 기구학 전체를 계산한다.
 * out 버퍼에 담아 반환 (매 프레임 할당 방지).
 */
export function solveCylinder(cyl: number, theta: number, out: CylinderKinematics): CylinderKinematics {
  const beta = cylBankAngle(cyl);
  const phi = cylPinPhase(cyl);
  const x = cylAxisX(cyl);

  _u.set(0, Math.cos(beta), Math.sin(beta));

  // 크랭크핀 2D 방향각: a = θ + φ (YZ 평면, +Y에서 +Z 방향으로 측정)
  const a = theta + phi;
  const ca = Math.cos(a);
  const sa = Math.sin(a);

  // ψ = 핀 위상 - 뱅크각. q·u = r·cos ψ, q·v = r·sin ψ
  const psi = a - beta;
  const qu = r * Math.cos(psi);
  const qv = r * Math.sin(psi);

  // 슬라이더-크랭크: s = qu + sqrt(L² - qv²)
  const under = L * L - qv * qv;
  const s = qu + Math.sqrt(Math.max(under, 1e-9));

  // ds/dθ = -r·sin ψ - r²·sin ψ·cos ψ / sqrt(L² - r² sin²ψ)
  const dsdTheta =
    -r * Math.sin(psi) - (r * r * Math.sin(psi) * Math.cos(psi)) / Math.sqrt(Math.max(under, 1e-9));

  // 크랭크핀 월드 위치: (x, r·cos a, r·sin a)
  out.crankPin.set(x, r * ca, r * sa);

  // 피스톤 핀 월드 위치: (x, 0, 0) + s·u
  out.pistonPin.set(x, s * _u.y, s * _u.z);
  out.s = s;
  out.dsdTheta = dsdTheta;
  out.u.copy(_u);

  // 커넥팅로드 방향: q → pistonPin
  out.rodDir
    .set(out.pistonPin.x - out.crankPin.x, out.pistonPin.y - out.crankPin.y, out.pistonPin.z - out.crankPin.z)
    .normalize();
  // rodDir는 YZ 평면 벡터 → 로컬 +Y 정렬은 X축 회전 하나로 충분
  out.rodRotationX = Math.atan2(out.rodDir.z, out.rodDir.y);

  return out;
}

/** 피스톤 왕복 범위 (sMin = BDC, sMax = TDC) */
export function strokeRange(): { sMin: number; sMax: number } {
  return { sMin: L - r, sMax: L + r };
}

/** 특정 크랭크각에서 모든 실린더의 기구학 계산 (자동화 검증용) */
export function solveAll(theta: number): CylinderKinematics[] {
  const arr: CylinderKinematics[] = [];
  for (let cyl = 1; cyl <= 8; cyl++) {
    arr.push(solveCylinder(cyl, theta, makeKinematicsBuffer(cyl)));
  }
  return arr;
}
