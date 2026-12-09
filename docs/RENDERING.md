# Rendering and temporal-stability contract

LINEIMATION renders a full-screen triangle with dependency-free WebGL2. The production renderer needs no npm installation, server, CDN or network connection. The original recovered artifact and curve/frame-ring subsystem remain separate from geometry.

## Production modules

| Module | Responsibility |
| --- | --- |
| `src/shaders.js` | Exact original shader literals, stable shader assembly, diagnostic outputs and spatial sampling. |
| `src/geometry.js` | Versioned families, declared scale semantics, bounded phases and additional planar fields. |
| `src/render-pipeline.js` | WebGL resources, validated uniforms, explicit quality, timing, texture upload and context recovery. |
| `src/app.js` | Authoring controls, navigation/evolution clocks, profile persistence and scheduling. |

The renderer receives a state, camera pose and simulation time. It never advances clocks, changes presets, starts expeditions or reduces quality according to frame rate.

## Explicit quality

| Setting | Behaviour |
| --- | --- |
| Stable | Continuous bounded coordinates for finite families; exact periodic charts for scale-periodic families; independently bounded temporal phases; filtered contours and stationary grain. |
| Reference | Original six families, historical scale/material behaviour, one sample per pixel. New families are refused with a visible error rather than substituted. |
| Luminous relief | Restrained glow, highlight compression and a screen-space relief cue. This is not a 3D surface or volume. At full silhouette lock, zero-coverage pixels use a time-independent background. |
| Original grading | Original palette/grading/glow formulas within Stable. Stable contour filtering and grain still apply. Use Reference for the original shader behaviour. |
| 1 / 2 / 4 samples | Native or deterministic spatial antialiasing with fixed subpixel positions. No temporal history, accumulation, hidden jitter or ghosting. Reference reports one effective sample. |
| Render scale | Explicit linear scale from 0.25 to 1. Actual canvas width/height are reported. Iteration budgets and geometry do not change with resolution. |

No automatic quality reduction occurs. Family iteration caps are declared in the geometry registry. Stable folded lattice also stops when float32 coordinates cannot retain useful fractional-cell detail; Reference retains the historical behaviour.

`LineimationShaders.REFERENCE_FRAGMENT` preserves the original shader literal from main `fe5c44c0acca8bd400584eb1e151eeb30512a822`. Reference instrumentation adds diagnostic outputs and rejects nonfinite field results. The browser harness compiles the exact literal separately and compares representative rendered pixels.

The Node suite independently pins the original literal SHA-256 values: vertex `a3af2b77724813de81b9e97a919a922d9f5943deb6afda0d700c1f4f77ff092b`, fragment `cfeff1c90b366a8f9b9bd8724807b82e2e6c11a63c7d46b8d08efd00adf33640`. Those values were extracted from the resolved original `src/app.js`, not from candidate shader assembly.

## Time, scale and finite values

Logical camera depth and simulation time remain JavaScript doubles. Independent domain, recurrence, palette, material-flow and chromatic phases are reduced in double precision before bounded float uniforms are uploaded. There is no global time wrap that can reset unrelated terms.

Subnormal rates are valid. When a tiny rate produces an infinite period, phase preparation uses its finite direct time-times-rate product. Signed remainder avoids adding an infinite period. The geometry module follows the same policy.

Finite stable families use log-depth −14 to +14. Logical navigation history remains retained, and diagnostics report bounded rendered depth. This cap does not guarantee distinct coordinates at every pixel around every focal center. Scale-periodic families reduce by their declared logarithmic period, with geometry itself continuous across the seam. Reference retains the original modulo traversal for bloom and folded lattice.

Every supported parameter is checked against its declared range before WebGL submission. Nonfinite parameters receive safe defaults. Camera centers are bounded to ±1,000,000, and time/log-depth inputs to ±10¹², before field computations. These are defensive limits for malformed/extreme profiles, not arbitrary-precision navigation claims.

