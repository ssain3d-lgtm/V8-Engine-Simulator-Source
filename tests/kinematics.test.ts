/**
 * 기구학·4행정 사이클 자동화 검증 (지시서 5항 "필수 검증 조건").
 *
 * 1. 모든 피스톤이 실린더 중심축을 벗어나지 않을 것
 * 2. 커넥팅로드 양 끝이 실제 핀 중심에 정확히 연결될 것
 * 3. 로드 중심 간 길이가 회전 중 일정할 것
 * 4. 크랭크핀과 저널의 위상 관계가 Cross-plane 구조와 일치할 것
 * 5. 720도 동안 각 실린더가 정확히 1회의 폭발행정을 수행할 것
 * 6. 점화 간격과 크랭크 기구의 실제 TDC가 일치할 것
 * (+ 점화 순서 1-8-4-3-6-5-7-2, 밸브 리프트 범위, 밸브-피스톤 간섭 안전)
 */

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  solveCylinder,
  makeKinematicsBuffer,
  strokeRange,
} from '../src/core/EngineKinematics';
import {
  CRANK_RADIUS,
  ROD_LENGTH,
  ROD_BIGEND_OFFSET,
  PISTON_RADIUS,
  BORE_RADIUS,
  PIN_X,
  PIN_PHASE_DEG,
  CYL_PIN,
  CYL_BANK,
  FIRING_ORDER,
  FIRE_ANGLE,
  cylAxisX,
  cylBankAngle,
  cylPinPhase,
  cylAxisU,
  valveLift,
  EXHAUST_WINDOW,
  INTAKE_WINDOW,
  VALVE_MAX_LIFT,
  STROKE_POWER,
} from '../src/core/constants';
import { cycleOf, strokeOfCycle, firingCylinderAt } from '../src/core/FourStrokeCycle';

const DEG = Math.PI / 180;
const EPS = 1e-9;

/** 실린더 축 방향에 수직인 성분 크기 (중심축 이탈 정도) */
function axisDeviation(pin: THREE.Vector3, cyl: number): number {
  const u = cylAxisU(cyl);
  const ux = pin.x - cylAxisX(cyl);
  const uy = pin.y;
  const uz = pin.z;
  // u는 X성분이 0 → 수직 성분 = pin - (pin·u)u - (x성분)x̂
  const du = ux * u[0] + uy * u[1] + uz * u[2];
  const px = ux - du * u[0];
  const py = uy - du * u[1];
  const pz = uz - du * u[2];
  return Math.sqrt(px * px + py * py + pz * pz);
}

describe('조건 1: 피스톤 중심축 유지', () => {
  it('720도 전 범위에서 피스톤 핀이 실린더 중심축 위에 있다', () => {
    const buf = makeKinematicsBuffer(1);
    for (let cyl = 1; cyl <= 8; cyl++) {
      for (let deg = 0; deg < 720; deg += 3) {
        solveCylinder(cyl, deg * DEG, buf);
        expect(axisDeviation(buf.pistonPin, cyl)).toBeLessThan(1e-12);
        expect(buf.pistonPin.x).toBeCloseTo(cylAxisX(cyl), 12);
      }
    }
  });

  it('피스톤이 보어보다 작다 (라디얼 간섭 없음)', () => {
    expect(PISTON_RADIUS).toBeLessThan(BORE_RADIUS);
  });
});

describe('조건 2·3: 커넥팅로드 연결 및 길이 일정', () => {
  it('로드 방향 벡터와 빅엔드-스몰엔드 거리가 정확히 ROD_LENGTH', () => {
    const buf = makeKinematicsBuffer(1);
    for (let cyl = 1; cyl <= 8; cyl++) {
      for (let deg = 0; deg < 720; deg += 2.5) {
        solveCylinder(cyl, deg * DEG, buf);
        // 크랭크핀 → 피스톤 핀 거리 = L (축방향 오프셋은 핀 축 위이므로 YZ 유클리드 거리로 검증)
        const d = buf.pistonPin.clone().sub(buf.crankPin);
        expect(d.length()).toBeCloseTo(ROD_LENGTH, 9);
        // rodDir 정규화 확인
        expect(buf.rodDir.length()).toBeCloseTo(1, 9);
        // rodDir이 실제 빅엔드→스몰엔드 방향과 일치
        expect(buf.rodDir.dot(d.clone().normalize())).toBeCloseTo(1, 9);
      }
    }
  });

  it('공유 핀 위 좌·우 빅엔드 축방향 간섭 없음', () => {
    // 좌 로드(-0.16) · 우 로드(+0.16), 빅엔드 폭 0.22 → 간극 0.10
    const bigEndWidth = 0.22;
    const gap = 2 * ROD_BIGEND_OFFSET - bigEndWidth;
    expect(gap).toBeGreaterThan(0);
  });
});

