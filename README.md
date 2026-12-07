# Interactive 3D V8 Engine Simulator

Explore a 90° cross-plane V8 and its four-stroke cycle in your browser. The pistons and connecting rods follow slider-crank geometry, the camshafts turn at half crankshaft speed, and the eight cylinders fire in the order **1-8-4-3-6-5-7-2**, spaced 90° apart across a 720° cycle.

[Watch the original demo on Reddit](https://www.reddit.com/r/LocalLLM/comments/1ye1vep/)

## Run from source

Use **Node.js 24** and a desktop browser with **WebGL 2** enabled. From the project folder:

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173** or the address printed by Vite. Run it through the server, not by double-clicking the source HTML file. Running the simulator does **not** require an AI model, a Basalt server, an API key, or an RTX 5090.

## Try it

1. Click **엔진 시작** (Start engine), adjust **RPM**, and set **슬로모션** (Slow motion) to **0.25×** to see the parts move.
2. Stop the engine and scrub **크랭크각** (Crank angle) through 0–720°, or use **−1° / +1°** to step through it. The HUD shows the current stroke for each cylinder.
3. Use **X-ray**, **Section View**, or **분해 보기** (Exploded view) to expose the moving parts. Choose **실린더 포커스** (Cylinder focus) to highlight one cylinder.
4. Drag with the left mouse button to orbit, scroll to zoom, and drag with the right button to pan. The optional engine sound is synthesized; enable it from the controls. Add `?clean=1` to hide the panels for recording.

The app interface is in Korean. The translations above cover the main controls.

## Build and test

```sh
npm test
npm run build -- --base ./
npm run preview
```

The build runs TypeScript type-checking and creates a static site in `dist/`. The relative base allows the build to be served from a subdirectory, such as a GitHub Pages project site. The tests cover slider-crank kinematics, cross-plane phasing, valve motion/clearance, and the firing sequence.

## How it was made

The simulator was an experiment in building a mechanical visualization with a local LLM: **Qwen4-35B-A3B NVFP4**, running in **Basalt** at **xhigh** reasoning effort on a single **RTX 5090 (32 GB)**. The app itself is written in **TypeScript**, rendered with **Three.js**, and built with **Vite**.

This is an educational kinematics visualization, not an engineering validation tool. It does not calculate torque, power, or fuel injection. Section view clips the geometry without capping the cut surface, and the audio is not a recording of a real engine.
