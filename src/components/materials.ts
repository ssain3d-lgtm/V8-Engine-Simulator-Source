/**
 * 공통 재질·지오메트리 풀.
 * 성능 요구사항: 재질과 지오메트리를 공유하고, 불필요한 생성을 금지한다.
 * 잘라내기(Section View)를 위해 모든 외부 재질에 클리핑 플레인 훅을 단다.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Section View용 클리핑 플레인 — SceneManager가 상시 참조하며 normal/constant를 갱신한다. */
export const sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1000);

/** 잘라내기에 참여하는 재질 등록부 */
export const clippableMaterials: THREE.Material[] = [];

export function registerClipping<T extends THREE.Material>(mat: T): T {
  mat.clippingPlanes = [sectionPlane];
  mat.clipShadows = true;
  clippableMaterials.push(mat);
  return mat;
}

export interface MaterialSet {
  aluminum: THREE.MeshStandardMaterial;
  aluminumDark: THREE.MeshStandardMaterial;
  blockAluminum: THREE.MeshStandardMaterial;
  blockDark: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  castIron: THREE.MeshStandardMaterial;
  piston: THREE.MeshStandardMaterial;
  ring: THREE.MeshStandardMaterial;
  bearing: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  valveHead: THREE.MeshStandardMaterial;
  valveStem: THREE.MeshStandardMaterial;
  spring: THREE.MeshStandardMaterial;
  coverRed: THREE.MeshStandardMaterial;
  coverBlack: THREE.MeshStandardMaterial;
  intakePlenum: THREE.MeshStandardMaterial;
  exhaust: THREE.MeshStandardMaterial;
  flywheel: THREE.MeshStandardMaterial;
  plug: THREE.MeshStandardMaterial;
  plugCeramic: THREE.MeshStandardMaterial;
  glassDark: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
}

let cached: MaterialSet | null = null;

/**
 * 주조 금속 절차적 노이즈 텍스처 — bumpMap·roughnessMap에 함께 사용.
 * 캐스트 알미늄/주철 표면의 미세 거친함을 준다. 최초 1회 생성 후 공유.
 */
let castTex: THREE.CanvasTexture | null = null;
export function getCastTexture(): THREE.CanvasTexture {
  if (castTex) return castTex;
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('캔버스 2D 컨텍스트 없음');
  // 값 노이즈: 랜덤 스페클을 2회 박스 스무딩
  let h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = Math.random();
  const sm = new Float32Array(n * n);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            s += h[((y + dy + n) % n) * n + ((x + dx + n) % n)];
          }
        }
        sm[y * n + x] = s / 9;
      }
    }
    h.set(sm);
  }
  const img = ctx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = Math.round(128 + (sm[i] - 0.5) * 96);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  castTex = new THREE.CanvasTexture(cv);
  castTex.wrapS = THREE.RepeatWrapping;
  castTex.wrapT = THREE.RepeatWrapping;
  castTex.repeat.set(3, 3);
  return castTex;
}

