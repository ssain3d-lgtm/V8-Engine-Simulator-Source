/**
 * EngineControls — 오른쪽 조작 패널.
 *
 * 기본: 시작/정지, RPM 슬라이더(0~8000), 슬로모션, 크랭크각 스크럽·스텝, 회전방향 표시.
 * 표시 옵션: 부품별 표시/숨김, 블록 투명도.
 * 고급: 분해(Exploded View), X-ray, 절개(Section View), 실린더 포커스, 추적 카메라, 교육 모드.
 * 카메라 프리셋 / 사운드(합성음) / PNG 스크린샷 / WebM 녹화 / 자동 회전.
 */

import { EngineSimulation } from '../core/EngineSimulation';
import type { TransparencyTarget } from '../components/EngineBlock';
import { SceneManager } from '../scene/SceneManager';
import { CameraController, type CameraPreset } from '../scene/CameraController';
import { EngineSound } from '../audio/EngineSound';
import { sectionPlane } from '../components/materials';

export interface ControlsDeps {
  sim: EngineSimulation;
  sm: SceneManager;
  cam: CameraController;
  sound: EngineSound;
}

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class EngineControls {
  readonly root: HTMLElement;
  private readonly deps: ControlsDeps;

  private runBtn!: HTMLButtonElement;
  private rpmLabel!: HTMLElement;
  private angleSlider!: HTMLInputElement;
  private angleLabel!: HTMLElement;
  private exploding = false;
  private explodeBtn!: HTMLButtonElement;
  private sectionOn = false;
  private sectionSliderValue = 0.3;
  private focusSelect!: HTMLSelectElement;
  private trackCheck!: HTMLInputElement;
  private recBtn!: HTMLButtonElement;
  private recorder: MediaRecorder | null = null;
  private scrubbing = false;

  constructor(deps: ControlsDeps) {
    this.deps = deps;
    this.root = el('aside', 'panel panel-right');
    this.root.id = 'panel-right';
    this.build();
  }

  private build(): void {
    const r = this.root;
    const { sim } = this.deps;

    // ── 엔진 조작 ──
    const s1 = this.section('엔진 조작');

    this.runBtn = el('button', 'btn btn-run', '엔진 시작') as HTMLButtonElement;
    this.runBtn.addEventListener('click', () => {
      sim.state.toggle();
      if (sim.state.running === 'running' && this.deps.sound.enabled) {
        this.deps.sound.setEnabled(true); // 컨텍스트 재개(자동재생 정책) 포함
      }
      this.sync();
    });
    s1.appendChild(this.runBtn);

    const rpmRow = this.sliderRow('RPM', 0, 8000, 50, sim.state.rpm, (v) => {
      sim.state.setRpm(v);
      this.rpmLabel.textContent = String(Math.round(v));
    });
    this.rpmLabel = rpmRow.label;
    s1.appendChild(rpmRow.row);

    // 슬로모션
    const slowRow = el('div', 'ctl-row');
    slowRow.appendChild(el('span', 'ctl-label', '슬로모션'));
    const slowSel = el('select', 'ctl-select') as HTMLSelectElement;
    for (const v of ['0.1', '0.25', '0.5', '1']) {
      const o = el('option', '', `${v}x`) as HTMLOptionElement;
      o.value = v;
      if (v === '1') o.selected = true;
      slowSel.appendChild(o);
    }
    slowSel.addEventListener('change', () => {
      sim.state.timeScale = parseFloat(slowSel.value);
    });
    slowRow.appendChild(slowSel);
    s1.appendChild(slowRow);

    // 크랭크각 스크럽 + 스텝
    const angRow = el('div', 'ctl-row');
    angRow.appendChild(el('span', 'ctl-label', '크랭크각'));
    this.angleSlider = el('input', 'ctl-range') as HTMLInputElement;
    this.angleSlider.type = 'range';
    this.angleSlider.min = '0';
    this.angleSlider.max = '720';
    this.angleSlider.step = '0.5';
    this.angleSlider.value = '0';
    this.angleSlider.addEventListener('pointerdown', () => {
      this.scrubbing = true;
      sim.state.scrubbing = true;
    });
    this.angleSlider.addEventListener('input', () => {
      sim.state.setCrankAngleDeg(parseFloat(this.angleSlider.value));
      this.angleLabel.textContent = `${parseFloat(this.angleSlider.value).toFixed(1)}°`;
    });
    const endScrub = () => {
      this.scrubbing = false;
      sim.state.scrubbing = false;
    };
    this.angleSlider.addEventListener('pointerup', endScrub);
    this.angleSlider.addEventListener('pointercancel', endScrub);
    angRow.appendChild(this.angleSlider);
    this.angleLabel = el('span', 'ctl-value', '0.0°');
    angRow.appendChild(this.angleLabel);
    s1.appendChild(angRow);

    const stepRow = el('div', 'btn-row');
    const mkStep = (label: string, deg: () => number) => {
      const b = el('button', 'btn btn-sm', label);
      b.addEventListener('click', () => {
        if (sim.state.running === 'running') sim.state.stop(); // 스텝은 정지 상태에서 정밀 조절
        sim.state.stepDegrees(deg());
        this.sync();
      });
      return b;
    };
    stepRow.appendChild(mkStep('-1°', () => -1));
    stepRow.appendChild(mkStep('+1°', () => 1));
    stepRow.appendChild(mkStep('-프레임', () => -this.frameDeg()));
    stepRow.appendChild(mkStep('+프레임', () => this.frameDeg()));
    s1.appendChild(stepRow);
    s1.appendChild(el('div', 'hint', '프레임 = 현재 RPM·속도배율 기준 1/60초 회전각'));

    // 회전 방향 표시
    const arrowRow = this.checkRow('회전 방향 표시', true, (v) => sim.setPartVisible('arrow', v));
    s1.appendChild(arrowRow);

    // ── 표시 옵션 ──
    const s2 = this.section('표시 옵션');
    s2.appendChild(this.checkRow('엔진 블록', true, (v) => sim.setPartVisible('block', v)));
    s2.appendChild(this.checkRow('실린더 헤드·밸브커버', true, (v) => sim.setPartVisible('head', v)));
    s2.appendChild(this.checkRow('피스톤', true, (v) => sim.setPartVisible('piston', v)));
    s2.appendChild(this.checkRow('커넥팅로드', true, (v) => sim.setPartVisible('rod', v)));
    s2.appendChild(this.checkRow('크랭크샤프트', true, (v) => sim.setPartVisible('crank', v)));
    s2.appendChild(this.checkRow('캠샤프트', true, (v) => sim.setPartVisible('cam', v)));
    s2.appendChild(this.checkRow('밸브', true, (v) => sim.setPartVisible('valve', v)));
    s2.appendChild(this.checkRow('연소 시각 효과', true, (v) => sim.setPartVisible('effect', v)));

    // 투명도: 부품 대상 선택 + 불투명도 슬라이더
    const tpRow = el('div', 'ctl-row');
    tpRow.appendChild(el('span', 'ctl-label', '투명도 대상'));
    const tpSel = el('select', 'ctl-select') as HTMLSelectElement;
    const targets: [TransparencyTarget, string][] = [
      ['block', '블록 (크랭크케이스·뱅크)'],
      ['head', '헤드·밸브 커버'],
      ['pipes', '흡기·배기 관'],
      ['all', '엔진 전체 (정적)'],
    ];
    for (const [value, label] of targets) {
      const o = el('option', '', label) as HTMLOptionElement;
      o.value = value;
      tpSel.appendChild(o);
    }
    tpSel.addEventListener('change', () => {
      sim.block.setTransparencyTarget(tpSel.value as TransparencyTarget);
    });
    tpRow.appendChild(tpSel);
    s2.appendChild(tpRow);

    const opRow = this.sliderRow('불투명도', 0.05, 1, 0.05, 1, (v) => {
      sim.block.setTransparencyOpacity(v);
    });
    s2.appendChild(opRow.row);
    s2.appendChild(
      el('div', 'hint', '대상을 바꾸면 이전 파트는 불투명으로 복원됩니다. X-ray는 전체를 한 번에 반투명하는 프리셋입니다.'),
    );

    // ── 고급 기능 ──
    const s3 = this.section('고급 기능');

    this.explodeBtn = el('button', 'btn', '분해 보기 (Exploded View)') as HTMLButtonElement;
    this.explodeBtn.addEventListener('click', () => {
      sim.exploded.toggle();
      this.exploding = sim.exploded.target > 0.5;
      this.explodeBtn.textContent = this.exploding ? '조립으로 (Assemble)' : '분해 (Exploded View)';
      this.explodeBtn.classList.toggle('active', this.exploding);
    });
    s3.appendChild(this.explodeBtn);

    s3.appendChild(this.checkRow('X-ray 모드', false, (v) => sim.block.setXRay(v)));

    // Section View
    s3.appendChild(
      this.checkRow('Section View (기하 절개)', false, (v) => {
        this.sectionOn = v;
        this.applySection();
      }),
    );
    const secRow = this.sliderRow('절개 위치 Z', -2.8, 2.8, 0.05, 0.3, (v) => {
      this.sectionSliderValue = v;
      this.applySection();
    });
    s3.appendChild(secRow.row);
    s3.appendChild(el('div', 'hint', '절개 평면 앞쪽(+Z)이 잘려 내부 구조가 보입니다 (실제 기하 클리핑)'));

    // Cylinder Focus
    const focusRow = el('div', 'ctl-row');
    focusRow.appendChild(el('span', 'ctl-label', '실린더 포커스'));
    this.focusSelect = el('select', 'ctl-select') as HTMLSelectElement;
    const optAll = el('option', '', '전체') as HTMLOptionElement;
    optAll.value = '0';
    this.focusSelect.appendChild(optAll);
    for (let c = 1; c <= 8; c++) {
      const o = el('option', '', `${c}기통`) as HTMLOptionElement;
      o.value = String(c);
      this.focusSelect.appendChild(o);
    }
    this.focusSelect.addEventListener('change', () => {
      const c = parseInt(this.focusSelect.value, 10);
      sim.setFocus(c);
      if (this.trackCheck.checked) this.deps.cam.setFollow(c > 0 ? c : 0);
    });
    focusRow.appendChild(this.focusSelect);
    s3.appendChild(focusRow);

    const trackRow = this.checkRow('실린더 추적 카메라', false, (v) => {
      const c = v ? Math.max(1, sim.state.focusCylinder) : 0;
      if (v && sim.state.focusCylinder === 0) {
        this.focusSelect.value = '1';
        sim.setFocus(1);
      }
      this.deps.cam.setFollow(c);
    });
    s3.appendChild(trackRow);
    this.trackCheck = trackRow.querySelector('input') as HTMLInputElement;

    // 교육 모드
    const soloRow = el('div', 'ctl-row');
    soloRow.appendChild(el('span', 'ctl-label', '교육 모드 (실린더별)'));
    const soloSel = el('select', 'ctl-select') as HTMLSelectElement;
    const oAll = el('option', '', '전체 실린더') as HTMLOptionElement;
    oAll.value = '0';
    soloSel.appendChild(oAll);
    for (let c = 1; c <= 8; c++) {
      const o = el('option', '', `${c}기통만 점화`) as HTMLOptionElement;
      o.value = String(c);
      soloSel.appendChild(o);
    }
    soloSel.addEventListener('change', () => {
      sim.state.soloCylinder = parseInt(soloSel.value, 10);
    });
    soloRow.appendChild(soloSel);
    s3.appendChild(soloRow);

    // ── 카메라 ──
    const s4 = this.section('카메라');
    const camRow = el('div', 'btn-row btn-row-wrap');
    const presets: [string, CameraPreset][] = [
      ['전체', 'overview'],
      ['정면', 'front'],
      ['측면', 'side'],
      ['상단', 'top'],
      ['크랭크 확대', 'crank'],
    ];
    for (const [label, p] of presets) {
      const b = el('button', 'btn btn-sm', label);
      b.addEventListener('click', () => this.deps.cam.goToPreset(p));
      camRow.appendChild(b);
    }
    s4.appendChild(camRow);
    s4.appendChild(this.checkRow('자동 회전 (프레젠테이션)', false, (v) => {
      this.deps.sm.controls.autoRotate = v;
      this.deps.sm.controls.autoRotateSpeed = 1.4;
    }));
    s4.appendChild(el('div', 'hint', '좌드래그 회전 · 휠 확대/축소 · 우드래그 이동'));
    s4.appendChild(
      el('div', 'hint', '크랭크샤프트 등 내부 부품은 "엔진 블록" 숨김 · X-ray · Section View와 함께 확인하세요.'),
    );

    // ── 기타 ──
    const s5 = this.section('기타');
    s5.appendChild(
      this.checkRow('엔진 사운드 (합성음)', false, (v) => {
        this.deps.sound.setEnabled(v);
      }),
    );
    s5.appendChild(el('div', 'hint', '실제 녹음이 없는 합성음입니다. RPM·점화 주파수와 동기화됩니다.'));

    const shotBtn = el('button', 'btn', '고해상도 PNG 스크린샷');
    shotBtn.addEventListener('click', () => this.screenshot());
    s5.appendChild(shotBtn);

    this.recBtn = el('button', 'btn', '구동 상태 녹화 (WebM)') as HTMLButtonElement;
    this.recBtn.addEventListener('click', () => this.toggleRecord());
    s5.appendChild(this.recBtn);

    for (const s of [s1, s2, s3, s4, s5]) r.appendChild(s);
  }

  private applySection(): void {
    // 평면 normal (0,0,-1): distance = -z + c → z > c 영역 클리핑
    sectionPlane.constant = this.sectionOn ? this.sectionSliderValue : 1000;
  }

  private frameDeg(): number {
    const st = this.deps.sim.state;
    // rpm/60 rev/s × 360° × (1/60 s) × timeScale
    return Math.max(0.5, (st.rpm * st.timeScale) / 10);
  }

  private section(title: string): HTMLElement {
    const s = el('div', 'ctl-section');
    s.appendChild(el('div', 'ctl-section-title', title));
    return s;
  }

  private checkRow(label: string, checked: boolean, onchange: (v: boolean) => void): HTMLElement {
    const row = el('label', 'ctl-row ctl-check');
    const cb = el('input', '') as HTMLInputElement;
    cb.type = 'checkbox';
    cb.checked = checked;
    cb.addEventListener('change', () => onchange(cb.checked));
    row.appendChild(cb);
    row.appendChild(el('span', 'ctl-label', label));
    return row;
  }

  private sliderRow(
    label: string,
    min: number,
    max: number,
    step: number,
    value: number,
    oninput: (v: number) => void,
  ): { row: HTMLElement; label: HTMLElement } {
    const row = el('div', 'ctl-row');
    row.appendChild(el('span', 'ctl-label', label));
    const input = el('input', 'ctl-range') as HTMLInputElement;
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('input', () => {
      oninput(parseFloat(input.value));
      lbl.textContent = input.value;
    });
    row.appendChild(input);
    const lbl = el('span', 'ctl-value', String(value));
    row.appendChild(lbl);
    return { row, label: lbl };
  }

  private screenshot(): void {
    const r = this.deps.sm.renderer;
    const prev = r.getPixelRatio();
    const hr = Math.min(4, Math.max(2, prev * 2));
    r.setPixelRatio(hr);
    this.deps.sm.render();
    r.domElement.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `v8-engine-${Date.now()}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    }, 'image/png');
    r.setPixelRatio(prev);
    this.deps.sm.render();
  }

  private toggleRecord(): void {
    if (this.recorder) {
      this.recorder.stop();
      return;
    }
    const canvas = this.deps.sm.renderer.domElement;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      window.alert('이 브라우저는 화면 녹화를 지원하지 않습니다.');
      return;
    }
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    if (!MediaRecorder.isTypeSupported(mime)) {
      window.alert('이 브라우저는 WebM 녹화를 지원하지 않습니다.');
      return;
    }
    const stream = canvas.captureStream(60);
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12_000_000 });
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: mime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `v8-engine-${Date.now()}.webm`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 8000);
      this.recorder = null;
      this.recBtn.textContent = '구동 상태 녹화 (WebM)';
      this.recBtn.classList.remove('recording');
    };
    rec.start(1000);
    this.recorder = rec;
    this.recBtn.textContent = '녹화 중… (클릭하면 정지·저장)';
    this.recBtn.classList.add('recording');
  }

  /** 메인이 저주기로 호출 — 상태 기반 UI 동기화 */
  sync(): void {
    const st = this.deps.sim.state;
    this.runBtn.textContent = st.running === 'running' ? '엔진 정지' : '엔진 시작';
    this.runBtn.classList.toggle('running', st.running === 'running');
    if (!this.scrubbing) {
      const d = st.getCrankAngleDeg();
      this.angleSlider.value = String(d);
      this.angleLabel.textContent = `${d.toFixed(1)}°`;
    }
  }
}
