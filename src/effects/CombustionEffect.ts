/**
 * 연소/가스흐름 시각 이펙트.
 *
 * - 폭발: 점화(cycle 0°) 후 붉은-주황 발광 구체가 급팽창 후 소멸 (additive)
 * - 압축: 압축행정 후기에 옅은 청백색 광택 (additive)
 * - 흡기: 파란색 입자가 러너 포트 → 연소실로 유입 (Points, additive)
 * - 배기: 회주황 입자가 연소실 → 배기 포트 → 헤더 방향으로 배출
 *
 * 입자는 실린더별 주기(cycle각)에 동기화되며, 물리 계산(밸브 리프트·행정)과 무관한
 * 순수 시각 레이어다. 교육 모드(soloCylinder)에서는 해당 실린더의 발광만 남기고
 * 나머지 실린더의 발광 이펙트를 끈다.
 */

import * as THREE from 'three';
import {
  cylAxisX,
  cylAxisU,
  cylBankAngle,
} from '../core/constants';
import { cycleOf } from '../core/FourStrokeCycle';

const PARTICLES_PER_CYL = 26;

interface BankParticleFlow {
  points: THREE.Points;
  positions: Float32Array;
  colors: Float32Array;
  cyls: number[];
  kind: 'intake' | 'exhaust';
  /** 실린더별 시작/끝 월드 좌표 */
  paths: { from: THREE.Vector3; to: THREE.Vector3; swirlAxis: THREE.Vector3 }[];
}

export class CombustionEffect {
  readonly group = new THREE.Group();
  private readonly scene: THREE.Scene;