/** 재질 세트 (싱글톤 — 최초 생성 후 공유) */
export function getMaterials(): MaterialSet {
  if (cached) return cached;

  const std = (p: THREE.MeshStandardMaterialParameters) => registerClipping(new THREE.MeshStandardMaterial(p));
  const phys = (p: THREE.MeshPhysicalMaterialParameters) => registerClipping(new THREE.MeshPhysicalMaterial(p));
  const cast = getCastTexture();

  cached = {
    // 주조 알미늄 블록: 낮은 금속도 + 높은 거칠기 + 주조 노이즈 (리얼리스틱한 무광 주조면)
    aluminum: std({ color: 0xb0b5bc, metalness: 0.8, roughness: 0.45, envMapIntensity: 0.9 }),
    aluminumDark: std({ color: 0x868b92, metalness: 0.78, roughness: 0.52, envMapIntensity: 0.85 }),
    blockAluminum: std({
      color: 0x9ba0a7,
      metalness: 0.72,
      roughness: 0.66,
      bumpMap: cast,
      bumpScale: 0.12,
      roughnessMap: cast,
      envMapIntensity: 0.85,
    }),
    blockDark: std({
      color: 0x666c73,
      metalness: 0.68,
      roughness: 0.7,
      bumpMap: cast,
      bumpScale: 0.12,
      roughnessMap: cast,
      envMapIntensity: 0.8,
    }),
    steel: std({ color: 0x9aa0a8, metalness: 1.0, roughness: 0.26, envMapIntensity: 1.0 }),
    steelDark: std({ color: 0x565c64, metalness: 0.9, roughness: 0.4, envMapIntensity: 0.9 }),
    castIron: std({
      color: 0x5c6066,
      metalness: 0.66,
      roughness: 0.72,
      bumpMap: cast,
      bumpScale: 0.14,
      roughnessMap: cast,
      envMapIntensity: 0.75,
    }),
    piston: std({ color: 0xdde1e6, metalness: 0.9, roughness: 0.32, envMapIntensity: 1.0 }),
    ring: std({ color: 0x33363b, metalness: 0.92, roughness: 0.32 }),
    bearing: std({ color: 0xc9a86a, metalness: 0.9, roughness: 0.35 }),
    copper: std({ color: 0xb87333, metalness: 0.9, roughness: 0.38 }),
    rubber: std({ color: 0x1d2025, metalness: 0.05, roughness: 0.92 }),
    valveHead: std({ color: 0xc8ccd2, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.0 }),
    valveStem: std({ color: 0xaeb3ba, metalness: 0.95, roughness: 0.28 }),
    spring: std({ color: 0x848a93, metalness: 0.9, roughness: 0.38 }),
    // 밸브 커버: 카시트 코트된 광택 페인트 (금속도 낮춤)
    coverRed: phys({
      color: 0x9c1f28,
      metalness: 0.22,
      roughness: 0.46,
      clearcoat: 1.0,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.0,
    }),
    coverBlack: phys({ color: 0x23262b, metalness: 0.3, roughness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.3 }),
    intakePlenum: std({ color: 0x9ba0a7, metalness: 0.82, roughness: 0.4, envMapIntensity: 0.9 }),
    // 배기 매니폴드: 스테인리스 (열 변색은 색 톤으로만 미묘하게)
    exhaust: std({ color: 0x8d9199, metalness: 0.95, roughness: 0.42, envMapIntensity: 1.0 }),
    flywheel: std({ color: 0x4e5258, metalness: 0.92, roughness: 0.32, envMapIntensity: 0.9 }),
    plug: std({ color: 0xd9dde2, metalness: 0.9, roughness: 0.28 }),
    plugCeramic: std({ color: 0xe8e4da, metalness: 0.05, roughness: 0.55 }),
    glassDark: std({ color: 0x1c2026, metalness: 0.3, roughness: 0.15, transparent: true, opacity: 0.55 }),
    // 바닥: 약한 반사로 스튜디오 조명 반사감을 준다
    floor: new THREE.MeshStandardMaterial({ color: 0x0e1013, metalness: 0.35, roughness: 0.5 }),
  };
  // 바닥은 클리핑 제외 (엔더 아님)
  return cached;
}

/**
 * 실린더 포커스용 재질 변형 (지연 생성·캐시).
 * hi: 강조(주황 발광), dim: 반투명 흐림. 원본 재질의 클리핑 설정은 clone이 상속한다.
 */
const focusVariantCache = new Map<string, THREE.Material>();
export function focusVariant(base: THREE.Material, mode: 'hi' | 'dim'): THREE.Material {
  const key = `${base.uuid}:${mode}`;
  let m = focusVariantCache.get(key);
  if (!m) {
    const c = base.clone() as THREE.MeshStandardMaterial;
    if (mode === 'hi') {
      c.emissive = new THREE.Color(0xff7a18);
      c.emissiveIntensity = 0.55;
    } else {
      c.transparent = true;
      c.opacity = 0.18;
      c.depthWrite = false;
    }
    registerClipping(c);
    focusVariantCache.set(key, c);
    m = c;
  }
  return m;
}

/** 그룹 내 모든 메시의 원본 재질을 기억하고 hi/dim/원본으로 전환 (포커스 모드용) */
export function applyFocusState(root: THREE.Object3D, mode: 'normal' | 'hi' | 'dim'): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.userData.origMat) mesh.userData.origMat = mesh.material;
    const orig = mesh.userData.origMat as THREE.Material;
    mesh.material = mode === 'normal' ? orig : focusVariant(orig, mode);
  });
}

