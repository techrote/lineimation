# Expedition geometry contracts

All four additions are **planar fields**. Apparent vaults, crystalline walls and membranes are composed from two-dimensional recurrences and shading. They are not ray-marched 3D solids.

## Stable families

The six original numeric indices remain unchanged. Stable identifiers are versioned persistence keys; changing a family label does not change its identity.

| Index | Stable identifier | Family | Coordinate policy | Iteration cap |
| --- | --- | --- | --- | ---: |
| 0 | `recursive-bloom-v1` | Recursive bloom field | Bounded finite fold field | 72 |
| 1 | `julia-flow-v1` | Julia flow | Bounded escape recurrence | 128 |
| 2 | `mandelbrot-orbit-v1` | Mandelbrot orbit | Bounded escape recurrence | 128 |
| 3 | `tricorn-v1` | Tricorn | Bounded escape recurrence | 128 |
| 4 | `burning-ship-v1` | Burning ship | Bounded escape recurrence | 128 |
| 5 | `folded-lattice-v1` | Folded lattice IFS | Bounded finite fold field | 72 |
| 6 | `recursive-vault-v1` | Recursive vault | Periodic logarithmic chart | 12 |
| 7 | `inversion-foam-v1` | Inversion foam | Bounded circle-inversion recurrence | 14 |
| 8 | `filament-atlas-v1` | Filament atlas | Periodic logarithmic chart | 12 |
| 9 | `crystal-fold-v1` | Crystal fold | Bounded box/sphere-fold recurrence | 24 |

## Scale semantics

The old bloom and lattice renderer computed a modulo of camera depth, then fed the wrapped scale into a field that lacked the necessary scaling symmetry. A continuous JavaScript camera value alone could not prevent the visible reset.

The candidate uses continuous bounded scale for those fields. Original behavior remains available in Reference. Bounded families render logarithmic depth in [-14, 14]; the authoritative camera retains the complete double-precision logarithmic history, and diagnostics report when it exceeds that useful rendering interval. The cap reduces exponential overflow and obvious precision collapse. It does not guarantee distinct float32 coordinates at every center and resolution. Offset Mandelbrot navigation can lose useful detail before the cap. This is not arbitrary-precision deep zoom.

The new vault and filament families instead construct a scale-periodic chart. For recursive scale L, let P = log2(L). The angular coordinate is a = atan(y, x), and the longitudinal phase is d = 2π(log2(radius) - logZoom)/P. All longitudinal expressions are periodic in d; angular harmonics are integer multiples of a. The vault term abs(sin(d/2)) also repeats after 2π. Reducing camera depth by P therefore leaves the ideal field unchanged. There is no whole-frame fade, preset switch or disguised coordinate reset.

This is unlimited **periodic scale travel**, not unlimited novel structure. One recursive-scale interval revisits the same chart. Evolution and steering change the encounter, but the scale periodicity remains explicit. Finite pixel filtering regularizes the singular chart center.

`scaleInfo(mode, logZoom, lacunarity, reference?, output?)` reduces logarithmic depth in JavaScript double precision before shader upload. In chart families the shader receives p = center + 2.2 × uv, and the longitudinal phase owns scale. Their steering factor is consequently 2.2 independent of accumulated depth. Other families use 2.2 × 2^-renderLogZoom. Camera code must use this helper rather than a separate, inconsistent drag clamp.

## Four structural mechanisms

**Recursive vault** combines rounded square radial bands, broad architectural buttresses and recursively reflected coffer surfaces. Narrow bevels and tracery share the same recurrence coordinates as those larger bodies. Power blends neighboring integer angular orders for the ribs, doubled-order coffers and colour signal together; it also controls rib thickness. For k = clamp(Power + 2, 3, 9), the order floor(k) blends into floor(k) + 1 with the cubic smoothstep of fract(k). Integer harmonics preserve angular periodicity. The blend has zero slope at order handoffs, avoiding a parameter discontinuity or a fractional-angle branch cut. Fold changes radial squareness and coffer angles; recursive scale controls the ratio between vaults; parameter orbit adds bounded twist.

