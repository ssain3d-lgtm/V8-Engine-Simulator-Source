/**
 * EngineSimulation — 엔진 전체 조립·구동 오케스트레이터.
 *
 * 모든 부품은 크랭크각 단일 진실 공급원에서 파생된 기구학 결과만 받는다.
 * 매 프레임 순서:
 *   1) EngineState.update(dt) — 크랭크각 적분 (RPM·시간배율·스크럽 중재)
 *   2) ExplodedView.update — 분해 factor 보간
 *   3) 실린더별 기구학 풀이 → 피스톤/로드 적용 (+분해 오프셋)
 *   4) 크랭크 회전, 캠샤프트(크랭크의 1/2), 밸브 리프트 적용
 *   5) 연소 이펙트 갱신
 */

import * as THREE from 'three';
import { EngineState } from './EngineState';
import { ExplodedView } from './ExplodedView';
import { solveCylinder, makeKinematicsBuffer, type CylinderKinematics } from './EngineKinematics';
import { exhaustLift, intakeLift } from './FourStrokeCycle';
import { EngineBlock } from '../components/EngineBlock';
import { Crankshaft } from '../components/Crankshaft';
import { Piston } from '../components/Piston';
import { ConnectingRod } from '../components/ConnectingRod';
import { CombustionEffect } from '../effects/CombustionEffect';
import { applyFocusState } from '../components/materials';
import { CameraController } from '../scene/CameraController';
import { cylAxisU } from './constants';

export type PartName = 'block' | 'head' | 'piston' | 'rod' | 'crank' | 'cam' | 'valve' | 'effect' | 'arrow';

export class EngineSimulation {
  readonly state = new EngineState();
  readonly block: EngineBlock;
  readonly crank: Crankshaft;
  readonly pistons: Piston[] = [];
  readonly rods: ConnectingRod[] = [];
  readonly effects: CombustionEffect;
  readonly exploded = new ExplodedView();

  private readonly root = new THREE.Group();
  private readonly buffers: CylinderKinematics[] = [];
  private readonly extraV = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.name = 'engine-simulation';

    // 정적 블록
    this.block = new EngineBlock();
    this.root.add(this.block.root);

    // 크랭크샤프트 + 회전방향 gizmo
    this.crank = new Crankshaft();
    this.root.add(this.crank.group);
    this.crank.directionArrow.visible = true;
    this.root.add(this.crank.directionArrow);

    // 피스톤 8 · 커넥팅로드 8 · 기구학 버퍼 8
    for (let c = 1; c <= 8; c++) {
      const p = new Piston(c);
      const r = new ConnectingRod(c);
      this.pistons.push(p);
      this.rods.push(r);
      this.root.add(p.group, r.group);
      this.buffers.push(makeKinematicsBuffer(c));
    }

    // 연소 이펙트
    this.effects = new CombustionEffect(scene);

    this.registerExploded();

