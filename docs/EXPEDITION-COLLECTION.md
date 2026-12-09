# Explore the expedition collection

Open `index.html` directly, or use `0Play.cmd` on Windows and `0Play.sh` on a
desktop with a browser launcher. No server, npm installation, CDN or runtime
network access is required. A WebGL2-capable browser is required.

The **Infinite Fractal Expedition** preset group contains twelve starting
configurations. The **Original explorer collection** retains all eight prior
presets. Choosing a preset restores its full mathematical state. It remains
selected while you edit, steer, pause or run an optional route.

## Starting points

| Experience | Geometry | Ordinary camera | What to explore |
| --- | --- | --- | --- |
| Vault of Tides | Recursive vault | Continuous inward | Architectural ribs in a repeating logarithmic chart; Power changes the rib organization while fold and lacunarity reshape its nested structure. |
| Spiral Reliquary | Recursive vault | Orbit dive | An off-centre survey with a higher angular harmonic blend; compare its moving internal rotation with a held camera. |
| Filament Canopy | Filament atlas | Flythrough | Branching ridges and domain deformation; writhe changes the interior without replacing the family. |
| Pelagic Membrane | Filament atlas | Continuous outward | Broad structures emerging during ascent; reverse the camera direction independently of recurrence evolution. |
| Inversion Garden | Inversion foam | Lissajous | A bounded cellular landscape; use lateral steering to inspect the circle-inversion cells. |
| Pearl Engine | Inversion foam | Breathing observer | An oscillating viewpoint and nested cells; vary the boundary lock to distinguish silhouette and interior motion. |
| Mineral Cathedral | Crystal fold | Slow inward Lissajous | At 0.012 octaves per second, enter from the complete bounded mineral form into its blue rosettes and star-like interior. |
| Amber Circuit | Crystal fold | Orbit | A closer crystal-fold composition with a separate palette and fold regime. |
| Tricorn Feather Coast | Tricorn | Lissajous | An off-axis close view of the original conjugated recurrence, with feathered escape bands, a fully locked boundary and very slow drift. |
| Julia Glasshouse | Julia flow | Orbit | A fully locked static boundary with internal recurrence motion. |
| Stillwater Observatory | Filament atlas | Manual / stationary | A fixed viewpoint and fully locked boundary while the interior evolves. |
| Long Quiet Flight | Recursive vault | Very slow inward | A camera rate of 0.008 octaves per second: 125 seconds per factor of two in scale. |

These are experimental authored states. The actual gallery, sequence captures
and qualification report document the rendered results and remaining artistic
acceptance questions. Names describe an artistic intention; the renderer does
not claim exact three-dimensional architecture.

## Camera, world and boundary

**PAUSE** holds both clocks and the complete view. The adjacent single-step
control advances exactly 1/60 second and stays paused. Space toggles pause; `.`
steps. Preset reset preserves a globally paused transport, so use RESUME when
you want the restored state to move.

**LOCK CAMERA** holds automatic camera motion and the optional route timeline.
The world continues evolving. Drag and wheel still adjust that held viewpoint.
Unlocking resumes gently from it. `L` toggles this lock. Camera mode **Manual**
also provides a stationary viewpoint without stopping world evolution.

**Silhouette lock** belongs to geometry, independently of the camera lock. At
1, the static field supplies the boundary while recurrence motion supplies
interior detail. At 0, the evolving field supplies the boundary too. Intermediate
values blend those masks. The status strip reports both kinds of lock.

Drag steers in the current family's coordinate scale. Wheel changes logarithmic
depth. **RECENTER** removes manual steering offsets. **FRAME FAMILY** is an
explicit framing action: it returns the camera to the current centre and base
depth, ends an active route, and keeps the world time, geometry controls, macro
state, pause and camera lock. It is useful after changing from a very long
periodic flight to a finite-depth family.

## Optional authored routes

