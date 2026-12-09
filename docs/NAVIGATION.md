# Continuous navigation and authored expeditions

LINEIMATION keeps camera motion, world evolution and material motion separate. The navigation module adds a deterministic camera controller and four optional camera expeditions without selecting presets or changing fractal parameters.

## Interaction contract

| Action | World evolution clock | Automatic camera clock | Manual drag and wheel |
| --- | --- | --- | --- |
| Running | Advances by accepted elapsed time | Advances | Apply immediately |
| Camera lock | Continues | Frozen exactly | Still apply immediately |
| Pause | Frozen exactly | Frozen exactly | Still apply immediately |
| Single step while paused | Advances by the requested interval | Advances unless camera-locked | Preserved |
| Hidden tab or detected suspension | No catch-up | No catch-up | Preserved |
| Expedition seek | Unchanged | Ordinary path phase unchanged | Preserved |
| Preset reset | Returns to zero | Returns to zero | Cleared deliberately |

A camera lock never advances an invisible automatic path and then chases it on unlock. Unlock starts the camera smoothly from rest at the frozen viewpoint. The independently evolving fractal is unaffected.

An expedition controls the camera only. Start is explicit. Completion holds the destination; it does not choose a new preset or restart the route. Stop returns control to the selected ordinary camera behavior from the current position. Editing duration or strength preserves the current camera position and its first three derivatives. Manual steering remains available during an expedition.

Seeking and preset reset are deliberate direct navigation commands. They can change the view immediately. Continuous-motion claims apply to automatic traversal, ordinary camera parameter changes, expedition start/stop, and duration/strength changes; they do not describe a user explicitly seeking to another point.

## Why the controller is independent of render cadence

The original seven camera targets are preserved: Infinite in, Infinite out, Orbit dive, Flythrough, Lissajous, Breathing observer, and Manual. Their position components can be expressed as a constant, a linear drift, and a small sum of sinusoids. `Navigation.targetSample()` is tested against the original `Explorer.cameraSample()` for every supplied original preset and camera mode.

The candidate controller evaluates those paths analytically at the current camera time. It does not move toward a freshly sampled target by one frame-dependent interpolation step.

Camera smoothing is a four-stage critically damped filter:

```text
(D + k)^4 y = k^4 target
k = 4 × cameraLag
```

For a sinusoid with angular frequency w, the transfer is `(k / (k + i·w))^4`. For linear drift v, the steady displacement is `v / cameraLag`, preserving the useful low-frequency meaning of the existing smoothing control. Its homogeneous response is an exponential multiplied by a cubic polynomial. Matching four initial values preserves position, velocity, acceleration and jerk across parameter changes.

This is a compatible smoothing improvement, not a claim that candidate frames are identical to the old first-order per-frame controller. The original target formulas remain available as reference formulas.

Clock accumulation uses compensated double-precision sums. Positive elapsed time is added directly; a slow frame is not silently reduced to 50 ms. `FrameClock` detects a backward clock or a gap greater than two seconds and drops that gap instead of teleporting the viewer. Browser integration must also reset the frame clock on visibility changes. These suspension rules affect only elapsed time accepted by the application; they do not claim to reconstruct frames missed by the browser.

## Scale and precision

The camera stores a signed double-precision logarithmic depth. It does not exponentiate that depth into an enormous world coordinate. The geometry module chooses the mapping appropriate to the selected family.

Always derive drag conversion from `Geometry.scaleInfo(...).worldPerScreen`. In a periodic logarithmic chart the camera steers that chart at a fixed spatial scale; in a finite-depth family it steers the currently rendered finite scale. Deriving drag scale from the unbounded accumulated logarithm would make manual input vanish or explode after a long journey.

A logical depth of hundreds of millions of octaves is a controller test. It is not an exact Mandelbrot zoom or a claim of arbitrary-precision shader geometry. The geometry module exposes its own finite depth limits and periodic scale policies. The navigation arithmetic has a defensive limit of 2^40 for time and scalar coordinates; normal authored journeys are many orders of magnitude smaller.

