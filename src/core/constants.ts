/**
 * 엔진 전역 상수 — 모든 부품 모델링과 기구학 계산이 이 값을 공유한다.
 * 좌표계: X = 크랭크샤프트 축(전후), +Y = 위, +Z = 좌측(우 뱅크가 +Z로 기울어짐).
 * 단위는 임의의 세계 단위(약 1 단위 ≈ 1 dm).
 */

export const DEG = Math.PI / 180;

/** 크랭크 반경 (스트로크 / 2) */
export const CRANK_RADIUS = 0.5;
/** 커넥팅로드 중심 간 길이 */
export const ROD_LENGTH = 1.7;
/** 실린더 보어 반경 */
export const BORE_RADIUS = 0.52;
/** 피스톤 반경 */
export const PISTON_RADIUS = 0.5;
/** 크랭크핀 축방향 간격 */
export const PIN_SPACING = 1.5;
/** 공유 크랭크핀 위에서 좌·우 커넥팅로드 빅엔드의 축방향 오프셋 (간섭 방지) */
export const ROD_BIGEND_OFFSET = 0.16;

/** 크랭크핀 4개의 축방향 위치 (앞→뒤) */
export const PIN_X = [-2.25, -0.75, 0.75, 2.25];
/** 크랭크핀 위상각 (cross-plane: 90도 간격). PIN_X와 인덱스로 대응. */
export const PIN_PHASE_DEG = [315, 45, 225, 135];

/**
 * 실린더 번호(1~8) → 크랭크핀 인덱스 (0~3).
 * 핀별 공유 쌍: pin0=(1,8) pin1=(3,6) pin2=(5,4) pin3=(7,2) — 매 핀에 좌·우 각 1개씩.
 * 이 배치가 점화 순서 1-8-4-3-6-5-7-2의 90도 간격과 기구학 TDC를 동시에 만족한다:
 *   TDC각(크랭크) = (뱅크각 - 핀위상) mod 360 → 1@0 8@90 4@180 3@270 6@360 5@450 7@540 2@630
 */
export const CYL_PIN: number[] = [0, 3, 1, 2, 2, 1, 3, 0]; // [cyl1..cyl8]
/** 실린더 번호 → 뱅크: 'L' = 좌 뱅크(-Z 경사), 'R' = 우 뱅크(+Z 경사) */
export const CYL_BANK: ('L' | 'R')[] = ['L', 'R', 'L', 'R', 'L', 'R', 'L', 'R'];

/**
 * 실린더별 점화각(크랭크각, 0~720). 기준: θ=0 에서 1기통 폭발 시작(TDC).
 * 점화 순서 1-8-4-3-6-5-7-2 가 크랭크각 90도 간격을 만족한다.
 *   0°:1기통 → 90°:8기통 → 180°:4기통 → 270°:3기통
 *   → 360°:6기통 → 450°:5기통 → 540°:7기통 → 630°:2기통
 */
export const FIRING_ORDER: number[] = [1, 8, 4, 3, 6, 5, 7, 2];
export const FIRE_ANGLE: number[] = [0, 630, 270, 180, 450, 360, 540, 90]; // [cyl1..cyl8]

/** 실린더 번호 → 축방향 위치(크랭크핀 x). 같은 핀을 공유하는 좌·우 실린더는 같은 x. */
export function cylAxisX(cyl: number): number {
  return PIN_X[CYL_PIN[cyl - 1]];
}

/** 실린더 번호 → 뱅크 기울기각(라디안). 우 뱅크 +45°, 좌 뱅크 -45° (Y축 기준, +Z 방향이 양의 각) */
export function cylBankAngle(cyl: number): number {
  return CYL_BANK[cyl - 1] === 'R' ? 45 * DEG : -45 * DEG;
}

/** 실린더 중심축 단위벡터 u (크랭크 중심 → 실린더 방향) */
export function cylAxisU(cyl: number): [number, number, number] {
  const b = cylBankAngle(cyl);
  return [0, Math.cos(b), Math.sin(b)];
}

/** 실린더 중심축에 수직인 단위벡터 v (YZ 평면 내, u에서 +90도 회전) */
export function cylAxisV(cyl: number): [number, number, number] {
  const b = cylBankAngle(cyl);
  return [0, -Math.sin(b), Math.cos(b)];
}

/** 실린더 번호 → 핀 위상각(라디안) */
export function cylPinPhase(cyl: number): number {
  return PIN_PHASE_DEG[CYL_PIN[cyl - 1]] * DEG;
}

// ── 4행정 사이클 정의 ─────────────────────────────────────────────
// cycle = (θ - fireAngle) mod 720
//   [0,180)   폭발(동력)  — 0°에서 점화, TDC
//   [180,360) 배기
//   [360,540) 흡기
//   [540,720) 압축        — 720°(=0°)에서 다시 점화
export const STROKE_POWER = 0;
export const STROKE_EXHAUST = 1;
export const STROKE_INTAKE = 2;
export const STROKE_COMPRESSION = 3;

export const STROKE_NAMES_KO = ['폭발', '배기', '흡기', '압축'];

/** 캠(밸브) 작동 구간: 크랭크각 기준 개방-폐쇄, 최대 리프트는 중앙 */
export const VALVE_MAX_LIFT = 0.12;
export const EXHAUST_WINDOW: [number, number] = [170, 400]; // 배기 밸브 (배기행정 중심 270도)
export const INTAKE_WINDOW: [number, number] = [350, 580];  // 흡기 밸브 (흡기행정 중심 450도, TDC 오버랩)

/**
 * 밸브 리프트 — 크랭크각 θ(0~720)와 실린더 점화각을 받아 0~VALVE_MAX_LIFT 반환.
 * 코사인 범프: 구간 시작·끝에서 0, 중앙에서 최대.
 */
export function valveLift(crankDeg: number, fireAngle: number, window: [number, number]): number {
  const c = (((crankDeg - fireAngle) % 720) + 720) % 720; // cycle angle
  let [o, cl] = window;
  // 구간이 720 경계를 넘는지 확인 (예: [700, 100])
  let t: number;
  if (cl < o) {
    // 경계 초과: c가 [o,720) ∪ [0, cl-o+720... ] — 정규화
    const span = 720 - o + cl;
    const cc = c >= o ? c - o : c + 720 - o;
    t = cc / span;
  } else {
    if (c < o || c > cl) return 0;
    t = (c - o) / (cl - o);
  }
  if (t < 0 || t > 1) return 0;
  return VALVE_MAX_LIFT * 0.5 * (1 - Math.cos(2 * Math.PI * t));
}

/** 캠샤프트 각도(라디안) — 크랭크의 정확히 1/2 */
export function camAngle(crankRad: number): number {
  return crankRad / 2;
}
