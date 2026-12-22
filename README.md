# Stillwater

A calm, fully procedural 3-D freshwater and reef aquarium that runs in the browser. Every rock, root, leaf, fish, bubble and sound in the tank is generated at runtime — there are no mesh files, textures, photographs or audio samples in the project, and nothing is fetched over the network after the page loads.

Open it, leave it fullscreen, and it behaves like a living screensaver.

- Thirteen species of fish, each with its own anatomy, swim cycle and behaviour weights
- A hand-composed but randomly regenerated aquascape: substrate, driftwood, stone and six plant groups
- Per-species vegetation density sliders, live depth of field, and an adaptive render quality that protects the frame rate
- Optional locally synthesised bubble audio and a large, slowly fading floating clock

## Quick start

Requires Node.js 20 or newer.

```bash
npm install
npm run dev       # Vite dev server with HMR
npm run build     # production build -> dist/index.html (single, self-contained file)
npm run preview   # serve the production build locally
```

`vite-plugin-singlefile` inlines the JavaScript and CSS into one `dist/index.html`, so the built file can be copied anywhere and opened directly.

## Using the aquarium

The interface fades away after a few seconds of inactivity and the pointer is hidden, leaving only the tank. Move the pointer, press a key, or press `S` to bring the controls back.

| Control | Action |
| --- | --- |
| `S` | Open / close the settings panel |
| `M` | Toggle the bubble sound |
| `C` | Toggle the floating clock |
| `F` | Enter / leave fullscreen |
| On-screen dock | Sound, fullscreen, settings |

The floating clock appears at a random corner every 38–95 seconds and stays for 13–17 seconds before fading out again. It renders local time only.

## Export an MP4

Open **Settings → Ambience**, choose a duration and select **Export MP4**. Try the five-second clip first to check framing and encoder support. The default one-hour export contains 108,000 frames at 1920 × 1080 and 30 fps. The H.264 video includes the aquarium without the clock, controls or cursor.

**Include bubble sounds** is on by default. Export uses the Bubble volume slider independently of live sound. The synthesizer creates fresh randomized stereo clusters on the video timeline at 48 kHz. It uses AAC when available and falls back to Opus. Turn the switch off for a silent MP4.

Use a desktop browser with WebCodecs H.264 encoding and the save-file picker, such as Chrome or Edge. If local file permissions block saving, run `npm run preview` and open its localhost address. Encoding runs locally. [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8) (MPL-2.0) packages the frames into MP4 and streams the data to disk.

Allow extra space beyond the estimated 3.7 GB per hour with sound at 8 Mbps. Keep the tab open and the computer awake. The renderer advances in fixed steps, so export time depends on your hardware. Background tabs may slow down or pause. Automatic lighting follows the video timeline from the local start time. Cancel discards the pending writes. A newly chosen filename may leave an empty file.

## Settings

### Fish

Each species has an on/off toggle and a stepper for how many are in the tank. Fish arrive and leave live — no reload — and the tank is capped at 180 fish in total. The 72-unit-deep tank tracks distant residents even when hidden by haze. High and balanced quality use up to 4× MSAA.

| Species | Scientific name | Default | Max |
| --- | --- | --- | --- |
| Neon Tetra | *Paracheirodon innesi* | 5 | 80 |
| Guppy | *Poecilia reticulata* | 3 | 56 |
| Betta | *Betta splendens* | 1 | 6 |
| Angelfish | *Pterophyllum scalare* | 2 | 24 |
| Goldfish | *Carassius auratus* | 1 | 16 |
| Zebra Danio | *Danio rerio* | 4 | 80 |
| Corydoras Catfish | *Corydoras paleatus* | 2 | 48 |

The Fish tab lists only species for the current water type. Tropical reef, Sunlit lagoon and Coral canyon share one saltwater population. Switching back restores your freshwater counts.

