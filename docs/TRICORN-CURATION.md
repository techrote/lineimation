# Tricorn boundary curation

The fourth actual browser gallery showed the entire Tricorn after an overview reframe, but its large magenta interior, sparse coloured fringe and doubled arms remained weak. The retained native comparison chooses an off-axis view of the feathered real-axis boundary. It changes the saved composition only; the Tricorn recurrence and renderer are unchanged.

## Rendered selection

`evidence/tricorn-native-curation.json` records three groups of actual native GLES output: nine static depth/position trials, four lower-threshold compositions, and the selected configuration at world times 0, 12 and 60 seconds. Each group retains exact parameters, poses, source and fragment hashes, raw pixel hashes, resolution, sample count, driver identity and GL error result. These are native surfaceless Mesa renders, not browser or physical TITAN RTX qualification.

The initial grid demonstrated that a close-up by itself did not solve the weak composition. The mask still selected mostly the smooth core. Lowering Shape Threshold to 0.09 with 64 iterations exposed layered exterior escape bands. Full Silhouette Lock removed the doubled boundary from the previous partial lock. The off-axis framing at center (-1.15, 0.09), logarithmic depth 2.5, shows the branching coast with space for the exterior bands.

The selected palette phase is 0.25, with exposure 0.92 and glow 0.65. This gives a teal interior against blue exterior bands. Both geometry and rendering specialists inspected the actual 1280 × 720, one-sample images at 12 and 60 seconds and recommend retaining the rendered fixture for final browser qualification. The smooth interior remains visible and provides a quieter region within the broader collection. No unrendered framing adjustment is part of the recommendation.

## Motion and mathematical limits

The selected configuration uses the production camera rig in mode 4, with a zoom rate of 0.0025, orbit radius 0.008 and orbit speed 0.02. The three samples preserve the coast within the frame over a minute. They establish composition at those times, not frame-by-frame continuity or achieved frame rate.

Internal Rotation, Evolve Speed and Breathe are zero. Writhe Amount 0.045 and Writhe Speed 0.055 give restrained internal domain evolution behind the fully locked boundary. Palette Speed is 0.006. This remains the existing planar, conjugated Power-2 recurrence with finite iteration count and bounded float32 rendering depth; it makes no new precision or geometry claim.

## Reproduction

Check out the recorded production source commit to reproduce its shaders and camera exactly. The input generator always records the source it actually loads, so running against another revision does not silently inherit the old provenance. On a host with Python, native EGL and GLES libraries:

```sh
LINEIMATION_REPO=/path/to/source node scripts/experiment-tricorn-input.js > /tmp/tricorn-input.json
python scripts/probe-crystal-filter.py /tmp/tricorn-input.json /tmp/tricorn-render
```

The default group is `selected-minute-check`; the generator also accepts `static-depth-grid` or `threshold-grid`. The shared native probe now accepts per-variant uniforms and only calculates a comparison image error when its reference variant is present. The previously retained crystal filter experiment retains its original calculations.

The exact full proposed preset is `selection.params` in the evidence JSON, with family 3 and camera mode 4. The parent owns collection integration and the subsequent real-browser gallery. No production geometry source is changed by this experiment checkpoint.