**Inversion foam** repeatedly reflects a point into a tiled cell, then inverts its radius. Broad cell walls and narrow shell traps at successive levels create nested porous structures. Both use the same radius coordinate, keeping the fine internal detail attached to the larger walls as they evolve. Reflection makes cell edges continuous before inversion. A 0.07 denominator floor prevents singular coordinate expansion.

**Filament atlas** applies coupled harmonic warps and rotational recurrence to the periodic chart. Wide harmonic ridges form branching membrane bodies, with narrow strands sharing their center lines. Geometry changes at successive recurrence levels. Fold controls rotation and expansion, and power controls ridge frequency. Recovered texture contributes no geometry.

**Crystal fold** combines planar box folds, bounded radial inversions and negative affine expansion. A derivative estimate and orbit traps expose fractured boundaries and facets. This is a planar Mandelbox-style rendering approximation. Its distance is not an exact Euclidean distance and does not support physical collision or volume claims.

## Evolution and silhouette independence

Every new field takes a moving flag. At zero, domain evolution is bypassed and all four recurrence phases are zero. Static masks have no time dependency. A renderer can use the static field for the boundary and the moving field for internal folds, traps, contours and colour. Camera lock remains separate: deliberately changing viewpoint changes the visible mask.

`phaseInfo(params, time, output?)` reduces rotation, evolution, slice and writhe phases independently. Their rates are 0.1 times internalRotation, evolveSpeed, sliceSpeed and writheSpeed. Shader expressions use integer harmonics of those angles, so each angle wrap preserves its function. No shared elapsed-time modulus resets unrelated oscillators. Extremely small rates and large finite times are guarded against modulo overflow.

## Filtering and cost

Each addition has a fixed compile-time iteration bound. The existing Iterations control can request fewer steps but cannot exceed a family's cap. New derivative-filtered loops have no data-dependent early exits; that avoids undefined derivatives in neighboring fragment lanes.

Ridge filtering broadens unresolved detail while conserving amplitude. Recurrence colour signals tend toward their average when their pixel footprint is too large. The logarithmic chart center is smoothly regularized, avoids atan(0, 0), and tends continuously toward an average at zero radius. There is no hard central disc. These filters are approximations and cannot make arbitrarily fine geometry exact at finite resolution.

Camera uniforms must remain finite and bounded to the declared navigation domain. The scalar qualification reference clamps malformed point inputs to ±1e6; the rendering pipeline independently guards invalid uniforms and nonfinite output.

## Parameter domains

The additions use existing controls and preserve their bounds. Controls irrelevant to a particular family remain available for switching families; banks are not rewritten on selection.

| Control | Existing domain | Role in additions |
| --- | --- | --- |
| Iterations | integer 4–128, family cap applied | Recurrence depth |
| Power | 1.2–12 | Vault angular organization/rib width, ridge frequency or boundary falloff; vault angular order saturates at 9 for Power ≥7 |
| Fold | 0–2.5 | Reflections, expansion, facets and inversion strength |
| Recursive scale | 1.15–4.5 | Vault/filament logarithmic period |
| Fractal scale | 0.2–4 | Domain size |
| Shape threshold | 0.05–0.95 | Occupancy boundary |
| Silhouette softness | 0.001–0.35 | Boundary transition |
| Internal rotation | −5–5 | Independent domain phase |
| Evolution speed | 0–4 | Recurrence phase |
| Writhe amount | 0–2.5 | Spatial warp amplitude |
| Writhe scale | 0.1–12 | Warp frequency |
| Writhe speed | 0–5 | Warp phase |
| Slice drift | −4–4 | Offset and twist phase |
| Parameter orbit | 0–1.5 | Fold and twist modulation |
| Breathing | 0–1.5 | Smooth domain dilation |

Bailout remains an escape-family parameter; it is not silently reinterpreted as a shell radius. Colour, contours, embellishment and the five proportional macros remain separate controls.

## Qualification and limits

`tests/geometry-reference.js` is an independent double-precision scalar mirror. It excludes GPU derivative antialiasing and is not a pixel oracle. Tests cover stable IDs, parameter domains, finite extremes, caps, scale/angular seams, center regularization, phase continuity and invariant static masks while interiors evolve. There are 1,700 static-mask point comparisons across the four families, with nondegenerate occupancy checked separately. Versioned fixtures preserve explicit point, time and parameter samples.

