# Crystal material filter — rejected experiment

The production Crystal Fold recurrence and material remain unchanged. A bounded footprint filter reduced visible speckling but moved the result further from both spatially sampled comparisons. The evidence does not support adopting it.

## Method and observed result

The experiment used actual native GLES 3 on Mesa llvmpipe at 640×360, with Mineral Cathedral at world time 12, camera `(0.1732847772887527, 0.123542238957778, -0.7)`, and the full parameters recorded in `evidence/crystal-filter-native-review.json`. It is separate from browser WebGL qualification and physical GPU performance.

The existing recurrence growth estimate multiplied the pixel footprint measured before folding. A cap of 64 kept the experimental material width bounded. Each radial exponential orbit trap was widened while conserving its one-dimensional integral. The recurrence coordinates, derivative estimate, distance, occupancy score and silhouette were untouched. Seven footprint strengths were compared with the unchanged one-sample renderer, existing four-sample renderer and an independent 4×4 sample grid.

| Native rendered method | Mean RGB error against four samples | Mean RGB error against sixteen samples |
| --- | ---: | ---: |
| Unchanged one sample | 1.7077 | 1.6103 |
| Existing four samples | 0 | 0.6851 |
| Mildest widened trap, strength 1/64 | 1.8672 | 1.7832 |
| Widened trap, strength 1/4 | 2.2705 | 2.2110 |
| Widened trap, strength 1 | 3.1903 | 3.1589 |

Errors use encoded 8-bit RGB channel values; alpha is excluded. Four and sixteen spatial samples are limited quadrature, not exact integration. Every tested strength worsened both available comparisons. Fading unresolved iterations toward a fixed mean of 0.4 performed worse still. A subsequent reproducible run checked all nine filtered variants: every mask was byte-identical to the baseline, and all GL error values were zero.

The growth bound identifies small-scale variation, but a single widened radial trap cannot predict its mean after repeated folding. The resulting colour and brightness bias outweighs the reduction in speckling. Existing multisampling preserves the tested appearance more faithfully. No performance or quality gain is claimed from this rejected filter.

## Reproduce the native experiment

These are optional development tools. The offline explorer needs neither Python nor native Mesa libraries. On a Linux development machine with Node, Python and `libEGL.so.1`/`libGLESv2.so.2` available:

```sh
node scripts/experiment-crystal-filter-input.js > crystal-inputs.json
python scripts/probe-crystal-filter.py crystal-inputs.json crystal-results
```

The generator uses the preserved fixture, reads the current source checkout and records source/shader hashes. `LINEIMATION_REPO` can select a different checkout. The probe writes actual PNG pixels, source provenance, errors against four/sixteen samples, mask comparisons and GL errors. It uses Python's standard library; no image synthesis or image retouching is involved.

The first preview did not pin its root commit, so its exact fragment hashes are retained explicitly in the review JSON. The checked-in reproduction report records a fresh source commit, source hashes and raw pixel hashes, and reproduced the original image-error figures exactly. The production modules are not patched by either tool.
