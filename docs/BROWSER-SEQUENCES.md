# Deterministic browser sequence capture

`scripts/capture-navigation.js` renders the trajectories in `fixtures/browser-trajectories.json` through the real application's opt-in `?test=1` hook. It can run as a command or be called from an existing Playwright qualification session. It never substitutes a CPU fractal renderer or a generated image for the canvas output.

## Run

The product remains dependency-free. This development-only capture requires Playwright and a Chromium installation supplied by the test environment:

```text
node scripts/capture-navigation.js artifacts/navigation
```

The default capture is 960×540, stable mode, two samples, full resolution scale and luminous material. For the owner's practical evaluation resolution, set `LINEIMATION_CAPTURE_WIDTH=1920` and `LINEIMATION_CAPTURE_HEIGHT=1080` in the command environment. `LINEIMATION_CHROMIUM_PATH` can select an already installed browser executable.

`LINEIMATION_CAPTURE_QUICK=1` renders every tenth requested time sample, except the explicitly dense Long Quiet Flight case, which always retains its full 60-sample/second sequence. The report records each case's actual stride. Sparse cases must not be described as dense temporal qualification.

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
| Stillwater Observatory | Twenty seconds, sampled every half-second | 41 | The actual curated stationary preset with fixed silhouette |
| Long Quiet Flight | Four seconds at 60 samples/second | 241 | The actual curated slow-flight preset, retaining every image |

There are 1,761 color renders in the full set, plus 74 silhouette renders. The smoke mode requests 401 color renders, including all 241 Long Quiet Flight frames. PNGs are retained at the configured sampling intervals, with the first and final image always saved. Every evaluated frame retains pose, world time, dimensions and numerical image-difference metrics even when its PNG is not retained.

These are time-sampled sequences. They represent four- to six-minute authored paths without requiring capture to run at exactly wall-clock speed. A one-second overview interval cannot establish 60 Hz temporal stability; the dense slow-flight and scale-seam cases cover short, repeatable intervals separately.

The original bloom and fixed-silhouette presets remain isolated regression fixtures. The four authored routes use the curated Vault of Tides, Filament Canopy, Pelagic Membrane and Long Quiet Flight configurations respectively; their original ordinary camera behavior remains selected underneath the explicitly started route. Stillwater Observatory and Long Quiet Flight are also captured directly with their authored controls. A different collection can be supplied through the helper's `fixture` option.

## Offline sequence viewer

Open `artifacts/navigation/index.html` to view the actual retained PNGs without a server. It provides a sequence selector, previous/next controls, a frame slider and optional playback. Every frame is labeled with its simulation time, world time, image dimensions and retained sample interval. Sparse ten-second overviews remain visibly labeled as sparse samples.

Playback only schedules existing images. It never interpolates pixels, synthesizes missing frames or uses the requested playback speed as evidence of rendering performance. The full JSON report remains linked beside the viewer, and a failed capture can still expose its successfully retained partial sequence.

## Output and assertions

Each case writes `profile.json`, selected canvas PNGs, and `sequence.json`. The top-level `navigation-report.json` records the source commit, any modified tracked files, hashes of the actual runtime source files, browser user agent, WebGL renderer/vendor, shader precision, quality choices, requested dimensions and actual per-frame dimensions. A capture made with modified source must be identified by its file hashes; its commit field alone does not identify the tested source. Each retained image has a SHA-256 checksum.

The color diagnostics record encoded luminance, mean absolute RGB change, maximum channel change and changed-pixel fraction. A large pixel difference is evidence to inspect, not an automatic proof of a discontinuity: a sharply detailed continuous boundary can cross a pixel. The report deliberately retains the measured values without turning arbitrary thresholds into artistic acceptance.

The stationary-interior case renders `draw.debug=1` separately. With silhouette lock at one and the camera fixed, the combined silhouette must remain byte-identical at every sample. Any changed mask pixel fails the capture and preserves the partial report. Palette motion, texture flow, grain, chromatic shifts, banding and recovered material are disabled in this fixture, so color changes arise from the evolving geometric field. The capture also requires some actual color pixels to change; an accidentally frozen or blank world cannot satisfy the fixed-mask test by doing no work. The helper also fails on WebGL error codes or browser page errors.

`submitAndFinishCallMs` measures the test hook's draw call with `finish` requested. Return from that call alone does not establish that the browser's backend has completed the frame. `completedReadbackMs` measures through the subsequent full-frame `readPixels`; it includes JavaScript submission, synchronization, allocation and pixel-readback overhead. Neither value is a pure GPU timer or a presented frame interval, and neither should be converted into an owner GPU FPS claim. Earlier capture reports used the overly broad name `completedDrawMs` for the finish-call duration; interpret that legacy field as submission/finish-call wall time only. Matched reference/candidate frame-time experiments belong to the separate renderer qualification harness.

The expected test hook exposes `state`, `rig`, `renderer`, `applyPreset`, `draw`, `snapshot`, `restore`, `advance`, `tick`, `setParameter` and `setQuality`. This capture uses `draw({time, pose, width, height, debug, finish})`, with debug zero for color and one for the combined silhouette. Test-only hooks must remain opt-in.