| Reef species | Scientific name | Default | Max |
| --- | --- | --- | --- |
| Royal Blue Tang | *Paracanthurus hepatus* | 5 | 26 |
| Ocellaris Clownfish | *Amphiprion ocellaris* | 6 | 22 |
| Yellow Tang | *Zebrasoma flavescens* | 3 | 20 |
| Moorish Idol | *Zanclus cornutus* | 2 | 14 |
| Copperband Butterflyfish | *Chelmon rostratus* | 3 | 18 |
| Royal Gramma | *Gramma loreto* | 5 | 32 |

### Living aquarium

Click or tap the water to scatter three flakes. Two fish can forage at once. Corydoras pick up settled food and leftovers fade away. Feeding is always optional.

Stillwater saves the current tank in browser local storage under `stillwater.aquarium.v1`. Habitat and appearance seeds, stock, planting and controls persist. Each new group starts with about 35% in the foreground, 35% in the middle distance, 20% in deep water and 10% in the far reaches. The last two groups begin beyond visibility. Positions are shuffled across species each session. Live randomness controls each fish’s trips, independently of both saved seeds. Fish choose new three-dimensional destinations and linger after arriving. Bettas and clownfish usually explore closer to their territories or anemones. Private browsing and local file restrictions can limit storage.

Under **Ambience**, enable cursor curiosity or a slow cinematic camera. Both are off by default and pause with the system reduced-motion preference.

### Habitat

- **Aquascape** switches between Stillwater, Amazonian blackwater, lush planted, minimalist riverbed, Tropical reef, Sunlit lagoon and Coral canyon. Switching loads that preset's planting densities.
- **Follow local time** blends dawn from 5 to 8 am and dusk from 5 to 8 pm. Lighting remains adjustable throughout the cycle.

- **Regenerate environment** grows a completely new planting plan (new hardscape, new plant placement, new backdrop). Your fish stay where they are.
- **Lighting**, **floating particles** and **animation speed** scale the whole scene in real time.
- **Moving caustics**, **rising bubbles** and **plant movement** toggle the ambient animation layers.
- **Vegetation sliders** thin or clear individual plant groups (see below).
- **Depth of field**: on/off, follow a foreground fish, blur intensity, focus distance, aperture, maximum blur, and a low-power blur quality.
- **Rendering quality**: adaptive (default), high, balanced or low power. Adaptive mode measures sustained frame rate and adjusts resolution and ambient density on its own; the live readout shows the current tier, FPS and active fish count.

#### Vegetation sliders

Each slider controls one group of plants across the whole aquascape. The Stillwater preset starts with every group at **50%** — the classic single-pass planting — and each slider can be pushed to 100% to double that group in the same beds, or pulled to 0% to clear it.

| Slider | Plants |
| --- | --- |
| Vallisneria ribbons | Tall twisting background blades |
| Carpet grass | Low foreground runners and hairgrass |
| Sword & crypt rosettes | Broad wavy leaves on short stems |
| Stem plants | Fine whorled stems and feathery tops |
| Ferns | Delicate pinnate fronds on the banks |
| Anubias | Glossy heart-shaped leaves on the wood |

The layout is planted twice when it grows, so every group already has room for twice its starting plants. Changes are instant — the instanced meshes are re-ordered once when the habitat is grown, so a slider removes (or adds) a random, spread-out subset instead of stripping one bank at a time. Regenerating the environment respects the current slider values.

### Ambience

- **Underwater bubbles**: synthesised on the device with the Web Audio API (oscillators and filtered noise, no audio files), with a volume slider. Nothing plays until you enable it.
- **Floating clock**: the large, slow-fading time readout.
- **Fullscreen**: promotes the page to a screensaver.

## How it works