Selecting a route only selects it. Press **START ROUTE** to begin. No route
selects presets or changes geometry automatically. Duration and intensity are
editable; the timeline can be sought deliberately. Stopping joins smoothly back
to the selected ordinary camera behavior. A completed route holds its endpoint.

| Route | Default duration | Depth behavior at strength 1 |
| --- | --- | --- |
| Vault descent | 4 minutes | Fourteen octaves inward, with broad lateral arcs. Use a periodic family for sustained traversal. |
| Ribbon survey | 5 minutes | Eight octaves inward with a weaving lateral path. |
| Tidal return | 6 minutes | A continuous descent and return; no automatic loop reset. |
| Slow observatory | 5 minutes | A restrained three-octave inspection flight. |

The current v2 paths use six-second smooth entry and exit ramps followed by a
sustained cruise. Camera changes preserve position, velocity, acceleration and
jerk at the join. Starting from an already moving camera includes a small
analytic coast into the authored route. Previously saved experimental v1 routes
retain their original interpretation.

## Scale and numerical limits

Recursive vault and filament atlas are planar fields constructed in a periodic
logarithmic chart. Changing depth translates through that chart continuously;
after the declared scale period, the chart repeats. This permits long travel
without a whole-frame fade or an abrupt modulo reset. It does not create
unlimited new information or arbitrary-precision geometry.

The other stable-renderer families use an explicit finite depth interval of
−14 to +14 octaves. Their logical camera can continue traveling, but rendered
depth stops at the stated limit and the instrument displays **DEPTH LIMIT**.
Use FRAME FAMILY, steer, or choose a periodic family for another long journey.
The exact original Reference shader preserves its old finite-depth and modulo
semantics for comparison, including its known periodic discontinuity.

## Exact controls, macros and profiles

Each of the forty mathematical sliders has a synchronized numeric entry. A
typed finite value is not rounded to the slider step. Enter or leaving the field
commits it; Escape cancels the edit. Values outside a control's documented range
are bounded. Editing an individual control establishes the current values as
that group's new macro baseline; subsequent proportional macro changes apply
coherently from that baseline.

**SAVE** persists the supported controls, family and preset identities, macro
baselines/factors, independent clocks, manual pose, lock and pause state,
renderer quality, route timeline and route-authoring choices. Ctrl/Cmd+S also
commits a focused numeric edit before saving. **EXPORT JSON** and **IMPORT JSON**
provide portable full profiles. The evaluator's `profiles/` directory contains
all twenty starting configurations. Gallery profiles restore paused at the
recorded camera pose and world time; press RESUME to continue from a captured view.

Local custom image files are optional material detail. They are never embedded
silently in saved browser state or JSON profiles. A restored profile uses the
recovered material and clearly reports when an external image was omitted.

## Quality and comfort

Stable and Reference modes are explicit. Reference supports the original six
families with the original shader expressions and diagnostic guards. The unchanged
original literal is retained and compared separately. Stable provides the additional
families, finite guards, stable material and selectable 1/2/4 samples. Resolution
scale is a separate, visible control. No quality setting is changed silently
to support a performance claim.

For fine crystal-fold detail, compare one and four spatial samples. Four samples
reduce speckling at additional rendering cost; the gallery includes a matched
Mineral Cathedral pair with loadable profiles. The quality choice is explicit
and remains independent of the preset's mathematical controls.

**APPLY CALM MOTION** lowers visible camera and evolution rates, slows an active
route, stops palette cycling, and removes grain and chromatic accents. It keeps
the current camera pose; RESET PRESET restores authored rates. PAUSE always
remains available. Systems requesting reduced motion receive the calm setup
on a fresh default start.

The diagnostic panel separates frame intervals, CPU submission, GPU timer
samples, compilation and tracked resources. A frame cap is not a measured FPS.
Software-browser evidence and the owner's physical TITAN RTX/Firefox evaluation
must remain distinct.
