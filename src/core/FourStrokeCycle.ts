/**
 * 4행정 사이클 — 크랭크각을 720도 사이클로 나누어 각 실린더의 행정과
 * 점화 시점, 캠 위상을 결정한다.
 *
 * cycle_i = (θ - fire_i) mod 720
 *   [0,180)   폭발(동력) — 0°(TDC)에서 점화
 *   [180,360) 배기
 *   [360,540) 흡기
 *   [540,720) 압축
 */

import {
  FIRE_ANGLE,
  FIRING_ORDER,
  STROKE_POWER,
  STROKE_EXHAUST,
  STROKE_INTAKE,
  STROKE_COMPRESSION,
  EXHAUST_WINDOW,
  INTAKE_WINDOW,
  valveLift,
  VALVE_MAX_LIFT,
} from './constants';

/** cycle각(0~720) → 행정 상수 */
export function strokeOfCycle(cycleDeg: number): number {
  const c = ((cycleDeg % 720) + 720) % 720;
  if (c < 180) return STROKE_POWER;
  if (c < 360) return STROKE_EXHAUST;
  if (c < 540) return STROKE_INTAKE;
  return STROKE_COMPRESSION;
}

/** 실린더의 cycle각 (0~720) */
export function cycleOf(cyl: number, crankDeg: number): number {
  return (((crankDeg - FIRE_ANGLE[cyl - 1]) % 720) + 720) % 720;
}

/** 현재 크랭크각(0~720)에서 점화 중인 실린더: cycle각이 0 근방(±점화(windowDeg))인 실린더 */
export function firingCylinderAt(crankDeg: number, windowDeg = 25): number {
  const c720 = ((crankDeg % 720) + 720) % 720;
  for (let i = 0; i < FIRING_ORDER.length; i++) {
    const fire = (i * 90) % 720; // 점화 순서 i번째는 크랭크각 i·90°
    let d = Math.abs(c720 - fire);
    if (d > 360) d = 720 - d;
    if (d <= windowDeg) return FIRING_ORDER[i];
  }
  return 0; // 점화 창 밖
}

/** 실린더의 배기 밸브 리프트 */
export function exhaustLift(cyl: number, crankDeg: number): number {
  return valveLift(crankDeg, FIRE_ANGLE[cyl - 1], EXHAUST_WINDOW);
}

/** 실린더의 흡기 밸브 리프트 */
export function intakeLift(cyl: number, crankDeg: number): number {
  return valveLift(crankDeg, FIRE_ANGLE[cyl - 1], INTAKE_WINDOW);
}

/** 실린더의 압축 정도 (0~1): 압축행정에서 TDC에 가까울수록 1 — 점화 직전 시각효과용 */
export function compressionRatio(cyl: number, crankDeg: number): number {
  const c = cycleOf(cyl, crankDeg);
  if (c < 540) return 0;
  const t = (c - 540) / 180; // 0(흡기→압축 TDC) → 1(점화 직전)
  return t;
}

/** 실린더의 점화 여부: 폭발행정 초기(0~30도) */
export function isIgniting(cyl: number, crankDeg: number): boolean {
  const c = cycleOf(cyl, crankDeg);
  return c < 30;
}

export { VALVE_MAX_LIFT };
