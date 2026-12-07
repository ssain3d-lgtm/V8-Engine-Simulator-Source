/**
 * EngineHUD — 왼쪽 정보 패널 + 실시간 상태 표시.
 *
 * 표시 항목: 엔진 제원, 현재 RPM, 크랭크각, 캠각, 점화 실린더, FPS,
 * 8개 실린더 도식도(행정별 색상), 실린더별 피스톤 위치·왕복 속도.
 * 텍스트 갱신은 12Hz로 스로틀 (렌더 FPS와 독립).
 *
 * 주의: 토크·압력·출력 같은 미산출 물리값은 표시하지 않는다 (지시서 9항).
 */

import { EngineSimulation } from '../core/EngineSimulation';
import { firingCylinderAt, cycleOf, strokeOfCycle } from '../core/FourStrokeCycle';
import { STROKE_NAMES_KO } from '../core/constants';

const STROKE_CLASS = ['st-power', 'st-exhaust', 'st-intake', 'st-compress'];

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class EngineHUD {
  readonly root: HTMLElement;
  private readonly sim: EngineSimulation;

  private rpmVal!: HTMLElement;
  private crankVal!: HTMLElement;
  private camVal!: HTMLElement;
  private fireVal!: HTMLElement;
  private fpsVal!: HTMLElement;
  private cylCells: HTMLElement[] = [];
  private cylRows: { stroke: HTMLElement; pos: HTMLElement; vel: HTMLElement }[] = [];

  private acc = 0;
  private fpsEma = 60;

  constructor(sim: EngineSimulation) {
    this.sim = sim;
    this.root = el('aside', 'panel panel-left');
    this.root.id = 'hud-left';
    this.build();
  }

  private build(): void {
    const r = this.root;

    r.appendChild(el('h1', 'title', 'V8 엔진 3D 시뮬레이터'));
    r.appendChild(el('div', 'subtitle', '90° V8 · Cross-plane · 4행정 가솔린'));

    // 제원
    const spec = el('div', 'spec');
    const rows: [string, string][] = [
      ['실린더', '8개 (좌·우 뱅크 각 4)'],
      ['크랭크샤프트', 'Cross-plane, 핀 4개·90° 위상'],
      ['크랭크핀 공유', '핀별 좌·우 실린더 1개씩 (8 로드)'],
      ['캠샤프트', '뱅크당 1개 (OHC), 크랭크의 1/2 속도'],
      ['밸브', '실린더당 흡기1+배기1 = 총 16개'],
      ['점화 순서', '1-8-4-3-6-5-7-2'],
      ['점화 간격', '크랭크 90° (전주기 720°)'],
      ['보어 × Stroke', '10.4 × 10.0 cm (환산)'],
    ];
    for (const [k, v] of rows) {
      const row = el('div', 'spec-row');
      row.appendChild(el('span', 'spec-k', k));
      row.appendChild(el('span', 'spec-v', v));
      spec.appendChild(row);
    }
    r.appendChild(spec);

    // 실시간 값
    const live = el('div', 'live');
    this.rpmVal = this.liveRow(live, 'RPM');
    this.crankVal = this.liveRow(live, '크랭크각');
    this.camVal = this.liveRow(live, '캠샤프트각');
    this.fireVal = this.liveRow(live, '점화 실린더');
    this.fpsVal = this.liveRow(live, 'FPS');
    r.appendChild(live);

    // 점화 순서 도식
    const order = el('div', 'fire-order');
    order.appendChild(el('div', 'fire-order-label', '점화 순서 (90° 간격)'));
    const seq = el('div', 'fire-order-seq');
    for (const n of [1, 8, 4, 3, 6, 5, 7, 2]) {
      seq.appendChild(el('span', 'fire-step', String(n)));
    }
    order.appendChild(seq);
    r.appendChild(order);

    // 실린더 도식도 (좌 뱅크 / 우 뱅크 2행)
    const diag = el('div', 'diagram');
    diag.appendChild(el('div', 'diag-label', '실린더 상태 도식'));
    for (const [label, cyls] of [
      ['좌 뱅크', [1, 3, 5, 7]],
      ['우 뱅크', [2, 4, 6, 8]],
    ] as [string, number[]][]) {
      const row = el('div', 'diag-row');
      row.appendChild(el('span', 'diag-bank', label));
      for (const c of cyls) {
        const cell = el('div', 'diag-cell', String(c));
        cell.title = `${c}기통`;
        row.appendChild(cell);
        this.cylCells[c - 1] = cell;
      }
      diag.appendChild(row);
    }
    r.appendChild(diag);

    // 실린더별 테이블
    const tbl = el('div', 'cyl-table');
    const head = el('div', 'ct-row ct-head');
    for (const h of ['실린더', '행정', '피스톤 s', '속도 m/s']) head.appendChild(el('span', 'ct-cell', h));
    tbl.appendChild(head);
    for (let c = 1; c <= 8; c++) {
      const row = el('div', 'ct-row');
      row.appendChild(el('span', 'ct-cell', `${c}`));
      const stroke = el('span', 'ct-cell', '-');
      const pos = el('span', 'ct-cell', '-');
      const vel = el('span', 'ct-cell', '-');
      row.appendChild(stroke);
      row.appendChild(pos);
      row.appendChild(vel);
      tbl.appendChild(row);
      this.cylRows.push({ stroke, pos, vel });
    }
    r.appendChild(tbl);

    r.appendChild(
      el('div', 'footnote',
        '피스톤 위치 s: 크랭크 중심 기준 실린더 축방향 (TDC 2.20 / BDC 1.20). 속도는 1단위≈10cm 환산. 토크·출력 등 미산출 물리값은 표시하지 않음.'),
    );
  }

  private liveRow(parent: HTMLElement, label: string): HTMLElement {
    const row = el('div', 'live-row');
    row.appendChild(el('span', 'live-k', label));
    const v = el('span', 'live-v', '-');
    row.appendChild(v);
    parent.appendChild(row);
    return v;
  }

  /** 매 프레임 호출 — 내부적으로 12Hz 스로틀 */
  update(dt: number): void {
    // FPS EMA
    if (dt > 0) this.fpsEma = this.fpsEma * 0.92 + (1 / dt) * 0.08;

    this.acc += dt;
    if (this.acc < 1 / 12) return;
    this.acc = 0;

    const st = this.sim.state;
    const crankDeg = st.getCrankAngleDeg();

    this.rpmVal.textContent = String(Math.round(st.rpm));
    this.crankVal.textContent = `${crankDeg.toFixed(1)}°`;
    this.camVal.textContent = `${st.getCamAngleDeg().toFixed(1)}°`;

    const firing = firingCylinderAt(crankDeg, 30);
    this.fireVal.textContent = firing > 0 ? `${firing}기통` : '—';
    this.fireVal.classList.toggle('firing', firing > 0);

    this.fpsVal.textContent = String(Math.round(this.fpsEma));

    // 도식도 + 테이블
    const omega = (st.rpm / 60) * Math.PI * 2 * st.timeScale;
    for (let c = 1; c <= 8; c++) {
      const cyc = cycleOf(c, crankDeg);
      const stroke = strokeOfCycle(cyc);
      const cell = this.cylCells[c - 1];
      cell.className = `diag-cell ${STROKE_CLASS[stroke]}` + (firing === c ? ' firing' : '');

      const k = this.sim.kinematics(c);
      const row = this.cylRows[c - 1];
      row.stroke.textContent = STROKE_NAMES_KO[stroke];
      row.stroke.className = `ct-cell ${STROKE_CLASS[stroke]}`;
      row.pos.textContent = k ? k.s.toFixed(2) : '-';
      const v = k ? Math.abs(k.dsdTheta * omega) * 0.1 : 0;
      row.vel.textContent = v.toFixed(1);
    }
  }
}