    // 카메라 실린더 추적 공급자
    CameraController.followTargetProvider = (cyl: number) => this.pistonWorldPos(cyl);
  }

  private registerExploded(): void {
    const ev = this.exploded;
    const world = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // 월드 좌표 그룹 (root 직계 자식)
    ev.register(this.block.oilPanG, world(0, -1, 0), 1.15);
    ev.register(this.block.intakeG, world(0, 1, 0), 1.5);
    ev.register(this.block.exhaustLG, world(0, -0.25, -1), 1.4);
    ev.register(this.block.exhaustRG, world(0, -0.25, 1), 1.4);
    ev.register(this.crank.group, world(0, -1, 0), 0.95);

    // 뱅크 프레임 로컬 좌표 그룹 (로컬 +Y = 실린더 축 u, 로컬 ±Z' = 좌우 외측)
    for (const side of ['L', 'R'] as const) {
      const bank = this.block.banks[side];
      const outward = world(0, 0.35, side === 'R' ? 1 : -1);
      ev.register(bank.structure, outward, 1.35);
      ev.register(bank.head, world(0, 1, 0), 1.0);
      ev.register(bank.cover, world(0, 1, 0), 1.75);
      ev.register(bank.valves, world(0, 1, 0), 0.85);
      ev.register(bank.cam.group, world(0, 1, 0), 1.35);
    }
  }

  /** 실린더의 현재 기구학 결과 (HUD·검증용) */
  kinematics(cyl: number): CylinderKinematics {
    return this.buffers[cyl - 1];
  }

  /** 실린더의 현재 피스톤 핀 월드 위치 (카메라 추적용) */
  pistonWorldPos(cyl: number): THREE.Vector3 {
    return this.buffers[cyl - 1].pistonPin;
  }

  /** 부품 표시 토글 */
  setPartVisible(part: PartName, visible: boolean): void {
    switch (part) {
      case 'block':
        for (const g of this.block.blockParts) g.visible = visible;
        break;
      case 'head':
        for (const g of this.block.headParts) g.visible = visible;
        break;
      case 'piston':
        for (const p of this.pistons) p.group.visible = visible;
        break;
      case 'rod':
        for (const r of this.rods) r.group.visible = visible;
        break;
      case 'crank':
        this.crank.group.visible = visible;
        break;
      case 'cam':
        this.block.banks.L.cam.group.visible = visible;
        this.block.banks.R.cam.group.visible = visible;
        break;
      case 'valve':
        this.block.banks.L.valves.visible = visible;
        this.block.banks.R.valves.visible = visible;
        break;
      case 'effect':
        this.effects.setEnabled(visible);
        break;
      case 'arrow':
        this.crank.directionArrow.visible = visible;
        break;
    }
  }

  /** 실린더 포커스: 해당 실린더 피스톤/로드 강조, 나머지 반투명 */
  setFocus(cyl: number): void {
    this.state.focusCylinder = cyl;
    for (let i = 0; i < 8; i++) {
      const mode = cyl === 0 ? 'normal' : i + 1 === cyl ? 'hi' : 'dim';
      applyFocusState(this.pistons[i].group, mode);
      applyFocusState(this.rods[i].group, mode);
    }
  }

  /** 한 프레임 갱신 */
  update(dt: number): void {
    const st = this.state;
    st.update(dt);

    const theta = st.crankAngle; // 크랭크각 (라디안, 0~4π)
    const crankDeg = st.getCrankAngleDeg();

    this.exploded.update(dt);

    // 1) 기구학 → 피스톤/로드
    for (let i = 0; i < 8; i++) {
      const k = solveCylinder(i + 1, theta, this.buffers[i]);
      // 피스톤: 분해 오프셋 = 실린더 축 u × pistonLift
      this.extraV.copy(k.u).multiplyScalar(this.exploded.pistonLift);
      this.pistons[i].applyKinematics(k, this.extraV);
      // 로드: 크랭크와 동일 하강
      this.extraV.set(0, -this.exploded.rodDrop, 0);
      this.rods[i].applyKinematics(k, this.extraV);
    }

    // 2) 크랭크샤프트 회전 (분해 오프셋은 ExplodedView가 position에 적용)
    this.crank.group.rotation.x = theta;

    // 3) 캠샤프트 — 크랭크의 정확히 1/2
    const camRad = theta / 2;
    this.block.banks.L.cam.setAngle(camRad);
    this.block.banks.R.cam.setAngle(camRad);

    // 4) 밸브 리프트 (4행정 사이클 연동)
    for (const side of ['L', 'R'] as const) {
      for (const vs of this.block.banks[side].valveSets) {
        const lift =
          vs.kind === 'intake' ? intakeLift(vs.cyl, crankDeg) : exhaustLift(vs.cyl, crankDeg);
        vs.asm.setLift(lift);
      }
    }

    // 5) 연소 이펙트
    this.effects.update(crankDeg, st.soloCylinder);

    // HUD용: 1번 실린더 기준 피스톤 속도 (m/s 환산: 1단위 ≈ 10cm)
    st.lastPistonVelocity = this.buffers[0].dsdTheta * ((st.rpm / 60) * Math.PI * 2) * st.timeScale * 0.1;
  }

  /** 실린더 축 단위벡터 (UI/검증용) */
  static cylU(cyl: number): [number, number, number] {
    return cylAxisU(cyl);
  }
}
