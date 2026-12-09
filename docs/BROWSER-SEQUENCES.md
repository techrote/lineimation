# Deterministic browser sequence capture

`scripts/capture-navigation.js` renders the trajectories in `fixtures/browser-trajectories.json` through the real application's opt-in `?test=1` hook. It can run as a command or be called from an existing Playwright qualification session. It never substitutes a CPU fractal renderer or a generated image for the canvas output.

## Run

The product remains dependency-free. This development-only capture requires Playwright and a Chromium installation supplied by the test environment:

```text
node scripts/capture-navigation.js artifacts/navigation
```

The default capture is 960×540, stable mode, two samples, full resolution scale and luminous material. For the owner's practical evaluation resolution, set `LINEIMATION_CAPTURE_WIDTH=1920` and `LINEIMATION_CAPTURE_HEIGHT=1080` in the command environment. `LINEIMATION_CHROMIUM_PATH` can select an already installed browser executable.

`LINEIMATION_CAPTURE_QUICK=1` renders every tenth requested time sample. The report records this stride. A sparse smoke capture must not be described as the dense slow-flight qualification.

An existing browser harness can avoid launching another browser:

```js
const { captureNavigation } = require('./capture-navigation.js');
await captureNavigation(page, {
  outputDirectory: 'artifacts/navigation',
  width: 1920,
  height: 1080,
  quick: false,
  onProgress: result => console.log(result)
});
```

The supplied page must already have loaded `index.html?test=1`. The command-line entry opens that file directly and blocks runtime network requests. The helper restores the original serializable application profile when capture finishes or fails; custom image files follow the application's documented omission-and-reload behavior.

## Capture set

| Case | Sampled interval | Full samples | What it inspects |
| --- | --- | ---: | --- |
| Slow flight | Two seconds at 60 samples/second | 121 | Gentle camera movement with evolution and material motion explicitly frozen |
| Stationary interior | Eight seconds at four samples/second | 33 | Moving interior, fixed camera, exact combined silhouette comparison |
| Periodic scale seam | One second at 120 samples/second | 121 | A dense traversal across the first periodic logarithmic scale boundary |
| Vault descent | 240-second path, sampled each second | 241 | Full inward expedition overview |
| Ribbon survey | 300-second path, sampled each second | 301 | Full weaving expedition overview |
| Tidal return | 360-second path, sampled each second | 361 | Continuous outward/inward reversal and endpoint return |
| Slow observatory | 300-second path, sampled each second | 301 | Long, restrained flight and interior evolution |

There are 1,479 color renders in the full set, plus 33 silhouette renders. The sparse smoke mode requests 155 color renders. PNGs are retained at the configured sampling intervals, with the first and final image always saved. Every evaluated frame retains pose, world time, dimensions and numerical image-difference metrics even when its PNG is not retained.

These are time-sampled sequences. They represent four- to six-minute authored paths without requiring capture to run at exactly wall-clock speed. A one-second overview interval cannot establish 60 Hz temporal stability; the dense slow-flight and scale-seam cases cover short, repeatable intervals separately.

The fixture uses the preserved original presets as explicit parameter starting points and directly selects the new periodic families for long routes. These are qualification fixtures. The supervising collection may supply additional polished visual presets or a different fixture through the helper's `fixture` option.

## Output and assertions

Each case writes `profile.json`, selected canvas PNGs, and `sequence.json`. The top-level `navigation-report.json` records the source commit, any modified tracked files, hashes of the actual runtime source files, browser user agent, WebGL renderer/vendor, shader precision, quality choices, requested dimensions and actual per-frame dimensions. A capture made with modified source must be identified by its file hashes; its commit field alone does not identify the tested source. Each retained image has a SHA-256 checksum.

The color diagnostics record encoded luminance, mean absolute RGB change, maximum channel change and changed-pixel fraction. A large pixel difference is evidence to inspect, not an automatic proof of a discontinuity: a sharply detailed continuous boundary can cross a pixel. The report deliberately retains the measured values without turning arbitrary thresholds into artistic acceptance.

The stationary-interior case renders `draw.debug=1` separately. With silhouette lock at one and the camera fixed, the combined silhouette must remain byte-identical at every sample. Any changed mask pixel fails the capture and preserves the partial report. Palette motion, texture flow, grain, chromatic shifts, banding and recovered material are disabled in this fixture, so color changes arise from the evolving geometric field. The capture also requires some actual color pixels to change; an accidentally frozen or blank world cannot satisfy the fixed-mask test by doing no work. The helper also fails on WebGL error codes or browser page errors.

`completedDrawMs` measures the test hook's draw call with completion requested. It includes browser submission/completion costs and is not a presented frame interval. Do not convert it into an owner GPU FPS claim. Matched reference/candidate frame-time experiments belong to the separate renderer qualification harness.

The expected test hook exposes `state`, `rig`, `renderer`, `applyPreset`, `draw`, `snapshot`, `restore`, `advance`, `tick`, `setParameter` and `setQuality`. This capture uses `draw({time, pose, width, height, debug, finish})`, with debug zero for color and one for the combined silhouette. Test-only hooks must remain opt-in.