describe('조건 4: Cross-plane 크랭크 위상', () => {
  it('크랭크핀 4개의 위상이 90도 간격이다', () => {
    const sorted = [...PIN_PHASE_DEG].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      expect((sorted[i] - sorted[i - 1] + 360) % 360).toBe(90);
    }
  });

  it('핀별 실린더 쌍이 좌·우 각 1개씩 (8실린더/4핀)', () => {
    for (let k = 0; k < 4; k++) {
      const onPin = [1, 2, 3, 4, 5, 6, 7, 8].filter((c) => CYL_PIN[c - 1] === k);
      expect(onPin.length).toBe(2);
      const banks = onPin.map((c) => CYL_BANK[c - 1]);
      expect(banks.sort()).toEqual(['L', 'R']);
    }
  });

  it('각 실린더의 TDC가 (뱅크각 - 핀위상)과 일치하고 s 최댓값 = L + r', () => {
    const buf = makeKinematicsBuffer(1);
    for (let cyl = 1; cyl <= 8; cyl++) {
      const tdcDeg = ((cylBankAngle(cyl) / DEG - cylPinPhase(cyl) / DEG) % 360 + 360) % 360;
      // TDC에서 s = L + r (피스톤 최상점)
      solveCylinder(cyl, tdcDeg * DEG, buf);
      const { sMax } = strokeRange();
      expect(buf.s).toBeCloseTo(sMax, 9);
      expect(sMax).toBeCloseTo(ROD_LENGTH + CRANK_RADIUS, 12);
      // BDC 확인 (TDC + 360도에서 아님 — 180도 뒤): s = L - r
      solveCylinder(cyl, (tdcDeg + 180) * DEG, buf);
      expect(buf.s).toBeCloseTo(strokeRange().sMin, 9);
    }
  });

  it('크랭크핀 축방향 위치가 PIN_X와 일치 (핀 공유 기하)', () => {
    const buf = makeKinematicsBuffer(1);
    for (let cyl = 1; cyl <= 8; cyl++) {
      solveCylinder(cyl, 0.37, buf);
      expect(buf.crankPin.x).toBeCloseTo(PIN_X[CYL_PIN[cyl - 1]], 12);
    }
  });
});

describe('조건 5: 720도당 폭발행정 1회', () => {
  it('각 실린더의 cycle각이 0~720을 한 바퀴 돌며 폭발행정은 정확히 180도', () => {
    for (let cyl = 1; cyl <= 8; cyl++) {
      let powerCount = 0;
      for (let deg = 0; deg < 720; deg += 1) {
        if (strokeOfCycle(cycleOf(cyl, deg)) === STROKE_POWER) powerCount++;
      }
      expect(powerCount).toBe(180);
    }
  });

  it('cycle 0 = 점화 TDC (폭발 행정 시작)', () => {
    for (let cyl = 1; cyl <= 8; cyl++) {
      const fireDeg = FIRE_ANGLE[cyl - 1];
      expect(cycleOf(cyl, fireDeg)).toBe(0);
      expect(strokeOfCycle(0)).toBe(STROKE_POWER);
    }
  });
});

