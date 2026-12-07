/**
 * EngineState — 엔진 공유 상태. 크랭크각이 단일 진실 공급원(Single Source of Truth).
 * 렌더링 FPS와 무관하게 시간 기반(dt)으로 각도를 적분하고,
 * RPM·속도 배율·크랭크각 스크럽·스텝 제어를 모두 이 모듈에서 중재한다.
 */

export type EngineRunState = 'running' | 'stopped';

const TWO_PI = Math.PI * 2;
const DEG720 = Math.PI * 4; // 720도 = 4π 라디안

export class EngineState {
  /** 크랭크각 (라디안, 0~4π = 0~720도) — 모든 기구화의 입력 */
  crankAngle = 0;
  /** 설정 RPM (0~8000) */
  rpm = 900;
  /** 시간 배율 (슬로모션) */
  timeScale = 1;
  running: EngineRunState = 'stopped';
  /** 크랭크각 직접 조절 중 여부 (실행 중에도 스크럽 가능) */
  scrubbing = false;
  /** 실린더 포커스 (0 = 전체, 1~8 = 해당 실린더 강조) */
  focusCylinder = 0;
  /** 특정 실린더만 작동하는 교육 모드 (0 = 전체) */
  soloCylinder = 0;

  /** 최근 프레임의 피스톤 축방향 속도 (m/s 환산 표시용, 라디안당 값) */
  lastPistonVelocity = 0;

  /** 크랭크각 적분: dt(초) 만큼 진행.running 이 아니면 0. */
  update(dt: number): void {
    if (this.running !== 'running' || this.scrubbing) return;
    const omega = (this.rpm / 60) * TWO_PI * this.timeScale; // rad/s
    this.crankAngle = (this.crankAngle + omega * dt) % DEG720;
    if (this.crankAngle < 0) this.crankAngle += DEG720;
  }

  /** 크랭크각 직접 설정 (0~720도) */
  setCrankAngleDeg(deg: number): void {
    const d = ((deg % 720) + 720) % 720;
    this.crankAngle = d * (Math.PI / 180);
  }

  getCrankAngleDeg(): number {
    return (this.crankAngle * 180) / Math.PI;
  }

  /** 스텝: 방향 dir(±1) × 도 (0.1도 단위 허용) */
  stepDegrees(deg: number): void {
    this.setCrankAngleDeg(this.getCrankAngleDeg() + deg);
  }

  start(): void {
    this.running = 'running';
  }

  stop(): void {
    this.running = 'stopped';
  }

  toggle(): void {
    if (this.running === 'running') this.stop();
    else this.start();
  }

  setRpm(rpm: number): void {
    this.rpm = Math.min(8000, Math.max(0, rpm));
  }

  /** 캠샤프트 각도(도) — 크랭크의 1/2, 0~360 */
  getCamAngleDeg(): number {
    return this.getCrankAngleDeg() / 2;
  }
}
