/**
 * SceneManager — 렌더러, 씬, 카메라, 조명, 환경, 바닥, 리사이즈 대응.
 *
 * 렌더링 품질:
 * - PBR(MeshStandardMaterial) + RoomEnvironment 기반 환경광 (PMREM)
 * - ACES Filmic 톤매핑, 그림자 맵(PCF), 헤미스피어+디레크셔널 3-point 조명
 * - 로컬 클리핑 활성화 (Section View)
 * - ResizeObserver 기반 캔버스 크기 대응, pixel ratio 2 제한
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  private readonly container: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly pmrem: THREE.PMREMGenerator;

  constructor(container: HTMLElement) {
    this.container = container;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.camera.position.set(7.5, 5.5, 8.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // 고해상도 스크린샷용
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // r186+: PCFSoft는 deprecated
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.localClippingEnabled = true; // Section View
    container.appendChild(this.renderer.domElement);

    // 배경·포그
    this.scene.background = new THREE.Color(0x0c0e12);
    this.scene.fog = new THREE.FogExp2(0x0c0e12, 0.014);

    // 환경광 (PBR 반사)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = this.pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.75;
    roomEnv.dispose();

    this.buildLights();
    this.buildFloor();

    // OrbitControls: 좌드래그 회전, 휠 확대/축소, 우드래그 이동
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.1, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 40;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.update();

    // 리사이즈 대응
    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(container);
    this.onResize();
  }

  private buildLights(): void {
    // Key: 주광 (그림자)
    const key = new THREE.DirectionalLight(0xfff4e8, 2.4);
    key.position.set(6.5, 9.5, 7.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 30;
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    // Fill: 차광 (파스텔 남색) — 대비를 살리기 위해 의도적으로 약하게
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.6);
    fill.position.set(-7.5, 4.5, -6.5);
    this.scene.add(fill);

    // Rim: 백라이트 (따뜻한 엣지) — 실루엣 분리감
    const rim = new THREE.DirectionalLight(0xffd9b0, 1.2);
    rim.position.set(1.5, 3.5, -9.5);
    this.scene.add(rim);

    // Ambient: 하늘바닥
    const hemi = new THREE.HemisphereLight(0x8899bb, 0x22201e, 0.35);
    this.scene.add(hemi);
  }

  private buildFloor(): void {
    const floorGeo = new THREE.CircleGeometry(26, 48);
    floorGeo.rotateX(-Math.PI / 2);
    // 스튜디오 바닥: 약한 반사로 엔진 반사감을 준다
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0e1013,
      metalness: 0.35,
      roughness: 0.5,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -2.2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(44, 44, 0x2c3340, 0x1b2029);
    grid.position.y = -2.19;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    this.scene.add(grid);
  }

  private onResize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
