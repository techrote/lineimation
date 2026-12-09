# Rendering decisions from actual frames

Family specialization is enabled because it preserved the tested images and substantially reduced measured rendering time. Its original selection study was byte-exact; subsequent fixtures differ by at most one 8-bit channel value. Two proposed analytical material filters are rejected: neither improved the sampled image faithfully enough to justify a production change. The existing explicit four-sample option remains available for fine structures, with its additional cost visible to the user.

This review separates browser WebGL evidence, native GLES experiments and physical owner evaluation. All image errors below are mean absolute RGB channel differences on the 0–255 encoded output scale; alpha is excluded. A sampled reference is a finite quadrature estimate, not exact integration.

## Measured regression and family specialization

The corrected source-`036656661b84` Chromium/SwiftShader benchmark exposed a real regression. At 1920×1080, using the same original bloom state, original grading, one sample and 120 completed draws, the reference median wall time was 689.1 ms and the generic Stable median was 1063.8 ms, a 54.4% increase. Available GPU query medians were 688.061 and 1062.739 ms respectively. These values include no silent reduction in resolution, sample count or geometry. The [source-matched full artifact](https://github.com/techrote/lineimation/actions/runs/48192222328/artifacts/16233177583) contains the settings and readback proof.

The following source-`e807278cf0d2` study compared generic and family-specific compiled shaders within one browser run at 640×360, with 16 measured draws per case. All ten family parity fixtures were byte-identical. Only the family selector changed from a uniform to a compile-time constant.

| Fixture | Generic median completed wall time | Specialized median | Reduction |
| --- | ---: | ---: | ---: |
| Original bloom / original grading | 247.6 ms | 137.5 ms | 44.5% |
| Recursive vault / Luminous | 189.6 ms | 100.8 ms | 46.8% |
| Filament atlas / Luminous | 189.5 ms | 100.7 ms | 46.9% |

The [specialization artifact](https://github.com/techrote/lineimation/actions/runs/48197750769/artifacts/16232789761) retains pixel comparisons, source hashes, compilation times, CPU submission, available GPU queries and bounded resource counts. These within-run comparisons justified enabling specialization. They do not establish equivalent absolute performance between different hosted runs. The generic constructor option remains available, and Reference retains its original family dispatch. The main browser benchmark now measures the production specialized path and a separately labelled generic baseline.

The completed source-`f0f90a0e15fc` qualification confirms the production result within one run at 1920×1080 and one sample. Reference, production and generic-baseline bloom use the same geometry, pose, world-time samples and original grading. New-family timings use Luminous and are separate workloads.

| Path | Completed frames | Wall p50 / p95 / p99 | GPU p50 |
| --- | ---: | ---: | ---: |
| Exact Reference bloom | 120 | 687.5 / 697.6 / 707.6 ms | 686.618 ms |
| Production Stable bloom | 120 | 624.7 / 628.7 / 633.1 ms | 623.801 ms |
| Generic Stable bloom | 32 | 1072.6 / 1080.7 / 1081.1 ms | 1071.543 ms |
| Production recursive vault | 120 | 611.2 / 616.6 / 618.4 ms | 610.096 ms |
| Production filament atlas | 120 | 567.0 / 573.4 / 577.5 ms | 565.983 ms |

Production bloom reduced median completed wall time by 9.1% against Reference in this workload. The separate 640×360, 48-frame RAF/readback test measured 12.846 completed draws/s for Reference and 13.940 for production. These software-rendered results include synchronous readback overhead and are far below a 60 FPS qualification claim at the 1080p target.

All measured draws returned opaque RGBA data with no GL error; GPU samples were available for every measured draw, with zero pending queries after drainage. The retained programs remained bounded to four and all owned programs, textures and queries were released on disposal. The matched Reference/Stable full-frame RGB error was 0.004921/255; 0.0564% of pixels had a channel difference above 4/255. The separate generic/specialized parity fixtures at 384×216 showed one one-channel 1/255 difference in each of modes 0 and 5, with the other eight modes exact. Compiler specialization therefore has measured near-equivalence across these fixtures, not a promise of universal bit identity. The [actual renderer artifact](https://github.com/techrote/lineimation/actions/runs/48201989719/artifacts/16236653254) preserves all 47 passing cases, complete timings and readback checksums.

## Browser palette-footprint experiment: rejected

The proposed filter analytically attenuated unresolved cosine palette harmonics using a Gaussian approximation to the local pixel footprint. It changed only experimental Luminous material assembly. Reference and Stable original-grading shader sources remained unchanged in all six compatibility checks. Static masks were byte-identical for each one-sample filtered/unfiltered pair.

Actual WebGL2 captures at source `f0f90a0e15fc71092c271de714f98f629fe34e75` used Chromium 151.0.7922.34 and ANGLE/SwiftShader, production family specialization, scale 1, the same saved preset/pose and world time 12 seconds. Three 1280×720 comparisons used the existing unchanged four-sample image as a limited reference.

| Preset | Original 1× error against 4× | Filtered 1× error against 4× | Relative reduction |
| --- | ---: | ---: | ---: |
| Mineral Cathedral | 1.355437 | 1.348489 | 0.51% |
| Vault of Tides | 3.985076 | 3.984996 | 0.002% |
| Filament Canopy | 0.529215 | 0.528609 | 0.11% |

The 24-frame Mineral Cathedral sequence held world evolution at 12 seconds and moved inward by 0.012 octaves per second at a deterministic 1/60-second cadence. At 640×360, median adjacent-frame difference rose from 0.683205 without filtering to 0.687387 with filtering; p95 rose from 0.686827 to 0.691409. Adjacent-frame difference measures change, not error against a temporal ground truth, but this result supplies no evidence of the intended stability improvement. Both variants had median full-frame readback wall time of approximately 62.3 ms in this short experiment; their first-frame costs were retained separately in the sample distribution.

The filter is rejected. Its sub-percent spatial improvement was too small, it did not improve this temporal measure, and inspection still showed the fine mineral ornament that motivated the experiment. Production Luminous is unchanged. The [full browser experiment artifact](https://github.com/techrote/lineimation/actions/runs/48201989719/artifacts/16236991902) contains actual PNGs, all configurations, frame statistics and runtime source hashes. A compact durable copy of the measurements is retained in [palette-filter-f0f90a0.json](../evidence/palette-filter-f0f90a0.json).

The following source-`b670eaaddafa` browser run added the unchanged four-sample variant to that identical 24-frame trajectory. Every corresponding pose, camera time and world time matches across the three variants. All 72 draws completed without GL errors.

| Quality | Adjacent RGB difference p50 / p95 | Full-readback wall p50 / p95 | First draw |
| --- | ---: | ---: | ---: |
| Existing 1× | 0.683205 / 0.686827 | 61.4 / 62.5 ms | 138.4 ms |
| Experimental filtered 1× | 0.687387 / 0.691409 | 61.7 / 63.2 ms | 138.2 ms |
| Existing 4× | 0.416279 / 0.418798 | 225.8 / 241.6 ms | 497.4 ms |

The four-sample result reduces median adjacent-image change by 39.1%, while median completed wall cost increases by 3.68×. Inspection of the actual 1280×720 one/four-sample gallery pair shows reduced fine blue pixel texture with the central rosette and outer ornament retained. Together with the independent 16-sample comparison below, this supports offering explicit sampling quality. It does not justify adopting either rejected analytical filter or hiding the extra rendering cost.

This is a short controlled study: 24 frames cover 23/60 seconds of camera time with world evolution fixed. Adjacent-image change is not temporal ground-truth error. Timing includes synchronous full-frame readback and first-frame work, so it is neither a pure GPU timer nor achieved display FPS. The [source-matched artifact](https://github.com/techrote/lineimation/actions/runs/48206613877/artifacts/16239271337) retains the frames; [palette-motion-b670eaad.json](../evidence/palette-motion-b670eaad.json) preserves the compact measurements and source hashes.

## Native crystal orbit-footprint experiment: rejected

A second experiment propagated a conservative recurrence footprint into the crystal orbit material and widened its radial traps. Its recurrence coordinates, distance estimate and masks were held unchanged. Seven strengths from 0.015625 to 1, plus two fixed-mean controls, were tested using actual native GLES on Mesa 25.0.7 / llvmpipe. A clean reproduction used source `f0f90a0e15fc71092c271de714f98f629fe34e75`, 640×360, the same Mineral Cathedral fixture, and independently rendered 4× and 16× sample references.

| Variant | Error against 16× |
| --- | ---: |
| Existing 1× | 1.610289 |
| Existing 4× | 0.685117 |
| Mild orbit widening, strength 0.015625 | 1.783164 |
| Strong orbit widening, strength 1 | 3.158931 |

Every tested widening strength increased error. The mildest changed mean encoded channel intensity from 44.158585 to 44.816764; the strongest raised it to 46.649041. All nine filtered masks were byte-identical and all GL error checks were clear, so the failure was material fidelity, not a changed silhouette or compilation error. A derivative bound can detect unresolved recurrence growth without predicting the correct average after repeated folds. Widening the radial trap biased that average.

This filter is also rejected. The existing four-sample output had 57.5% lower error against this 16-sample reference than the existing single-sample output. That supports the explicit quality option for this fixture; it does not make four samples exact, free, or equally beneficial in every family. The [geometry experiment review](CRYSTAL-FILTER-EXPERIMENT.md), [reproduced measurements](../evidence/crystal-filter-native-reproduction.json) and retained scripts provide exact shader and pixel hashes. Native GLES evidence is separate from browser WebGL qualification.

## Firefox extreme-input correction and remaining scope

Source `e807278cf0d2` failed one Firefox/Mesa finite-field test: maximum-input recursive bloom generated nonfinite energy. An actual full-shader native negative control isolated the problem to its extremely negative energy exponential argument. Stable now bounds the two bloom exponential arguments at −80; the tail is at most approximately 1.81×10⁻³⁵. Exact Reference source remains unchanged.

The source-`f0f90a0e15fc` [Firefox job](https://github.com/techrote/lineimation/actions/runs/48201989719/job/147956557806) passed all 40 renderer checks, including that original failure fixture, and 21 application checks. One background-tab visibility case remained unsupported by the hosted automation environment. The [artifact](https://github.com/techrote/lineimation/actions/runs/48201989719/artifacts/16235922867) retains the successful browser result. This is software Firefox qualification, not physical TITAN RTX performance.

Physical 1920×1080 Firefox/TITAN RTX frame pacing, driver behavior and final artistic acceptance remain owner evaluation gates. The ordinary diagnostic label is **RAF draws/s** because nonblocking production submission cadence alone cannot prove GPU completion or physical presentation. See [RENDERING.md](RENDERING.md) for the timing and precision contracts.
