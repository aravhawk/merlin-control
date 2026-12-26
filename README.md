# Merlin 1D

A 3D SpaceX Merlin 1D rocket engine that you move with your bare hands through a webcam. Grab it, rotate it, zoom and pan with two hands, flick it into a spin, then catch it. It's a browser take on the hand-tracking part of SpaceX's 2013 [*The Future of Design*](https://www.youtube.com/watch?v=xNqs_S-zEBY) demo.

**Live: <https://merlin.aravjain.dev>**

## Run it locally

Needs Node.js 26 or newer and pnpm.

```bash
pnpm install   # also copies the MediaPipe WASM runtime and downloads the hand model into public/
pnpm run dev   # http://localhost:5173
```

Press **Hand tracking** (or `C`) and allow camera access. Browsers only give camera access on `https://` or `localhost`, so use `pnpm run lan` to test from another device.

| Command | What it does |
| --- | --- |
| `pnpm run dev` | Dev server with hot reload |
| `pnpm run build` | Type-check and build into `dist/`, with the model and WASM included |
| `pnpm run preview` | Serve `dist/` on port 4173 |
| `pnpm test` | Unit tests (`node:test`, synthetic hands, no browser needed) |
| `pnpm run typecheck` | `tsc` in strict mode |
| `pnpm run model:stats` | Edge and triangle counts per engine assembly |
| `pnpm run lan` | Build (without type-checking) and serve over self-signed HTTPS on port 4173 |
| `pnpm run lan:dev` | Dev server over self-signed HTTPS on port 5173 |

## Controls

You rotate, zoom and pan the engine with your hands; the mouse and touch screen can't do that. Keyboard shortcuts work without a camera.

| Gesture | Effect |
| --- | --- |
| Open palm | **Grab.** Move your hand to rotate; twist it to roll. |
| Fist | **Release.** Reposition your hand without moving the engine. |
| Move fast, then close your fist | **Flick.** The engine keeps spinning. |
| Open palm while it spins | **Catch.** The spin eases to a stop. |
| Two open palms | Spread to zoom in, move together to pan, twist to roll. |

For best tracking, light your hand evenly and hold it 40 to 80 cm from the camera, palm facing it.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| `1` `2` `3` | Wireframe · solid · both | `C` | Hand tracking on / off |
| `4`–`8` | Front · side · top · bottom · iso | `T` | Camera preview |
| `R` | Reset view | `L` | Part labels |
| `E` | Exploded view | `P` | Parts drawer |
| `Space` | Stop the spin | `S` | Settings drawer |
| `O` | Rotate model ⇄ orbit camera | `G` | Holographic glass |
| `B` | Glow | `A` | Anaglyph 3D (red / cyan) |
| `Q` | Cycle render quality | `V` | Enter VR (when available) |
| `M` | Mute | `F` | Fullscreen |
| `I` | Clear isolation | `Esc` | Close panels or clear isolation |
| `H` | Hide interface | `?` | Help |

In the **Parts** drawer, hover a part to highlight it or click it to isolate it. In VR, grab with a controller or a hand pinch.

## Privacy

Camera frames are processed on your device and are not uploaded. MediaPipe sends Google metrics about the performance and use of its APIs; see its [privacy notice](https://goo.gle/mediapipe-privacy).

## Stack

TypeScript, [Three.js](https://threejs.org), [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) and Vite, tested with `node:test`. The live site is hosted on Vercel.

## Code

```
src/
  main.ts       app wiring and frame loop
  state.ts      settings store (saved to localStorage)
  model/        geom.ts (primitive kit), merlin.ts (the engine)
  scene/        renderer, lights, post-processing, view modes
  tracking/     camera, One-Euro filtering, gestures
  kinematics/   rig.ts (quaternion motion and momentum)
  ui/ audio/ xr/
  perf.ts       adaptive render quality
scripts/        asset fetch, model stats, share card and icon generators
tests/          node:test suites
```

Camera frames go through `HandLandmarker`, `HandPipeline` (filtering and open/closed detection), `GestureController` and `Rig` to the scene. To tune the feel, edit `GAINS` in `tracking/gestures.ts`, `DEFAULTS` in `tracking/handPipeline.ts`, or the time constants on `Rig`.

The engine has no mesh files. It is generated at load time from surfaces of revolution, swept tubes and bolt patterns. Its proportions follow the public engine layout; it is not a licensed CAD export. Units are metres, with +Y along the thrust axis.

Sound effects are synthesised with WebAudio. If `public/wasm` or `public/models` is missing, the app loads them from jsDelivr and Google's model CDN.

## Share card, icons and SEO

The production URL is written into `index.html`, `public/robots.txt`, `public/sitemap.xml`, `scripts/og-image.ts`, `tests/head.ts` and the text on `public/og-image.png`. Change them together.

To redraw the share card from the engine model:

```bash
node scripts/og-image.ts og-card.html
```

Open `og-card.html` at exactly 1200 × 630 with a device pixel ratio of 1, wait for the web font, and save a screenshot over `public/og-image.png`.

To redraw the icons:

```bash
node scripts/icons.ts icons-out
```

Copy `icons-out/favicon.svg` to `public/favicon.svg`. Screenshot `icons-out/icon-bleed.svg` at 512 × 512 (device pixel ratio 1) for `public/icon-512.png`, then scale it to `icon-192.png` (192 px) and `apple-touch-icon.png` (180 px). `favicon.ico` holds the same artwork at 16, 32 and 48 px on a rounded tile.

## Security and license

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Released under the [MIT License](LICENSE).