  private flashes: THREE.Mesh[] = [];
  private flashMats: THREE.MeshBasicMaterial[] = [];
  private compGlows: THREE.Mesh[] = [];
  private compMats: THREE.MeshBasicMaterial[] = [];
  private flows: BankParticleFlow[] = [];
  enabled = true;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.name = 'combustion-effects';
    this.buildFlashes();
    this.buildParticleFlows();
    scene.add(this.group);
  }

  /** 연소실 중심 월드 좌표 (실린더별) */
  private chamberPos(cyl: number): THREE.Vector3 {
    const u = cylAxisU(cyl);
    const x = cylAxisX(cyl);
    return new THREE.Vector3(x + 2.42 * u[0], 2.42 * u[1], 2.42 * u[2]);
  }

  /** 흡기 포트 입구 (러너 끝) 월드 좌표 */
  private intakePortPos(cyl: number): THREE.Vector3 {
    const x = cylAxisX(cyl) - 0.26;
    const side = cyl % 2 === 1 ? -1 : 1;
    return new THREE.Vector3(x, 2.58, side * 1.44);
  }

  /** 배기 포트 출구 (헤더 시작) 월드 좌표 */
  private exhaustPortPos(cyl: number): THREE.Vector3 {
    const x = cylAxisX(cyl) + 0.26;
    const side = cyl % 2 === 1 ? -1 : 1;
    return new THREE.Vector3(x, 1.5, side * 2.55);
  }

  private buildFlashes(): void {
    const geo = new THREE.SphereGeometry(0.3, 14, 12);
    for (let c = 1; c <= 8; c++) {
      const pos = this.chamberPos(c);
      const fm = new THREE.MeshBasicMaterial({
        color: 0xff5a12,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const flash = new THREE.Mesh(geo, fm);
      flash.position.copy(pos);
      flash.visible = false;
      flash.renderOrder = 10;
      this.group.add(flash);
      this.flashes.push(flash);
      this.flashMats.push(fm);

      const cm = new THREE.MeshBasicMaterial({
        color: 0x9ec8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const glow = new THREE.Mesh(geo, cm);
      glow.position.copy(pos);
      glow.visible = false;
      glow.scale.setScalar(0.8);
      glow.renderOrder = 9;
      this.group.add(glow);
      this.compGlows.push(glow);
      this.compMats.push(cm);
    }
  }

  private buildParticleFlows(): void {
    for (const kind of ['intake', 'exhaust'] as const) {
      for (const bank of ['L', 'R'] as const) {
        const cyls = bank === 'L' ? [1, 3, 5, 7] : [2, 4, 6, 8];
        const count = cyls.length * PARTICLES_PER_CYL;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const mat = new THREE.PointsMaterial({
          size: 0.075,
          vertexColors: true,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          sizeAttenuation: true,
        });
        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        points.renderOrder = 11;
        this.group.add(points);

        const paths = cyls.map((c) => {
          const from = kind === 'intake' ? this.intakePortPos(c) : this.chamberPos(c);
          const to = kind === 'intake' ? this.chamberPos(c) : this.exhaustPortPos(c);
          const swirlAxis = new THREE.Vector3(
            0,
            Math.cos(cylBankAngle(c)),
            Math.sin(cylBankAngle(c)),
          );
          return { from, to, swirlAxis };
        });

        this.flows.push({ points, positions, colors, cyls, kind, paths });
      }
    }
  }

  setEnabled(b: boolean): void {
    this.enabled = b;
    this.group.visible = b;
  }

  /**
   * 매 프레임 갱신.
   * @param crankDeg 크랭크각 (0~720)
   * @param soloCyl 교육 모드 실린더 (0 = 전체)
   */
  update(crankDeg: number, soloCyl: number): void {
    if (!this.enabled) return;

    // 발광 이펙트 (폭발 + 압축)
    for (let c = 1; c <= 8; c++) {
      const cyc = cycleOf(c, crankDeg);
      const flash = this.flashes[c - 1];
      const fmat = this.flashMats[c - 1];
      const glow = this.compGlows[c - 1];
      const cm = this.compMats[c - 1];

      const soloOk = soloCyl === 0 || soloCyl === c;

      // 폭발: cycle 0~55도
      if (soloOk && cyc < 55) {
        const t = cyc / 55;
        const intensity = (1 - t) * (1 - t) * 1.15;
        fmat.opacity = Math.min(1, intensity);
        flash.visible = true;
        const s = 0.55 + t * 1.5 + (cyc < 6 ? (6 - cyc) * 0.06 : 0);
        flash.scale.setScalar(s);
      } else {
        flash.visible = false;
      }

      // 압축: cycle 540~700, TDC 가까울수록 짙어짐
      if (soloOk && cyc >= 560 && cyc < 715) {
        const t = (cyc - 560) / 155; // 0→1
        cm.opacity = 0.16 * t * t;
        glow.visible = true;
        glow.scale.setScalar(0.55 + 0.3 * (1 - t));
      } else {
        glow.visible = false;
      }
    }

    // 입자 흐름
    for (const flow of this.flows) {
      const { positions, colors, cyls, kind, paths } = flow;
      for (let ci = 0; ci < cyls.length; ci++) {
        const c = cyls[ci];
        // 행정 진행도 (0~1): 흡기는 cycle 360~540, 배기는 180~360
        const cyc = cycleOf(c, crankDeg);
        let progress = -1;
        if (kind === 'intake' && cyc >= 355 && cyc <= 545) {
          progress = (cyc - 355) / 190;
        } else if (kind === 'exhaust' && cyc >= 175 && cyc <= 365) {
          progress = (cyc - 175) / 190;
        }
        const path = paths[ci];
        for (let pi = 0; pi < PARTICLES_PER_CYL; pi++) {
          const idx = (ci * PARTICLES_PER_CYL + pi) * 3;
          if (progress < 0) {
            colors[idx] = colors[idx + 1] = colors[idx + 2] = 0;
            continue;
          }
          // 입자별 위상 오프셋 → 연속적인 흐름
          const seed = pi / PARTICLES_PER_CYL;
          const t = (progress * 1.6 + seed) % 1;
          // easing: Port→ chamber 가속
          const te = t * t * (3 - 2 * t);
          const px = path.from.x + (path.to.x - path.from.x) * te;
          const py = path.from.y + (path.to.y - path.from.y) * te;
          const pz = path.from.z + (path.to.z - path.from.z) * te;
          // 소용돌이 (경로 종축 수직 방향)
          const sw = 0.13 * (1 - te) * Math.sin(t * Math.PI * 4 + seed * 12);
          const sw2 = 0.13 * (1 - te) * Math.cos(t * Math.PI * 4 + seed * 9);
          positions[idx] = px + sw * path.swirlAxis.z;
          positions[idx + 1] = py + sw2 * 0.5;
          positions[idx + 2] = pz - sw * path.swirlAxis.y;

          // 페이드: 흐름 초입·끝에서 서서히
          const fade = Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 0.9;
          if (kind === 'intake') {
            colors[idx] = 0.3 * fade;
            colors[idx + 1] = 0.55 * fade;
            colors[idx + 2] = 1.0 * fade;
          } else {
            // 배기: 회색→주황
            colors[idx] = (0.72 + 0.1 * Math.sin(seed * 20)) * fade;
            colors[idx + 1] = (0.5 + 0.06 * Math.cos(seed * 17)) * fade;
            colors[idx + 2] = 0.38 * fade;
          }
        }
      }
      (flow.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (flow.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    this.scene.remove(this.group);
    for (const f of this.flashes) f.geometry.dispose();
    for (const m of this.flashMats) m.dispose();
    for (const m of this.compMats) m.dispose();
    for (const fl of this.flows) {
      fl.points.geometry.dispose();
      (fl.points.material as THREE.Material).dispose();
    }
  }
}