/** 지오메트리 캐시 — 같은 인자로 다시 부를 때 재생성 금지 */
const geoCache = new Map<string, THREE.BufferGeometry>();

export function cachedCylinder(rt: number, rb: number, h: number, seg = 24, open = false): THREE.CylinderGeometry {
  const key = `cyl:${rt}:${rb}:${h}:${seg}:${open}`;
  let g = geoCache.get(key) as THREE.CylinderGeometry | undefined;
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    geoCache.set(key, g);
  }
  return g;
}

export function cachedBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `box:${w}:${h}:${d}`;
  let g = geoCache.get(key) as THREE.BoxGeometry | undefined;
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

export function cachedTorus(radius: number, tube: number, seg = 12, tubularSeg = 32): THREE.TorusGeometry {
  const key = `tor:${radius}:${tube}:${seg}:${tubularSeg}`;
  let g = geoCache.get(key) as THREE.TorusGeometry | undefined;
  if (!g) {
    g = new THREE.TorusGeometry(radius, tube, seg, tubularSeg);
    geoCache.set(key, g);
  }
  return g;
}

export function cachedSphere(radius: number, seg = 16): THREE.SphereGeometry {
  const key = `sph:${radius}:${seg}`;
  let g = geoCache.get(key) as THREE.SphereGeometry | undefined;
  if (!g) {
    g = new THREE.SphereGeometry(radius, seg, Math.max(8, seg >> 1));
    geoCache.set(key, g);
  }
  return g;
}

/**
 * 나사 머리 육각지오메트리 (육각 기둥) — 볼트·너트 공용.
 */
export function cachedHexBolt(radius = 0.05, h = 0.05): THREE.CylinderGeometry {
  const key = `hex:${radius}:${h}`;
  let g = geoCache.get(key) as THREE.CylinderGeometry | undefined;
  if (!g) {
    g = new THREE.CylinderGeometry(radius, radius, h, 6);
    geoCache.set(key, g);
  }
  return g;
}

/** 뱅크 보어 튜브 — 실린더 보어(속이 빈 관) 지오메트리. 축은 +Y. */
export function cachedBoreTube(innerR: number, wall: number, h: number, seg = 28): THREE.CylinderGeometry {
  const key = `bore:${innerR}:${wall}:${h}:${seg}`;
  let g = geoCache.get(key) as THREE.CylinderGeometry | undefined;
  if (!g) {
    // 겉면 + 안면 + 상하 링으로 닫힌 관
    const outer = new THREE.CylinderGeometry(innerR + wall, innerR + wall, h, seg, 1, true);
    const inner = new THREE.CylinderGeometry(innerR, innerR, h, seg, 1, true);
    inner.scale(-1, 1, 1); // 면 뒤집기 (안쪽면)
    const ringTop = new THREE.RingGeometry(innerR, innerR + wall, seg);
    ringTop.rotateX(-Math.PI / 2);
    ringTop.translate(0, h / 2, 0);
    const ringBot = new THREE.RingGeometry(innerR, innerR + wall, seg);
    ringBot.rotateX(Math.PI / 2);
    ringBot.translate(0, -h / 2, 0);
    const merged = mergeGeometries([outer, inner, ringTop, ringBot]);
    if (!merged) throw new Error('보어 튜브 지오메트리 병합 실패');
    g = merged as THREE.CylinderGeometry;
    geoCache.set(key, g);
  }
  return g;
}

/** 볼트 한 개 (육각 머리 + 대롱) — 헤드·커버 고정용 장식 */
export function makeBolt(materials: MaterialSet, radius = 0.045, len = 0.09): THREE.Group {
  const g = new THREE.Group();
  const head = new THREE.Mesh(cachedHexBolt(radius, radius * 0.9), materials.steelDark);
  head.position.y = len / 2;
  const shaft = new THREE.Mesh(cachedCylinder(radius * 0.55, radius * 0.55, len, 10), materials.steelDark);
  g.add(head, shaft);
  return g;
}
