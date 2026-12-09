# LINEIMATION — Infinite Fractal Expedition

A dependency-free **WebGL2 mathematical flight instrument**. Open `index.html`, or double-click `0Play.cmd` on Windows. No npm install, server, CDN or runtime network is required.

**Experimental / Draft / HOLD.** This branch is an integrated research candidate under numerical, browser and artistic qualification. It does not claim arbitrary-precision fractals, exact 3D scenes, or physical TITAN RTX performance.

## Explore

The eight original presets remain at their original indices. Twelve additional starting configurations explore recursive vaults, inversion cells, coupled filament membranes and planar crystalline folds. The default is **Vault of Tides**. **Stillwater Observatory** holds the camera while the interior evolves; **Long Quiet Flight** moves inward at 0.008 octaves per second.

Choose the family and camera independently. Drag to steer; wheel to change logarithmic depth. A preset remains selected until you choose another. No preset cycling is imposed.

- **PAUSE / Space** holds camera and world clocks exactly.
- **STEP / .** advances exactly 1/60 second while paused.
- **LOCK CAMERA / L** holds automatic camera motion while internal evolution continues. Drag/wheel still work.
- **Silhouette lock** separately controls the static boundary versus evolving interior.
- **H** hides the controls; **F** toggles fullscreen; **PNG** exports the current render.
- **SAVE / Ctrl+S** stores the complete supported state and restores it next launch.
- **EXPORT JSON / IMPORT JSON** transfers controls, macro baselines, manual pose, clocks, quality and expedition state between machines.
- **APPLY CALM MOTION** writes lower motion and brightness controls and slows an active route. It is an explicit configuration change; reset the preset to restore authored values.

Every original expert slider has a synchronized exact numeric entry. Enter or blur commits; Escape cancels. Forty mathematical controls and five proportional group macros remain accessible, alongside explicit render-quality controls.

## Geometry and scale

| Families | Stable traversal |
|---|---|
| Recursive bloom, folded lattice IFS | Continuous bounded depth. The original modulo behavior remains available in Reference. |
| Julia, Mandelbrot, Tricorn, Burning Ship | Finite-precision escape recurrence with a depth guard; this is not scientific deep zoom. |
| Recursive vault, Filament atlas | Periodic logarithmic charts. Every scale-dependent expression is periodic: travel remains continuous, while revisiting a repeating structure. |
| Inversion foam | Nested planar circle inversion with bounded useful depth. |
| Crystal fold | A planar box/sphere-fold distance approximation, not an exact three-dimensional surface. |

Stable finite-depth families clamp their rendered depth to ±14 octaves. The stored camera depth remains independent; the live readout explicitly reports when the render limit is reached. The guard does not guarantee distinguishable pixels at every center. Periodic families report their scale period. The original six-family shader literal is retained byte-for-byte. **Reference** uses its expressions with diagnostic outputs and nonfinite-result guards; its historical modulo seams and animated grain remain. Browser qualification separately compiles the unchanged literal and compares representative pixels.

## Optional expeditions

Choose one of four authored routes and press **START ROUTE**. Routes last four to six minutes by default. Duration, strength and exact timeline position are editable. They retain the selected geometry and preset, stop at their endpoint, and never choose another preset. Camera lock holds route progress; global pause holds both route and world time.

## Rendering

Select Stable or Reference, one/two/four samples, luminous or original grading, and an explicit resolution scale. No automatic quality reduction is hidden in the frame rate. Diagnostics distinguish RAF submission cadence, CPU submission, asynchronous GPU time when available, compile time, resolution and bounded resource counts. The browser qualification harness separately measures frames completed by pixel readback; neither metric establishes physical display presentation.

The recovered 28-scene/frame-ring subsystem remains optional material. Local images can replace that material. Image files are never silently embedded in browser storage or exported profiles; restored profiles use the selected recovered texture and report the omission.

## Development and evidence

Node is development-only; CI uses Node 22:

```text
npm test
npm run profiles
python3 scripts/package-evaluator.py
```

Browser qualification additionally uses development-only Playwright. CI compiles and renders real WebGL2, retains deterministic frames and camera sequences, and packages an evaluator from the exact checked-out source. Software browser results remain separate from Windows 11 / TITAN RTX / Firefox owner qualification.

Start with the [collection and control guide](docs/EXPEDITION-COLLECTION.md) and [owner evaluation](docs/OWNER-EVALUATION.md). The technical contracts cover [navigation](docs/NAVIGATION.md), [geometry](docs/GEOMETRY.md), [rendering](docs/RENDERING.md), [sequences](docs/BROWSER-SEQUENCES.md), [gallery capture](docs/GALLERY-CAPTURE.md), and [source intake](docs/expedition/INTAKE.md). The original [recovery boundary](docs/RECOVERY.md) remains authoritative. The forensic `recovered` artifact is unchanged and checked by SHA-256 in every `npm test`.
