/**
 * 엔진 블록 어셈블리 — 정적 외부 구조 + 뱅크 프레임.
 *
 * 계층:
 *   root
 *   ├─ crankcaseG   (크랭크케이스, 밸리 플로어, 타이밍 커버)
 *   ├─ oilPanG      (오일팬)
 *   ├─ bankFrameL / bankFrameR  (rotation.x = ∓45°, 실린더 축 정렬)
 *   │   ├─ structureG  (보어 튜브, 패널, 필러, 바닥 플레이트)   — 블록 토글
 *   │   ├─ headG       (실린더 헤드, 포트 스터브, 스파크 플러그) — 헤드 토글
 *   │   ├─ coverG      (밸브 커버)                              — 헤드 토글과 함께
 *   │   ├─ valvesG     (밸브 어셈블리: 움직이는 부품 + 스프링)   — 밸브 토글
 *   │   └─ cam.group   (캠샤프트)                               — 캠 토글
 *   ├─ intakeG      (흡기 매니폴드: 플레넘 + 러너 8개)
 *   └─ exhaustG     (배기 매니폴드: 헤더 8 + 컬렉터 2 + 다운파이프 2)
 *
 * 뱅크 프레임 로컬 좌표: x = 엔진 축방향, y = 실린더 축 s(크랭크 중심 기준), z' = 축 수평.
 *   우 뱅크(β=+45°): 로컬 z' = -0.77 쪽이 밸리(안쪽), +0.77 쪽이 외측.
 *   좌 뱅크(β=-45°): 반대 — z' = +0.77 쪽이 밸리, -0.77 쪽이 외측.
 *
 * 치수 요약: 보어 s 0.75~2.55(데크), 헤드 s 2.55~3.60, 커버 s 3.60~4.30,
 *   밸브 씨트 s 2.66, 캠 중심 s 3.95, TDC 피스톤 크라운 s 2.50.
 */

import * as THREE from 'three';
import {
  getMaterials,
  cachedCylinder,
  cachedBox,
  cachedHexBolt,
  cachedBoreTube,
  type MaterialSet,
} from './materials';
import { BORE_RADIUS, cylAxisX, DEG } from '../core/constants';
import { ValveAssembly, type ValveKind } from './ValveAssembly';
import { Camshaft } from './Camshaft';

const Y_SEAT = 2.66;
const VALVE_DX = 0.26; // 밸브 축방향 오프셋 (흡기 -0.26, 배기 +0.26)

export interface BankAssembly {
  frame: THREE.Group;
  structure: THREE.Group;
  head: THREE.Group;
  cover: THREE.Group;
  valves: THREE.Group;
  cam: Camshaft;
  valveSets: { cyl: number; kind: ValveKind; asm: ValveAssembly }[];
}

/** Y축 지오메트리 → X축 방향 (캐시) */
const xRotGeo = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
function alongX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = xRotGeo.get(g);
  if (hit) return hit;
  const c = g.clone();
  c.rotateZ(-Math.PI / 2);
  xRotGeo.set(g, c);
  return c;
}

/** 투명도 대상: 블록 / 헤드+커버 / 흡기·배기 관 / 엔진 전체(정적) */
export type TransparencyTarget = 'block' | 'head' | 'pipes' | 'all';

export class EngineBlock {
  readonly root = new THREE.Group();
  readonly mats: MaterialSet;

  crankcaseG = new THREE.Group();
  oilPanG = new THREE.Group();
  intakeG = new THREE.Group();
  exhaustLG = new THREE.Group();
  exhaustRG = new THREE.Group();
  banks: { L: BankAssembly; R: BankAssembly };

  /** 표시 토글 단위 그룹 */
  blockParts: THREE.Object3D[] = [];
  headParts: THREE.Object3D[] = [];

  /** X-ray 대상 (외부 정적 재질) */
  exteriorMats: THREE.Material[] = [];

  constructor() {
    this.mats = getMaterials();
    this.root.name = 'engine-block';

    this.buildCrankcase();
    this.buildOilPan();

    this.banks = {
      L: this.buildBank('L', [1, 3, 5, 7]),
      R: this.buildBank('R', [2, 4, 6, 8]),
    };

    this.buildIntake();
    this.buildExhaust('L', this.exhaustLG, 'exhaust-manifold-L');
    this.buildExhaust('R', this.exhaustRG, 'exhaust-manifold-R');

    this.exteriorMats = [
      this.mats.blockAluminum,
      this.mats.blockDark,
      this.mats.aluminum,
      this.mats.coverRed,
      this.mats.intakePlenum,
      this.mats.exhaust,
    ];
    this.initTransparency();
  }

