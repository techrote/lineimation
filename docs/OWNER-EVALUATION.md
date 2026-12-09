# Owner evaluation: mathematical flight

The evaluator is an Experimental / Draft / HOLD candidate. Its source manifest
identifies every included runtime file and the exact Git commit. Hosted browser
evidence accompanies the PR; physical TITAN RTX / Firefox performance and the
artistic decision to keep these worlds remain separate owner evaluations.

## Open the exact evaluator

Extract the complete ZIP. On Windows, double-click `0Play.cmd`; any supported
WebGL2 browser can also open `index.html` directly. Playback needs no installation,
server, CDN or runtime network access. Windows automation has tested direct
extracted `file:` startup from a path containing spaces. It has not exercised
Explorer's double-click/default-browser association.

`SOURCE-MANIFEST.json` records the source commit, tree and file hashes.
`profiles/` contains all twenty full starting configurations. When present,
`gallery/index.html` shows actual source-matched PNG captures and links to paused
profiles that reproduce each view. Open the app and use **IMPORT JSON** to load
one of those profiles; **RESUME** continues from its captured world time and
camera pose. The gallery player does not require network access.

## A first tour

1. Start with **Vault of Tides**. Let it run for at least a minute, then drag
   gently and reverse the wheel direction. Its scale chart is periodic by
   construction; the world evolves while the camera revisits those scales.
2. Select **Filament Canopy**, then explicitly start **Ribbon survey**. Observe
   the full five-minute route. Its completion holds the endpoint, and the
   selected preset remains selected throughout.
3. Choose **Stillwater Observatory**. Its manual camera and full silhouette
   lock are intentional. The interior should evolve while the viewpoint and
   outer mask stay fixed. Change internal rotation or writhe to inspect that
   separation, then reset the preset.
4. Choose **Long Quiet Flight** and watch small details for at least thirty
   seconds. Its ordinary camera advances at 0.008 octaves per second. At this
   speed, apparent steps or shimmer are more revealing than a fast fly-through.
5. Visit **Inversion Garden**, **Mineral Cathedral**, **Tricorn Feather Coast** and
   **Julia Glasshouse**. Their finite-depth limits are explicit. **FRAME FAMILY**
   is useful after switching from a very long periodic flight; it is a deliberate
   framing action, not an automatic reset.

For a bounded inward inspection, let Mineral Cathedral run for five minutes.
Its 0.012-octave/second rate moves from the complete form into a rosette and
finer star-like structures. The gallery retains the actual 0-, 180- and
300-second views. One sample retains fine colour speckling; compare four samples
using the explicit quality control. This is a finite planar field, not a 3D cavern.

Power reorganizes the recursive vault's angular ribs through a continuous blend
of integer harmonics. Fold, lacunarity and internal motion provide separate
structural changes. The crystal fold is a planar approximation and the apparent
depth of vaults/membranes is a visual cue; these views are not exact 3D geometry.

## Transport and persistence

Use **LOCK CAMERA** during automatic travel. World evolution should continue,
and manual drag/wheel should still work. Unlocking should join gently from the
held viewpoint. **PAUSE** freezes both clocks; **STEP** advances exactly 1/60
second while remaining paused. Full silhouette lock is independent of both.

Type a long decimal in an expert numeric field, commit it, move its group macro,
then **SAVE**. Reload and compare the controls, macro factors, world time,
manual pose, locks and active route. **EXPORT JSON** creates a portable version
of the same supported state. Custom local images remain external and are not
embedded in either save mechanism.

Try a local detail image, PNG export, fullscreen, resize and an actual switch
to a background browser tab. Hosted automation could not expose a truly hidden
document, so real tab suspension remains a manual gate. On returning, elapsed
hidden time should not produce a camera jump. **APPLY CALM MOTION** lowers the
visible motion rates and restrains material accents; **PAUSE** is immediate.

## Record performance at a known quality

Use **F** for fullscreen and **H** to hide the instrument when assessing a full
frame. Reopen the controls to read the actual canvas dimensions. Browser zoom,
display scaling and device pixel ratio can change the number of rendered
pixels; record the app's reported dimensions rather than assuming that a
1920×1080 display implies a 1920×1080 render.

| Field | Record for each comparison |
| --- | --- |
| Exact source | Commit from `SOURCE-MANIFEST.json`; profile filename or exported JSON. |
| Device | Browser/version, operating system and renderer name from diagnostics. |
| Frame | Actual width/height; practical target 1920×1080. |
| Quality | Stable/Reference, Luminous/Original grading, samples and render scale. |
| State | Family, preset, world time, camera pose, lock/route state and local material choice. |
| Timing | RAF draws/s and interval percentiles, CPU submission and available GPU draw percentiles. |
| Cold work | First-use compile and first-frame behavior after a family/sample change. |
| Stability | Long-run resource counts, resize/context behavior, visible cadence and any discontinuity. |

RAF draws/s describes submission callbacks. GPU timer queries describe GPU work
when supported. The automated readback benchmark proves that a rendered pixel
completed and includes readback overhead. None of these alone measures physical
display presentation or establishes a 60 FPS experience. Use the browser's
performance capture as well when judging visible frame delivery.

Keep resolution, samples, geometry and state fixed when comparing compiler or
renderer choices. Reference supports only the original six families. It retains
the original shader's historical scale wrapping and animated material; use a
matched original-family state for a meaningful comparison. New-family timing
belongs in a separate row.

## Remaining acceptance decisions

The current evidence distinguishes numerical continuity, actual shader/pixel
tests, functional UI tests and rendered artistic review. A passing numerical
trajectory does not prove that a long route is rewarding to watch. Check the
full routes for repetitive passages, too-dark interiors, fine colour shimmer,
uncomfortable motion and any scale-boundary event.

The strongest alternatives and failed measurements remain documented. The
initial finish-call-only timing was rejected as a completion measure. A later
generic Stable shader regression motivated the pixel-equivalent family
specialization study. Firefox also exposed a maximum-parameter bloom failure
that Chromium did not expose; acceptance requires the final exact-source
Firefox job, not a green result from an earlier commit.

Keep the PR in Draft / HOLD until the owner is satisfied with the actual flight,
physical performance, and the remaining platform interactions. Do not merge on
the strength of requested frame caps, static stills or software-renderer timing.