The camera target parameter domains remain the original domains. The analytic filter has bounded responses for those finite inputs. Explicit manual moves and drastic expert edits can still produce fast intentional travel. The slow expedition and global pause are useful for inspecting motion; camera smoothing does not make an arbitrarily large manual jump continuous.

## Optional expedition collection

| Stable identifier | Default duration | Motion at strength 1 | Intended use |
| --- | --- | --- | --- |
| `vault-descent-v2` | 240 seconds | Fourteen octaves inward, broad lateral arcs | Recursive architectural environments with periodic scale semantics |
| `ribbon-survey-v2` | 300 seconds | Eight octaves inward with weaving lateral motion | Surveying membranes and filamentary structure |
| `tidal-return-v2` | 360 seconds | Twelve-octave descent and continuous return | Comparing outward and inward structure without a loop reset |
| `slow-observatory-v2` | 300 seconds | Three octaves with a restrained lateral glide | Slow-flight inspection and internal evolution |

Duration accepts 30–3,600 seconds; strength accepts 0–2. Strength scales lateral excursion and depth together. Reducing duration increases travel speed. Finite-depth geometry can reach its precision boundary during a long route; choose a periodic-scale family for sustained inward/outward travel.

Each canonical v2 route uses a six-second acceleration ramp, a sustained cruise and a six-second arrival ramp. Ramp velocity follows the quintic `10s^3 − 15s^4 + 6s^5`; integrating it gives position with continuous derivatives through jerk at both cruise joins and at the endpoints. The route does not stop at intermediate keyframes. Position, velocity, acceleration and jerk are evaluated using analytic derivative jets. At the default durations, sampled peak logarithmic velocities are approximately 0.092051, 0.052804, 0.10649, 0.014470 octaves per second respectively. These values describe the camera path, not achieved rendered frame rate.

The four v1 identifiers remain in `LEGACY_EXPEDITIONS` with their original whole-duration easing. `expeditionById(id)` resolves either generation; `EXPEDITIONS` exposes only the four current v2 routes for the normal control menu. A saved experimental v1 route therefore resumes its original motion instead of silently adopting a different trajectory.

Starting or stopping while already moving adds a decaying correction that matches the incoming motion. V2 entries include the analytic stopping-distance offset, so a forward-moving camera coasts into the route rather than briefly backing up toward the point where Start was pressed. This small entry coast is additional to the authored depth span. A return route finishes at its settled entry anchor; from a stationary start that is exactly the initial viewpoint. Paused and locked entries start from rest. A route edited close to completion can finish its correction smoothly while holding the authored endpoint; there is no forced wrap or automatic restart.

## Public integration API

The module is a plain UMD script: `LineimationNavigation` in the browser and `require('./src/navigation.js')` in Node. It has no runtime dependencies.

| API | Purpose |
| --- | --- |
| `expeditionById(id)` | Resolve a canonical or legacy route descriptor; unknown IDs return null |
| `new CameraRig(state, options)` | Create a rig from an Explorer state; optional time, manual offsets, saved pose, lock and pause |
| `rig.advance(seconds)` | Advance accepted simulation time unless paused |
| `rig.step(seconds = 1/60)` | Advance exactly one requested interval, even while paused; respect camera lock |
| `rig.pose(out?)` | Read x, y and logZoom; optionally reuse an output object |
| `rig.motion()` | Inspect analytical position, velocity, acceleration and jerk for each axis |
| `rig.reconfigure(state)` | Apply edited camera parameters or a changed ordinary camera mode continuously |
| `rig.setLocked(bool)` | Freeze automatic traversal while world evolution continues |
| `rig.setPaused(bool)` | Pause or resume both clocks |
| `rig.panPixels(dx, dy, height, worldPerScreen)` | Exact scale-aware manual steering |
| `rig.zoom(logDelta)` | Exact signed manual logarithmic zoom |
| `rig.recenter()` | Clear manual offsets without resetting world time |
| `rig.reset(state)` | Reset the selected preset's navigation; preserve the current global pause choice |
| `rig.startExpedition(id, {duration, intensity})` | Start an explicit camera route from the current pose |
| `rig.stopExpedition()` | Resume the ordinary camera path without a position jump |
| `rig.seekExpedition(seconds)` | Deliberately seek the camera route without rewinding the world |
| `rig.configureExpedition({duration, intensity})` | Edit route controls while preserving current motion |
| `rig.snapshot()` | Serialize complete version-2 navigation state |
| `rig.restore(snapshot, state?)` | Validate and restore version-2 state atomically |
| `rig.restoreLegacy(payload, state?)` | Migrate the original outer version-1 SAVE payload |
| `new FrameClock({maxGap: 2})` | Convert wall-clock milliseconds to accepted simulation seconds |
| `clock.tick(now, {hidden})` | Return `{dt, rawDt, discontinuity}` |
| `clock.reset()` | Discard a wall-clock anchor after visibility/context transitions |