```
src/
├─ App.tsx                    React shell: engine lifecycle, idle UI, keyboard shortcuts
├─ index.css                  All visual styling (Tailwind is imported; the tank uses hand-written CSS)
├─ components/
│  ├─ FloatingClock.tsx       Randomised position + fade scheduler
│  └─ SettingsPanel.tsx       Tabbed settings UI (fish / habitat / ambience)
├─ aquarium/
│  ├─ AquariumEngine.ts       Renderer, camera, lights, main loop, adaptive quality
│  ├─ Environment.ts          Habitat group: backdrop, substrate, glass, water, shafts, particles, bubbles
│  ├─ habitatLayout.ts        Seeded composition + coordinate mapping for each regrow
│  ├─ hardscape.ts            Driftwood and stone geometry
│  ├─ plants.ts               Six plant groups, instanced clumps, density control
│  ├─ terrain.ts              Substrate height field
│  ├─ Fish.ts                 Per-fish behaviour, navigation, rig and animation uniforms
│  ├─ fishGeometry.ts         Procedural body / fin / eye geometry per species
│  ├─ fishMaterials.ts        Body and fin shaders (swim wave, flutter, paired-fin rowing)
│  ├─ textures.ts             Procedurally painted body, fin and eye textures
│  ├─ species.ts              Species definitions and stock limits
│  ├─ DepthOfField.ts         Post-process blur with optional fish-following focus
│  ├─ FishShadows.ts          Soft contact shadows on the sand
│  ├─ BubbleAudio.ts          Web Audio bubble synthesis
│  ├─ shaderChunks.ts         Shared noise, caustics and material patching helpers
│  ├─ noise.ts                Seeded PRNG and noise helpers
│  └─ types.ts                Settings, species and tank constants
└─ utils/cn.ts                Class-name helper
```

A few details worth knowing if you are reading the code:

- **Fish geometry** is built from anatomy tables (profile curves, eye placement, fin polylines). Fins are ruled surfaces: a polyline along the root is sampled against a polyline along the free edge, so a two-point edge gives a straight fin and a longer edge gives a swept, rounded one. The angelfish's pectoral fins use a five-point *folding fan* outline with tapered rays, and its ventral filaments bow backwards and taper to a point, matching the long trailing filaments of real *Pterophyllum*.
- **Fish animation** is entirely shader-driven. One travelling wave bends the body and tail; the fins add a membrane flutter plus a *rowing* stroke — both paired fins sweep backwards together with a phase lag along the fin span, which is how a hovering fish sculls for position.
- **Plants** are instanced clumps of procedurally grown blades, whorls, fronds and rosettes with vertex colours and a leaf-sway vertex shader. Each clump is tagged with a vegetation kind, and the kind's slider simply changes the instance count.
- **Depth of field** renders the scene into a colour/depth target and blurs it based on distance from the focal plane, with a low-power variant for weaker GPUs.
- **Accessibility**: `prefers-reduced-motion` reduces sway, camera drift and fish animation; every control is keyboard reachable and labelled.

## Debug URL parameters

Useful when tuning the fish models:

- `?debug=lineup&yaw=1.2&dist=8&cx=0&cy=0` — freezes all fish in a row facing the camera so you can inspect their geometry.
- `?still=60` — stops rendering after N frames and logs draw calls, triangle count and memory to the console (handy for screenshots on software GL).

## Deploying to GitHub Pages

Stillwater is a static, front-end-only app: the production build is a single `dist/index.html` with the JavaScript, CSS and favicon inlined, so GitHub Pages can host it for free with no server, no environment variables and no secrets.

The repository ships with `.github/workflows/deploy.yml`, which builds the site and publishes it on every push to `main`:

1. Push the repository to GitHub.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main` (or run the *Deploy to GitHub Pages* workflow manually from the **Actions** tab).

The site is then served from `https://<user>.github.io/<repo>/`. Because everything is inlined and `base` is relative, it works from a project sub-path as well as from a user or custom domain.

To publish by hand instead, run `npm run build` and upload `dist/index.html` anywhere static hosting is available (Pages, Netlify, S3, a USB stick).

## Browser support

Any current Chrome, Edge, Firefox or Safari with WebGL 2 and Web Audio. If WebGL is unavailable the app shows a short explanatory message instead of a blank screen. Performance is monitored continuously: on a slow or software renderer the quality tier drops automatically, and on very small touch screens the interface and clock scale down.

## License

No license file is included in this repository. Add one before redistributing.