  private box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(cachedBox(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // ───────────────────────────── 크랭크케이스 ─────────────────────────────
  private buildCrankcase(): void {
    const g = this.crankcaseG;
    g.name = 'crankcase';

    g.add(this.box(6.0, 2.0, 3.0, this.mats.blockAluminum, 0, -0.1, 0));
    g.add(this.box(6.2, 0.09, 3.2, this.mats.blockDark, 0, 0.885, 0));
    g.add(this.box(6.2, 0.09, 3.2, this.mats.blockDark, 0, -1.085, 0));
    // 측면 리브: 수직 4 + 수평 2 (좌우)
    for (const x of [-2.2, -0.75, 0.75, 2.2]) {
      for (const side of [-1, 1]) {
        g.add(this.box(0.12, 1.7, 0.1, this.mats.blockDark, x, -0.2, side * 1.53));
      }
    }
    for (const y of [-0.55, 0.35]) {
      for (const side of [-1, 1]) {
        g.add(this.box(5.9, 0.09, 0.09, this.mats.blockDark, 0, y, side * 1.53));
      }
    }
    // 밸리 플로어 (V 분기 사이 바닥)
    g.add(this.box(6.0, 0.14, 2.1, this.mats.blockDark, 0, 0.93, 0));

    // 타이밍 커버 (앞쪽) + 크랭크 스내우트 보스
    g.add(this.box(0.09, 2.5, 2.9, this.mats.blockDark, -3.03, -0.05, 0));
    const boss = new THREE.Mesh(alongX(cachedCylinder(0.5, 0.5, 0.1, 24)), this.mats.blockDark);
    boss.position.set(-3.07, 0, 0);
    g.add(boss);

    this.blockParts.push(g);
    this.root.add(g);
  }

  // ───────────────────────────── 오일팬 ─────────────────────────────
  private buildOilPan(): void {
    const g = this.oilPanG;
    g.name = 'oil-pan';
    g.add(this.box(5.6, 0.5, 2.6, this.mats.blockDark, 0, -1.32, 0));
    g.add(this.box(2.6, 0.42, 2.0, this.mats.blockDark, 0.4, -1.72, 0));
    g.add(this.box(5.8, 0.07, 2.8, this.mats.aluminumDark, 0, -1.09, 0));
    const drain = new THREE.Mesh(cachedHexBolt(0.06, 0.07), this.mats.steel);
    drain.position.set(0.4, -1.95, 0);
    g.add(drain);
    this.blockParts.push(g);
    this.root.add(g);
  }

  // ───────────────────────────── 뱅크 (한쪽) ─────────────────────────────
  private buildBank(side: 'L' | 'R', cyls: number[]): BankAssembly {
    const frame = new THREE.Group();
    frame.name = `bank-${side}`;
    frame.rotation.x = side === 'R' ? 45 * DEG : -45 * DEG;
    this.root.add(frame);

    const structure = new THREE.Group();
    structure.name = `bank-structure-${side}`;
    const head = new THREE.Group();
    head.name = `bank-head-${side}`;
    const cover = new THREE.Group();
    cover.name = `bank-cover-${side}`;
    const valves = new THREE.Group();
    valves.name = `bank-valves-${side}`;
    frame.add(structure, head, cover, valves);

    this.buildBankStructure(structure, cyls);
    this.buildHead(head, cyls, side);
    this.buildCover(cover);
    const valveSets = this.buildValves(valves, cyls);
    const cam = new Camshaft(cyls);
    frame.add(cam.group);

    this.blockParts.push(structure);
    this.headParts.push(head, cover);

    return { frame, structure, head, cover, valves, cam, valveSets };
  }

  private buildBankStructure(g: THREE.Group, cyls: number[]): void {
    const tubeGeo = cachedBoreTube(BORE_RADIUS, 0.07, 1.8, 28);
    for (const c of cyls) {
      const t = new THREE.Mesh(tubeGeo, this.mats.blockAluminum);
      t.position.set(cylAxisX(c), 1.65, 0);
      t.castShadow = true;
      t.receiveShadow = true;
      g.add(t);
    }
    // 사이드 패널 2 + 리브
    for (const zs of [-1, 1]) {
      g.add(this.box(6.0, 1.8, 0.1, this.mats.blockAluminum, 0, 1.65, zs * 0.72));
      for (const c of cyls) {
        g.add(this.box(0.09, 1.5, 0.07, this.mats.blockDark, cylAxisX(c), 1.6, zs * 0.8));
      }
    }
    // 엔드 패널 2
    for (const xs of [-1, 1]) {
      g.add(this.box(0.12, 1.8, 1.54, this.mats.blockAluminum, xs * 2.94, 1.65, 0));
    }
    // 실린더 간 필러 3
    for (const x of [-1.5, 0, 1.5]) {
      g.add(this.box(0.34, 1.8, 1.34, this.mats.blockAluminum, x, 1.65, 0));
    }
    // 바닥 플레이트 (크랭크케이스 접합부)
    g.add(this.box(6.0, 0.12, 1.54, this.mats.blockAluminum, 0, 0.69, 0));
  }

  private buildHead(g: THREE.Group, cyls: number[], side: 'L' | 'R'): void {
    // 헤드 슬래브 s 2.55~3.60
    g.add(this.box(6.0, 1.05, 1.54, this.mats.aluminum, 0, 3.075, 0));

    // 뱅크별 로컬 z' 방향: 우뱅크 밸리측=-1, 좌뱅크 밸리측=+1
    const valleySign = side === 'R' ? -1 : 1;

    // 포트 스터브: 흡기(밸리측) / 배기(외측)
    const stubGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.18, 14);
    stubGeo.rotateX(Math.PI / 2); // 축을 로컬 Z로
    for (const c of cyls) {
      const xIn = cylAxisX(c) - VALVE_DX;
      const xEx = cylAxisX(c) + VALVE_DX;
      const sIn = new THREE.Mesh(stubGeo, this.mats.intakePlenum);
      sIn.position.set(xIn, 2.95, valleySign * 0.8);
      const sEx = new THREE.Mesh(stubGeo, this.mats.exhaust);
      sEx.position.set(xEx, 2.9, -valleySign * 0.8);
      g.add(sIn, sEx);
    }

    // 스파크 플러그 (실린더 중심축에서 z'=+0.42 오프셋 — 캠 로브 스윙과 간섭 없이)
    for (const c of cyls) {
      const x = cylAxisX(c);
      const body = new THREE.Mesh(cachedCylinder(0.055, 0.055, 0.6, 12), this.mats.plug);
      body.position.set(x, 3.45, 0.42);
      const hex = new THREE.Mesh(cachedHexBolt(0.095, 0.12), this.mats.plug);
      hex.position.set(x, 3.62, 0.42);
      const ceramic = new THREE.Mesh(cachedCylinder(0.042, 0.042, 0.22, 10), this.mats.plugCeramic);
      ceramic.position.set(x, 3.86, 0.42);
      const boot = new THREE.Mesh(cachedCylinder(0.068, 0.068, 0.2, 12), this.mats.rubber);
      boot.position.set(x, 4.02, 0.42);
      g.add(body, hex, ceramic, boot);
    }
  }

  private buildCover(g: THREE.Group): void {
    // 상판 + 사면 벽 (속이 빈 덮개)
    g.add(this.box(5.7, 0.08, 1.35, this.mats.coverRed, 0, 4.26, 0));
    for (const xs of [-1, 1]) {
      g.add(this.box(0.08, 0.7, 1.35, this.mats.coverRed, xs * 2.81, 3.95, 0));
    }
    for (const zs of [-1, 1]) {
      g.add(this.box(5.7, 0.7, 0.08, this.mats.coverRed, 0, 3.95, zs * 0.635));
    }
    for (const x of [-1.5, 0, 1.5]) {
      g.add(this.box(0.07, 0.05, 1.2, this.mats.coverRed, x, 4.32, 0));
    }
    const filler = new THREE.Mesh(cachedCylinder(0.11, 0.11, 0.15, 16), this.mats.rubber);
    filler.position.set(-2.2, 4.36, 0.3);
    g.add(filler);
  }

  private buildValves(g: THREE.Group, cyls: number[]): BankAssembly['valveSets'] {
    const sets: BankAssembly['valveSets'] = [];
    for (const c of cyls) {
      const x = cylAxisX(c);
      for (const kind of ['intake', 'exhaust'] as ValveKind[]) {
        const asm = new ValveAssembly(c, kind, kind === 'intake' ? x - VALVE_DX : x + VALVE_DX, Y_SEAT);
        g.add(asm.moving, asm.spring);
        sets.push({ cyl: c, kind, asm });
      }
    }
    return sets;
  }

  // ───────────────────────────── 흡기 매니폴드 ─────────────────────────────
  private buildIntake(): void {
    const g = this.intakeG;
    g.name = 'intake-manifold';

    // 플레넘 (밸리 위)
    g.add(this.box(4.8, 0.75, 1.0, this.mats.intakePlenum, 0, 1.45, 0));
    const capGeo = alongX(cachedCylinder(0.375, 0.375, 0.12, 20));
    for (const xs of [-1, 1]) {
      const cap = new THREE.Mesh(capGeo, this.mats.intakePlenum);
      cap.position.set(xs * 2.4, 1.45, 0);
      g.add(cap);
    }
    // 스로틀 바디 (앞쪽)
    const tb = new THREE.Mesh(alongX(cachedCylinder(0.2, 0.2, 0.35, 18)), this.mats.aluminumDark);
    tb.position.set(-2.62, 1.45, 0);
    g.add(tb);

    // 러너 8개: 플레넘 측면 → 헤드 밸리측 포트 (월드 좌표)
    for (let c = 1; c <= 8; c++) {
      const worldSign = c % 2 === 1 ? -1 : 1; // 좌뱅크 -Z, 우뱅크 +Z
      const x = cylAxisX(c) - VALVE_DX;
      const pts = [
        new THREE.Vector3(x, 1.7, worldSign * 0.35),
        new THREE.Vector3(x, 2.15, worldSign * 0.8),
        new THREE.Vector3(x, 2.42, worldSign * 1.2),
        new THREE.Vector3(x, 2.58, worldSign * 1.44),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 22, 0.105, 10, false);
      const m = new THREE.Mesh(tube, this.mats.intakePlenum);
      m.castShadow = true;
      g.add(m);
    }
    this.root.add(g);
  }

  // ───────────────────────────── 배기 매니폴드 (뱅크별) ─────────────────────────────
  private buildExhaust(side: 'L' | 'R', g: THREE.Group, name: string): void {
    g.name = name;
    const worldSign = side === 'R' ? 1 : -1;

    // 헤더 4개: 헤드 외측 포트 → 아래로 컬렉터 방향
    for (let c = 1; c <= 8; c++) {
      const cs = c % 2 === 1 ? -1 : 1;
      if (cs !== worldSign) continue;
      const x = cylAxisX(c) + VALVE_DX;
      const pts = [
        new THREE.Vector3(x, 1.5, worldSign * 2.55),
        new THREE.Vector3(x, 1.05, worldSign * 2.6),
        new THREE.Vector3(x, 0.35, worldSign * 2.35),
        new THREE.Vector3(x, -0.25, worldSign * 1.95),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 22, 0.1, 10, false);
      const m = new THREE.Mesh(tube, this.mats.exhaust);
      m.castShadow = true;
      g.add(m);
    }
    // 컬렉터 (뱅크 아래, X축 방향)
    const col = new THREE.Mesh(alongX(cachedCylinder(0.17, 0.17, 5.3, 18)), this.mats.exhaust);
    col.position.set(0, -0.3, worldSign * 1.95);
    g.add(col);
    // 다운파이프 (뒤쪽 아래로)
    const dpts = [
      new THREE.Vector3(2.5, -0.3, worldSign * 1.95),
      new THREE.Vector3(2.85, -0.85, worldSign * 2.05),
      new THREE.Vector3(2.95, -1.65, worldSign * 2.1),
    ];
    const dcurve = new THREE.CatmullRomCurve3(dpts);
    const dtube = new THREE.TubeGeometry(dcurve, 14, 0.14, 10, false);
    g.add(new THREE.Mesh(dtube, this.mats.exhaust));

    this.root.add(g);
  }

  // ───────────────────────────── 투명도 (부품별 고스트) ─────────────────────────────
  /** 투명도 대상별 재질 목록 */
  private groupMats!: Record<TransparencyTarget, THREE.Material[]>;
  private transparencyTarget: TransparencyTarget = 'block';
  private transparencyOpacity = 1;
  /** 현재 고스트 상태인 재질 (그림자 일괄 재계산용) */
  private readonly ghostedMats = new Set<THREE.Material>();
  /** 고스트 해제 복원용 기준값 (금속도·거칠기·환경 반사·기본색) */
  private readonly matBase = new Map<
    THREE.Material,
    { met: number; rou: number; env: number; col: THREE.Color }
  >();

  private initTransparency(): void {
    const m = this.mats;
    this.groupMats = {
      block: [m.blockAluminum, m.blockDark],
      head: [m.aluminum, m.coverRed],
      pipes: [m.intakePlenum, m.exhaust],
      all: [...this.exteriorMats],
    };
    const seen = new Set<THREE.Material>();
    for (const list of Object.values(this.groupMats)) {
      for (const mat of list) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        const sm = mat as THREE.MeshStandardMaterial;
        this.matBase.set(mat, {
          met: sm.metalness,
          rou: sm.roughness,
          env: sm.envMapIntensity,
          col: sm.color.clone(),
        });
      }
    }
  }