Nine geometry tests passed under Node before the execution environment became unavailable. The reconstructed latest geometry, reference and refreshed fixtures then passed ten tests and 2,580 assertions in a V8 isolate with minimal node:test/assert adapters. This second result is not a claim of a fresh npm test run or real shader qualification.

After the environment reconnected, the exact published source blobs were restored locally and all ten geometry tests passed under Node. Each local file's Git blob hash matched the remotely preserved object. The V8 report remains separate evidence of the recovery path.

Real WebGL2 compilation, rendered-mask comparisons, long sequences and visual inspection are separate qualification gates; the subsequent reviews record the actual rendered outcomes. Scalar tests alone do not establish attractive output, temporal image stability, TITAN RTX/Firefox performance or owner artistic acceptance.

## First actual-render review and structural revision

The first exact-source CI gallery (`0d2e4afc16af9495606fc680080a567a2b62c29a`) compiled and rendered the new fields, but independent inspection rejected the vault and filament compositions as predominantly black, sparse outlines. Passing compilation and continuity checks did not establish a successful visual experience. The foam appeared as repeated isolated rings; the crystal showed a promising but small and low-contrast bounded face. Their authored gallery configurations require separate inspection.

The next geometry revision adds resolved buttress/coffer surfaces to the vault and membrane bodies beneath filament veins. It keeps the existing chart, recurrence, narrow detail, static-mask rule and iteration limits. It does not increase ambient light to conceal absent geometry. The same scalar sample grid and parameters changed vault coverage from 10.2% to 50.4% and filament coverage from 9.0% to 46.4%, while preserving substantial open space. These numbers exclude derivative filtering and measure occupancy only; the subsequent source-matched browser gallery must judge the actual composition, motion, filtering and material. The reference fixture revision is recorded explicitly as `resolved-structure-2026-12-08`.

The subsequent full-size gallery showed the vault and filament bodies clearly and retained their visible detail; those revisions were kept. Inspection of the actual 1280×720 Inversion Garden and Pearl Engine PNGs found useful nested circles but sparse dark walls, with Pearl also dominated by a large cropped arc. The next cell-wall revision broadens the inversion shells while retaining their narrower detail and bounded recurrence. At the separately revised authored camera poses and thresholds, scalar coverage increases from 16.4% to 48.8% for Garden and from 13.8% to 43.6% for Pearl. `evidence/geometry-cell-review.json` records the actual reviewed source, revised full parameters, exact camera poses and scalar sampling method. The fixture revision is `resolved-cell-walls-2026-12-09`.

The actual 1280×720 browser gallery at source `e807278cf0d2615b69f976f162802cfcae0bb51c` subsequently showed fuller nested walls in Garden and multiple complete patterned cells in Pearl. Both compositions were inspected and retained. This gallery comparison includes the accompanying camera, threshold and lock changes; the scalar comparison above isolates the cell-wall revision at the same revised parameters and pose. Neither occupancy nor still-image acceptance establishes frame cost or physical GPU performance.

Multi-minute review then found the vault collection too dependent on a single eight-spoke rosette. The harmonic revision makes Power organize ribs and coffers together while retaining the broad bodies. It evaluates a neighboring sine/cosine pair without adding recurrence steps. Scalar tests cover every integer-order handoff, the negative-axis angular seam at fractional Powers, logarithmic reindexing, fixed masks and measurable coffer-signal variation. `evidence/geometry-harmonic-review.json` records those numeric checks and the unchanged previous geometry baseline. The fixture revision is `integer-harmonic-vault-2026-12-09`.

The actual 1280×720 browser gallery at source `f0f90a0e15fc71092c271de714f98f629fe34e75` showed the revised angular organization in Vault of Tides, Spiral Reliquary and Long Quiet Flight. Independent parent and geometry reviews retained these rendered compositions, including the distinct Power settings of 4.4 for Spiral and 1.6 for Quiet. Owner artistic acceptance, physical TITAN RTX/Firefox performance and the separately documented temporal limitations remain open evaluation gates.