Call `reconfigure` on camera edits and camera group macros, not on every rendered frame. The rig already holds the normalized camera configuration. `motion()` reports derivatives of the underlying path at its frozen phase; while playback is paused or locked the actual screen velocity is zero.

The minimal frame flow is:

```js
const clock = new LineimationNavigation.FrameClock();
const rig = new LineimationNavigation.CameraRig(state);

function frame(now) {
  const timing = clock.tick(now, { hidden: document.hidden });
  rig.advance(timing.dt);
  draw(state, rig.pose(), rig.simTime);
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => clock.reset());
```

## Save compatibility and hostile-state handling

The full application save still includes the Explorer's parameters and proportional macro baselines/factors. Navigation state adds the independent world and camera clocks, their compensated sums, analytic segment state, manual offsets, lock/pause flags and complete expedition state.

Version 2 verifies that the saved ordinary segment agrees with the camera clock and that its camera configuration agrees with the outer Explorer state. It rejects nonfinite motion coefficients, out-of-domain configuration, unknown expedition IDs, impossible route/status combinations and forged clock compensation. Validation completes on a temporary rig before replacing the live rig. The outer application should likewise validate the entire profile before committing any of its parts.

Version 1 never stored a separate camera clock. Migration therefore preserves its saved smooth pose and manual offsets exactly. For a saved camera lock, it anchors the new path at that frozen view so unlocking does not chase the world time accumulated under the old lock implementation. The recovered texture selection remains in the outer save; uploaded image bytes are never added by navigation.

## Reproducible numerical evidence

Run:

```text
node --test tests/navigation.test.js
node scripts/navigation-fixtures.js > fixtures/navigation-trajectories.json
```

The test file covers original target compatibility, matched-time cadence invariance, smoothing behavior, continuity through jerk, very slow flight, long histories, exact pause/step, independent camera lock, manual scale conversion, full snapshots, original SAVE migration, suspension handling and malformed-state rejection. A seeded 1,500-event mixed history repeatedly changes modes, pauses, locks, steps, steers, starts/stops/seeks routes and restores the complete state.

The retained witness in `fixtures/navigation-trajectories.json` records the exact navigation source blob, all seven camera trajectories at multiple times, four cadence patterns, the four expedition paths and the original-save migration fixture. It is a numerical witness. It does not replace rendered sequences or browser/GPU qualification.

For the recorded witness:

- Worst matched-time coordinate discrepancy over seven modes and four cadence patterns: 1.8131 × 10^-11.
- At 0.0001 octaves/second sampled 120 times/second, 2,400 successive steps had no zero or negative increments.
- After a 10^9-second logical camera history, 120 additional 1/120-second advances produced exactly 0.75 additional logarithmic units at a rate of 0.75.
- The navigation test suite includes 35 cases, including versioned expedition compatibility and bounded v2 cruise ramps and monotonic entry/stop regressions. The exact runtime and source fingerprint used for the retained witness appear in its `source` record. Consult the exact-source CI result for the integrated application. Numerical tests remain separate from browser rendering qualification.