  /** 투명도 대상 전환 — 이전 대상은 불투명으로 복원된다 */
  setTransparencyTarget(target: TransparencyTarget): void {
    this.transparencyTarget = target;
    for (const mat of this.ghostedMats) this.restoreMaterial(mat);
    this.ghostedMats.clear();
    this.applyGroupOpacity(target, this.transparencyOpacity);
  }

  /** 현재 대상에 불투명도 적용 (1=불투명, 0.05=고스트) */
  setTransparencyOpacity(opacity: number): void {
    this.transparencyOpacity = Math.min(1, Math.max(0.05, opacity));
    this.applyGroupOpacity(this.transparencyTarget, this.transparencyOpacity);
  }

  private restoreMaterial(mat: THREE.Material): void {
    const base = this.matBase.get(mat);
    if (!base) return;
    const sm = mat as THREE.MeshStandardMaterial;
    const wasTransparent = sm.transparent;
    sm.transparent = false;
    sm.opacity = 1;
    sm.depthWrite = true;
    sm.metalness = base.met;
    sm.roughness = base.rou;
    sm.envMapIntensity = base.env;
    sm.color.copy(base.col);
    if (wasTransparent !== sm.transparent) sm.needsUpdate = true;
  }

  private applyGroupOpacity(target: TransparencyTarget, o: number): void {
    const ghost = o < 0.98;
    for (const mat of this.groupMats[target]) {
      const base = this.matBase.get(mat);
      if (!base) continue;
      const sm = mat as THREE.MeshStandardMaterial;
      const was = this.ghostedMats.has(mat);
      if (ghost) {
        this.ghostedMats.add(mat);
        // 금속도·반사를 낮춰야 "투명"으로 읽힌다 (금속 반사만 남으면 무채 쉘로 보임)
        sm.transparent = true;
        sm.opacity = o;
        sm.depthWrite = false;
        sm.metalness = 0.15;
        sm.roughness = 0.55;
        sm.envMapIntensity = 0.18;
        // 겹친 투명 셸이 흰 안개처럼 쌓이는 것을 막아 담배유리(스모크드) 톤으로
        sm.color.copy(base.col).multiplyScalar(0.35);
      } else {
        this.ghostedMats.delete(mat);
        this.restoreMaterial(mat);
      }
      if (was !== this.ghostedMats.has(mat)) sm.needsUpdate = true;
    }
    this.refreshShadows();
  }

  /** 고스트 상태인 재질의 메시는 그림자도 끈다 (투명 본체 위에 solid 그림자 금지) */
  private refreshShadows(): void {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = !this.ghostedMats.has(mesh.material as THREE.Material);
    });
  }

  /** X-ray 모드: 외부 정적 재질을 한 번에 반투명, 내부 운동 부품은 불투명 유지 */
  setXRay(enabled: boolean): void {
    if (enabled) {
      this.applyGroupOpacity('all', 0.14);
    } else {
      for (const mat of this.ghostedMats) this.restoreMaterial(mat);
      this.ghostedMats.clear();
      this.applyGroupOpacity(this.transparencyTarget, this.transparencyOpacity);
    }
  }
}