describe('조건 6: 점화 간격과 TDC 일치 + 점화 순서', () => {
  it('점화각은 90도 간격 8개 (0~630)', () => {
    const sorted = [...FIRE_ANGLE].sort((a, b) => a - b);
    expect(sorted).toEqual([0, 90, 180, 270, 360, 450, 540, 630]);
  });

  it('점화각 정렬 → 점화 순서 1-8-4-3-6-5-7-2', () => {
    const byAngle = [...Array(8)].map((_, i) => i + 1).sort((a, b) => FIRE_ANGLE[a - 1] - FIRE_ANGLE[b - 1]);
    expect(byAngle).toEqual(FIRING_ORDER);
  });

  it('각 실린더 점화각 mod 360 = 해당 실린더의 TDC각', () => {
    for (let cyl = 1; cyl <= 8; cyl++) {
      const tdcDeg = ((cylBankAngle(cyl) / DEG - cylPinPhase(cyl) / DEG) % 360 + 360) % 360;
      expect(FIRE_ANGLE[cyl - 1] % 360).toBe(tdcDeg);
    }
  });

  it('점화 시점에 피스톤이 실제 TDC (s = L + r)', () => {
    const buf = makeKinematicsBuffer(1);
    for (let cyl = 1; cyl <= 8; cyl++) {
      const fireRad = FIRE_ANGLE[cyl - 1] * DEG;
      solveCylinder(cyl, fireRad, buf);
      expect(buf.s).toBeCloseTo(ROD_LENGTH + CRANK_RADIUS, 9);
    }
  });

  it('firingCylinderAt이 점화 순서대로 실린더를 반환', () => {
    for (let k = 0; k < 8; k++) {
      const at = (k * 90) % 720;
      expect(firingCylinderAt(at, 5)).toBe(FIRING_ORDER[k]);
      expect(firingCylinderAt(at + 45, 5)).toBe(0); // 사이점화 지점
    }
  });
});

describe('밸브 리프트 안전', () => {
  it('리프트는 [0, VALVE_MAX_LIFT] 범위', () => {
    for (let cyl = 1; cyl <= 8; cyl++) {
      for (let deg = 0; deg < 720; deg += 2) {
        const lE = valveLift(deg, FIRE_ANGLE[cyl - 1], EXHAUST_WINDOW);
        const lI = valveLift(deg, FIRE_ANGLE[cyl - 1], INTAKE_WINDOW);
        expect(lE).toBeGreaterThanOrEqual(0);
        expect(lE).toBeLessThanOrEqual(VALVE_MAX_LIFT + EPS);
        expect(lI).toBeGreaterThanOrEqual(0);
        expect(lI).toBeLessThanOrEqual(VALVE_MAX_LIFT + EPS);
      }
    }
  });

  it('폭발 TDC(cycle 0)에서 양 밸브 닫힘 (점화 혼란 없음)', () => {
    for (let cyl = 1; cyl <= 8; cyl++) {
      const fire = FIRE_ANGLE[cyl - 1];
      expect(valveLift(fire, fire, EXHAUST_WINDOW)).toBe(0);
      expect(valveLift(fire, fire, INTAKE_WINDOW)).toBe(0);
    }
  });

  it('밸브-피스톤 간섭 없음: 크라운 윗면(s+0.30) < 밸브 좌면(2.66) - 리프트', () => {
    const buf = makeKinematicsBuffer(1);
    const Y_SEAT = 2.66;
    const CROWN = 0.3;
    for (let cyl = 1; cyl <= 8; cyl++) {
      const fire = FIRE_ANGLE[cyl - 1];
      for (let deg = 0; deg < 720; deg += 1) {
        solveCylinder(cyl, deg * DEG, buf);
        const crownTop = buf.s + CROWN;
        const lE = valveLift(deg, fire, EXHAUST_WINDOW);
        const lI = valveLift(deg, fire, INTAKE_WINDOW);
        expect(crownTop + 0.02).toBeLessThan(Y_SEAT - lE);
        expect(crownTop + 0.02).toBeLessThan(Y_SEAT - lI);
      }
    }
  });
});

describe('캠샤프트 1/2 속도', () => {
  it('EngineState: 캠각 = 크랭크각/2', async () => {
    const { EngineState } = await import('../src/core/EngineState');
    const st = new EngineState();
    st.setCrankAngleDeg(300);
    expect(st.getCamAngleDeg()).toBeCloseTo(150, 9);
    st.setCrankAngleDeg(720);
    expect(st.getCrankAngleDeg()).toBeCloseTo(0, 9);
    expect(st.getCamAngleDeg()).toBeCloseTo(0, 9);
    st.setCrankAngleDeg(450);
    expect(st.getCamAngleDeg()).toBeCloseTo(225, 9);
  });

  it('EngineState.update: RPM·시간배율만큼 크랭크각 적분', async () => {
    const { EngineState } = await import('../src/core/EngineState');
    const st = new EngineState();
    st.setRpm(600); // 600 RPM = 1초에 10바퀴 = 3600도
    st.start();
    st.update(0.1); // 0.1초 → 360도
    expect(st.getCrankAngleDeg()).toBeCloseTo(360, 6);
    st.timeScale = 0.5;
    st.update(0.1); // 0.05초 상당 → 180도
    expect(st.getCrankAngleDeg()).toBeCloseTo(540, 6);
  });
});
