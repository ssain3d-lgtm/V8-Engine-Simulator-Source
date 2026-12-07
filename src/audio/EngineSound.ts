/**
 * EngineSound — 크랭크 회전과 동기화된 합성 엔진 사운드 (WebAudio).
 *
 * 실제 엔진 녹음이 없으므로 전적으로 합성음이며, UI에 "합성음"으로 명시한다.
 * 구성:
 *  - 점화 맥락: 실린더 8개 × 2크랭크 회전 = 1회전당 4회 점화 → 기본 주파수
 *    f = RPM/60 × 4. PeriodicWave(고조파) + 소프트 클립 WaveShaper + lowpass.
 *  - 서브 럼블: f/2 사인파.
 *  - 기계 마모음(화이트 노이즈): bandpass, 게인 ∝ RPM.
 *  - RPM 변화에는 setTargetAtTime으로 주파수/게인을 스무딩한다.
 */

export class EngineSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private fireOsc: OscillatorNode | null = null;
  private fireGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private noiseSrc: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  enabled = false;

  /** 사용자 제스처 내에서만 생성 가능 — 시작 버튼 등 클릭 핸들러에서 호출 */
  ensureContext(): void {
    if (this.ctx) return;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // 점화 맥락 오실레이터 (PeriodicWave: V8 배기 펄스 느낌)
    const nHarmonics = 10;
    const real = new Float32Array(nHarmonics);
    const imag = new Float32Array(nHarmonics);
    for (let i = 1; i < nHarmonics; i++) {
      imag[i] = 1 / (i * i); // sawtooth 계열 감쇠
    }
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    this.fireOsc = ctx.createOscillator();
    this.fireOsc.setPeriodicWave(wave);
    this.fireOsc.frequency.value = 60;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0.5;

    // 소프트 클립
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 400;
    this.filter.Q.value = 0.8;

    this.fireOsc.connect(this.fireGain);
    this.fireGain.connect(shaper);
    shaper.connect(this.filter);
    this.filter.connect(this.master);

    // 서브 럼블
    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 30;
    this.subGain = ctx.createGain();
    this.subGain.gain.value = 0.6;
    this.subOsc.connect(this.subGain);
    this.subGain.connect(this.master);

    // 화이트 노이즈 (베어링/공기류)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseSrc = ctx.createBufferSource();
    this.noiseSrc.buffer = buf;
    this.noiseSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.6;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.02;
    this.noiseSrc.connect(bp);
    bp.connect(this.noiseGain);
    this.noiseGain.connect(this.master);

    this.fireOsc.start();
    this.subOsc.start();
    this.noiseSrc.start();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      void this.ctx?.resume();
    }
    this.applyVolume();
  }

  /** 녹음·스트림 등 외부 탭용 마스터 게인 (컨텍스트 미생성 시 null) */
  getMasterNode(): GainNode | null {
    return this.master;
  }

  private applyVolume(): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? 0.5 : 0, t, 0.08);
  }

  /** 엔진 구동 상태 갱신 — 매 프레임 호출 가능 (파라미터 스무딩 내장) */
  update(rpm: number, running: boolean, timeScale: number, driveRatio?: number): void {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const eff = running ? rpm * Math.max(0.15, timeScale) : 0; // 슬로모션에서도 들리 않도록 하한
    const fFire = (eff / 60) * 4;
    this.fireOsc?.frequency.setTargetAtTime(Math.max(8, fFire), t, 0.1);
    this.subOsc?.frequency.setTargetAtTime(Math.max(4, fFire / 2), t, 0.1);
    this.filter?.frequency.setTargetAtTime(220 + eff * 0.16, t, 0.15);
    // driveRatio: 강도(0~1) 명시 지정 — 피치(시각 배율)와 강도를 분리하고 싶을 때
    const drive = driveRatio ?? Math.min(1, eff / 8000);
    this.fireGain?.gain.setTargetAtTime(0.28 + drive * 0.4, t, 0.12);
    this.subGain?.gain.setTargetAtTime(0.35 + drive * 0.45, t, 0.12);
    this.noiseGain?.gain.setTargetAtTime(0.008 + drive * 0.05, t, 0.12);
  }

  dispose(): void {
    this.fireOsc?.stop();
    this.subOsc?.stop();
    this.noiseSrc?.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