Stable complex powers define `0^p = 0` before computing an angle; all supported powers are positive. This avoids relying on `atan(0,0)`, which the [GLSL ES specification](https://registry.khronos.org/OpenGL/specs/es/3.2/GLSL_ES_Specification_3.20.html#angle-and-trigonometry-functions) leaves undefined. Real-browser fixtures exercise the exact origin for all four escape families at powers 1.2, 2, 2.01 and 12. Reference retains the original expression for comparison.

The source-`e807278cf0d2` Firefox/Mesa run exposed a separate extreme-input defect in recursive bloom: its all-maximum parameter case produced a nonfinite energy, while the other thirteen tested family/corner pairs remained finite. The [retained Firefox artifact](https://github.com/techrote/lineimation/actions/runs/48197750769/artifacts/16234809606) records that failure. Stable now bounds bloom's negative exponential arguments to −80, preserving a tail no larger than approximately 1.81×10⁻³⁵; original Reference expressions remain unchanged.

`python3 scripts/probe-bloom-tail.py` reproduces this case using the complete assembled shader in a native surfaceless GLES context, requiring local Mesa EGL/GLES libraries and development Node. On Mesa 25.0.7 / llvmpipe LLVM 19.1.7, the unbounded recurrence returned the nonfinite diagnostic, bounding its energy exponential cleared it, and bounding only the silhouette exponential did not. Both fixed generic and fixed specialized paths returned finite fields with no GL error. Its JSON retains exact inputs, shader hashes and an unsafe negative control. Native GLES is separate evidence; the unchanged Firefox browser extreme-input test remains the cross-browser gate.

## Locks and diagnostic views

Static boundary and evolved interior fields remain independent. Camera locking belongs to navigation. Debug outputs allow pixel comparisons:

| Value | Output |
| --- | --- |
| 0 | Composed colour. |
| 1 | Effective silhouette after lock blending. |
| 2 | Static boundary mask. |
| 3 | Evolved mask. |
| 4 | Black for finite fields; magenta for NaN/infinity. |

A mask-only test cannot prove visible silhouette stability. The browser harness also requires inside/outside occupancy, changing interior colour and a time-independent visible zero-coverage background under full lock. Luminous uses that fixed background; Reference retains the original outside-mask material.

## Resource lifetime and specialization

One detail texture is reused. Same-size pixel uploads reuse storage. One copy of the current pixel source, or the decoded local image, is retained for context recovery. Custom images are not serialized by this layer.

Program residency is bounded to four. Temporary shader handles are detached/deleted after linking and on partial failure. Histories are bounded to 600 samples per metric, 32 compilation entries and 16 shader errors. At most six timing queries exist in flight or in the reusable pool. Disposing releases programs, texture, queries and event listeners.

Family specialization changes only the family selector from a uniform to a compile-time constant. Geometry, material and sample expressions remain identical. It is enabled by default following the actual source-`e807278cf0d2` study: all ten tested families produced byte-identical pixels, and completed median draw/readback wall time fell from 247.6 to 137.5 ms (bloom), 189.6 to 100.8 ms (vault), and 189.5 to 100.7 ms (filament) at 640×360 on that hosted Chromium/SwiftShader runner. These are within-run comparisons with unchanged quality; cross-run absolute speed is not comparable. The [source-matched experiment artifact](https://github.com/techrote/lineimation/actions/runs/48197750769/artifacts/16232789761) retains full settings, samples, CPU/GPU timings and source hashes.

Uncached families require a new compilation. Constructor option `{ specializeFamilies: false }` and `setSpecialization(false)` retain the explicit generic path. Reference always uses the original uniform family selector. The main browser harness compares all ten generic/specialized outputs and measures both the production candidate and a separately labelled generic baseline. Program residency remains bounded to four.

Context loss suspends submission. Restoration rebuilds programs lazily and uploads the retained material. Navigation, simulation, profiles and expedition state remain owned by the application and do not reset.

## Timing semantics

- **RAF submission cadence:** timestamps explicitly supplied at draw submission. The compatibility field `achievedFPS` describes submitted draws per second; it does not establish GPU completion or physical presentation. The ordinary instrument labels it “RAF draws/s”.
- **CPU submission wall time:** parameter preparation, driver calls and submission; may include driver blocking. It is not CPU utilization or GPU duration.
- **GPU draw time:** `EXT_disjoint_timer_query_webgl2` when supported, collected only after availability. Disjoints discard all outstanding queries, including unavailable results. Unsupported timing remains absent.
- **Submission plus finish-call wall time:** `submitAndFinishCall` records the CPU interval through `gl.finish()`. The first hosted Chromium/SwiftShader run returned implausibly small values without available GPU timer results. This metric is not evidence that the rendering backend completed its work.
- **Readback-completed frame wall time:** the qualification harness demands an RGBA pixel from every draw, records its coordinate/value/checksum and checks GL errors. The measured interval includes submission, the finish call and synchronous pixel readback. It establishes that a rendered result became available; it is not a pure GPU duration.
- **Completed RAF cadence:** one draw and pixel readback per actual `requestAnimationFrame` callback, with elapsed completion-to-completion time and p50/p95/p99 intervals. This conservative throughput includes readback overhead. It does not measure physical display presentation.
- **Compilation/link wall time:** program construction. Some drivers defer work until first draw, so cold first-frame cost remains separate.

`resetTimings()` discards outstanding asynchronous GPU queries as well as histograms, preventing warmup/previous-scene results from contaminating a new measurement window.

The timing contract follows the [Khronos WebGL2 disjoint timer extension specification](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/). Device name, actual resolution and explicit quality accompany evidence. Tracked objects and retained pixel bytes do not measure all driver/GPU memory.

## Reproducible qualification

`tests/rendering.test.js` tests independent phases, huge-time/subnormal rates, invalid-input rejection, bounded resources, failure cleanup, texture reuse/context-recovery bookkeeping, disjoint handling, measurement-window isolation and distinct timing metrics. Simulated WebGL API tests do not prove shader compilation or image quality.

`scripts/browser-renderer.js` is a development-only Playwright harness using production modules in a real WebGL2 context. It writes `renderer-results.json`, family PNGs, sequence captures and exact configurations. It checks all ten families, reference/literal parity, specialization parity, visible silhouette lock, exact chart origins, scale seams, slow-flight trajectories, extreme finite inputs, spatial sample variants, resource bounds, context recovery and an invalid-shader negative control. Reports persist even on failure.

Optional `LINEIMATION_BENCH_FRAMES` measurements use 1920×1080. The matched comparison uses identical original-bloom geometry, camera/time samples, one sample, original grading and zero grain/texture/contours. Image error accompanies p50/p95/p99 readback-completed wall times. New-family timings are listed separately. The same run also measures 48 completed RAF frames at 640×360 by default; `LINEIMATION_CADENCE_FRAMES` and `LINEIMATION_CADENCE_WIDTH` explicitly select other budgets/resolutions. GPU queries receive bounded event-loop drainage, and unavailable results remain labelled unavailable. These renderer measurements do not stand in for whole-application or physical-hardware performance.

The archived first report, schema 1 at source `0d2e4afc16af`, used a field called `synchronousSubmitAndFinishMs`. Those values measured the finish call and must not be used as completed GPU performance. Schema 2 replaces that interpretation with the pixel-verified measurements above while preserving the original report as evidence of the rejected measurement method.

```sh
LINEIMATION_RENDERER_OUTPUT=artifacts/renderer \
LINEIMATION_BENCH_FRAMES=120 \
node scripts/browser-renderer.js
```

Playwright and browser binaries are development/CI dependencies only. Software browser evidence remains separate from physical Firefox/TITAN RTX owner evaluation. A separate application harness exercises the complete offline UI and saved profiles.

[RENDERING-EXPERIMENTS.md](RENDERING-EXPERIMENTS.md) records the measured generic-shader regression, the pixel-matched specialization decision and both rejected material-filter experiments. The existing four-sample quality option remains explicit; the rejected filters do not enter production shader assembly.

## Integration API

```js
const renderer = new LineimationRenderer.Renderer(canvas, {
  quality: { mode: 'stable', material: 'luminous', samples: 1, resolutionScale: 1 },
  specializeFamilies: true, // Default; false retains the generic comparison path.
  onContextLost() {},
  onContextRestored() {},
  onError(error) {}
});
renderer.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio);
renderer.render(explorerState, cameraPose, simulationTime);
renderer.markFrame(rafTimestamp);
```

`setQuality()` changes only supplied quality fields. `setSpecialization()` controls the optional compiler path. `uploadPixels()`/`uploadImage()` replace the material source. `resetFrameClock()` handles suspension boundaries, `resetTimings()` starts a clean measurement, `pixels()` returns deterministic RGBA bytes and `diagnostics()` reports bounded histories and resources.
