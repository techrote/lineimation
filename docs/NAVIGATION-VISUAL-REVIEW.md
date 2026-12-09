# Navigation capture review — source 0366566

This review concerns actual WebGL2 capture output from source commit
`036656661b84a3100a9b7c433b0cf6590e10aba4`, with no dirty tracked source files.
It does not qualify later source changes. The evidence is the navigation
artifact's `navigation-report.json`, whose SHA-256 is
`3315700b40f69f9431b38d987943f9f251b2fa8c984274a365536554cf871d2b`,
and its accompanying PNGs. The report records hashes for all runtime source
files and every saved image.

## Scope and device

The capture used Chromium 151, WebGL2 through ANGLE/Vulkan SwiftShader,
640 × 360, stable rendering, two samples, full resolution scale and luminous
material. Nine cases contain 1,761 color renders and 74 mask renders. All
cases completed; the report has no browser errors or WebGL errors.

There are 457 saved PNG files and 456 distinct PNG hashes: Long Quiet Flight
and Slow Observatory intentionally share the same initial image. Every saved
image within each individual case is distinct. The four long routes were
sampled once per simulated second, with a PNG retained every ten seconds.
Long Quiet Flight retains every one of its 241 images at simulated 1/60-second
intervals. These are deterministic sampled renders, not measured playback
frames or a test of achieved FPS. There is no measured dropped-frame count.

## Dense slow flight and scale continuity

RGB mean absolute error below is normalized to 0–1 and compares successive
rendered samples. Luminance is an encoded-image statistic, not a physical
light measurement or flash-safety certification.

| Case | Sampling | RGB error p50 / p95 / maximum | Largest adjacent mean-luminance change |
| --- | --- | --- | --- |
| Long Quiet Flight | 241 samples over 4 s, 1/60 s spacing | 0.003696 / 0.003758 / 0.003777 | 0.0000677 |
| Original slow-flight regression | 121 samples over 2 s, 1/60 s spacing | 0.009779 / 0.009918 / 0.009949 | 0.0002174 |
| Periodic scale seam | 121 samples over 1 s, 1/120 s spacing | 0.006994 / 0.007034 / 0.007061 | 0.0001084 |

Long Quiet's pose advances from log depth 0.35 to 0.38066666666666665 with
unchanged x/y. All 240 adjacent image comparisons are nonzero, with no isolated
large error spike. Its 0 s, 2 s and 4 s PNGs retain a coherent pale-blue/grey
radial lattice and a stable center while scale and internal details change.
The adjacent images at the largest-error sample (indices 203/204) also retain
that composition. Its fine contours remain dense; this is evidence of a
controlled slow sample sequence, not a declaration that all fine-detail
shimmer has been eliminated. Internal evolution is enabled in this curated
case, so distinct images alone do not establish camera precision; the
separate numeric trajectory tests establish that property.

The original slow-flight regression has its material and recurrence motion
disabled. Its fine Julia detail changes more strongly per sample than Long
Quiet, despite the small camera increment. The 0 s and 2 s images preserve
the same structure with slight growth. This remains a useful demanding
aliasing case, rather than a universal guarantee of shimmer-free navigation.

At the exact periodic crossing (log depth 1), RGB error is 0.0070072; the next
sample is 0.0070091, within the surrounding 0.006935–0.007061 range. Images
before, at and after the seam preserve the same nested lattice. This
specific crossing shows no error spike or reset. It exercises a periodic
log-polar chart, not arbitrary-precision deep fractal coordinates.

## Stationary camera and evolving interior

| Case | Duration and spacing | Fixed-mask comparisons | Adjacent color error range |
| --- | --- | --- | --- |
| Original stationary-interior regression | 8 s, 0.25 s | 32/32 comparisons changed zero pixels | 0.078639–0.096003 |
| Stillwater Observatory | 20 s, 0.5 s | 40/40 comparisons changed zero pixels | 0.008223–0.009465 |

Both cases retain exactly the same camera pose throughout. The original
regression disables animated material controls and requires nonzero color
change, so a frozen world cannot pass merely by holding its mask. Its first
and last PNGs show substantially rearranged fine recurrence structures
inside the same silhouette. Stillwater retains broad blue/white membranes
while their interior streaks change. Stillwater's material animation remains
enabled; its color difference alone is not an isolated recurrence measurement.

## Long route endpoints and composition

| Route | Simulated duration | Start / end log depth | Endpoint status |
| --- | --- | --- | --- |
| Vault Descent | 240 s | 0.2 / 14.2 | complete |
| Ribbon Survey | 300 s | 0.2 / 8.2 | complete |
| Tidal Return | 360 s | 1.6 / 1.6, apex 13.6 at 180 s | complete |
| Slow Observatory | 300 s | 0.35 / 3.35 | complete |

Endpoint lateral residuals are at most 1.55e-16 coordinate units. Tidal's
images differ at its returned viewpoint because world evolution continues;
returning to the initial camera does not reset the world.

Inspected start, middle and endpoint images show the following artistic
strengths and limits. Vault maintains intricate nested lattices, but stays
within a repetitive radial-rosette vocabulary across its four minutes. Slow
Observatory is similarly restrained and coherent, with gradually changing
scale and symmetry. Ribbon and Tidal give the strongest tunnel-like depth
impression through broad rotating membrane structures. Ribbon gets
substantially darker over its five-minute sample sequence: mean encoded
luminance falls from 0.1372 to 0.0756. This produces a subdued ending and is a
remaining owner-composition decision. These are pseudo-fractal chart views;
their visual depth does not make them exact 3D geometry.

## Qualification limits

This source's route fixtures explicitly selected the ordinary manual camera
underneath each authored route. The later fixture correction preserves the
curated preset's ordinary camera selection. All captured routes start from
rest and finish at their completion sample. Consequently these images do
not visually qualify starting a route while already moving, stopping into
ordinary flight, or holding beyond completion. The monotonic coasting and
completion-hold claims rest on separate numeric regressions until those
specific interactions receive rendered captures.

The long-route sampling is sufficient to inspect endpoint correctness and
composition across minutes; it cannot exclude discontinuities or shimmer
between sampled seconds. No physical TITAN RTX/Firefox result follows from
this software-rendered capture. The legacy `completedDrawMs` report field
means draw submission plus the requested finish call, and is not a completed
GPU or presented-frame duration. Newer capture code separately labels that
value and the time through full pixel readback; neither replaces a matched
playback benchmark.
