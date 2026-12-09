# First actual candidate browser checkpoint

Source: `0d2e4afc16af9495606fc680080a567a2b62c29a`.
Run: https://github.com/techrote/lineimation/actions/runs/48189810942
Artifact: https://github.com/techrote/lineimation/actions/runs/48189810942/artifacts/16230902509

Chromium 151 / ANGLE SwiftShader completed all 35 renderer cases and seven
deterministic navigation captures. The artifact contains the original PNGs,
per-route profiles, full sequence records and source-matched evaluator ZIP.
The JSON reports here are copied unchanged from that artifact.

## Measurement qualification

The initial `synchronousSubmitAndFinishMs` benchmark is **not accepted as a GPU
completion measurement**. It returned implausible 0–0.1 ms medians at 1920×1080
on the software renderer, with no resolved GPU timer samples. A `gl.finish()`
call alone did not establish a credible completion measurement in this setup.
The next harness revision uses a pixel readback after every measured draw,
records its pixel evidence and GL error, and measures completed RAF intervals
separately. Retain these early values as a rejected measurement, not a speed
claim. Shader and pixel assertions use actual readback and remain valid.

## Independent visual review

The four new family fixtures compile and produce finite, distinct structures.
The vault and filament route views are excessively sparse and dark in several
passages. This checkpoint is a functional baseline for further composition
work, not a claim that the requested artistic standard has been achieved.
The higher-resolution curated gallery and subsequent refinements provide the
reviewable artistic evidence.

Physical TITAN RTX/Firefox performance and physical Windows execution were
not tested by this hosted Linux software browser run.
