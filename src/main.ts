/**
 * main — 애플리케이션 부트스트랩.
 *
 * 레이아웃: 왼쪽 HUD(엔진 정보) | 중앙 3D 뷰포트 | 오른쪽 조작 패널.
 * 루프: renderer.setAnimationLoop — dt 기반 시뮬레이션 (FPS와 무관하게 엔진 회전 일관성 유지).
 */

import './styles.css';
import * as THREE from 'three';
import { SceneManager } from './scene/SceneManager';
import { EngineSimulation } from './core/EngineSimulation';
import { CameraController } from './scene/CameraController';
import { EngineSound } from './audio/EngineSound';
import { EngineHUD } from './ui/EngineHUD';
import { EngineControls } from './controls/EngineControls';

function main(): void {
  const app = document.getElementById('app');
  if (!app) throw new Error('#app 요소를 찾을 수 없습니다');
  app.textContent = '';

  const viewport = document.createElement('div');
  viewport.id = 'viewport';
  app.appendChild(viewport);

  const sm = new SceneManager(viewport);
  const sim = new EngineSimulation(sm.scene);
  const cam = new CameraController(sm.camera, sm.controls);
  const sound = new EngineSound();

  // 클린 모드 (?clean=1): 패널을 숨기고 뷰포트만 전체 화면으로 (영상·스크린샷용)
  if (new URLSearchParams(location.search).get('clean') === '1') {
    document.body.classList.add('clean');
  }

  const hud = new EngineHUD(sim);
  const controls = new EngineControls({ sim, sm, cam, sound });
  app.appendChild(hud.root);
  app.appendChild(controls.root);

  const clock = new THREE.Clock();
  let syncAcc = 0;

  sm.renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05); // 탭 전환 후 점프 방지
    sim.update(dt);
    cam.update(dt);
    sm.render();
    hud.update(dt);
    sound.update(sim.state.rpm, sim.state.running === 'running', sim.state.timeScale);
    syncAcc += dt;
    if (syncAcc >= 0.1) {
      syncAcc = 0;
      controls.sync();
    }
  });

  // 디버그: 전역 노출 (검증 스크립트에서 상태 참조)
  (window as unknown as Record<string, unknown>).__v8 = { sim, sm, cam, sound, controls, hud };
}

main();
