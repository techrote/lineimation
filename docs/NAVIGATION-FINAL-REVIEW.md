# Final navigation capture review — source f0f90a0

This review applies only to `f0f90a0e15fc71092c271de714f98f629fe34e75`,
tree `a349179cafec7a11fe38b9493f6bb0aa4cd6e7a3`, from
[CI run 48201989719](https://github.com/techrote/lineimation/actions/runs/48201989719).
Later composition or documentation changes are outside this source-matched
capture. No navigation production change was needed during this review.

## Actual sequence evidence

The clean-source report records Chromium 151 / ANGLE SwiftShader WebGL2,
640 × 360, stable mode, two samples, resolution scale 1 and luminous material.
All nine cases completed: 1,761 color renders, 74 mask renders, no browser or
GL errors. All 457 saved PNG hashes were independently checked against the
report. There are 456 unique hashes because two cases share their initial
image; every image within each individual case is distinct.

| Sequence | Adjacent normalized RGB error p50 / p95 / maximum | Other evidence |
| --- | --- | --- |
| Long Quiet Flight, 241 samples over 4 s at 1/60 s spacing | 0.00370516 / 0.00376997 / 0.00379305 | Maximum adjacent mean encoded-luminance change 0.000071668; all 240 depth increments positive |
| Original Julia slow-flight regression, 121 samples over 2 s | 0.00977908 / 0.00991763 / 0.00994919 | Material and recurrence motion disabled; remains a demanding fine-detail aliasing case |
| Periodic scale seam, 121 samples over 1 s | 0.00699419 / 0.00703431 / 0.00706118 | Crossing errors 0.00700721 then 0.00700909, inside the surrounding range |

Long Quiet's depth moves from 0.35 to 0.38066666666666665. Its smallest
sampled increment is 2.1842414e-8; its settled increment is approximately
0.0001333333. No camera plateau or isolated image-difference spike appears
in this capture. Internal evolution is enabled, so pixel uniqueness alone
would not establish camera precision; the pose values and independent
numeric trajectory tests provide that evidence.

The original stationary regression has 32 fixed-mask comparisons and
Stillwater has 40: all changed zero mask pixels. Camera poses remain exact.
The original regression still changes interior color with animated material
controls disabled, rejecting a frozen-world false positive. Stillwater's
material animation is enabled, so its image changes are not an isolated
recurrence measurement.

## Visual assessment and route endpoints

The inspected PNGs cover the beginning, middle and end of all four long
routes, the slow-flight progression, the highest-error adjacent Quiet pair
(228/229), the seam and stationary cases. Vault Power 2.4 and Quiet Power 1.6
are confirmed in their captured full profiles. Their overlapping lattice
bands and unequal lobes add structural variation while the central
composition remains coherent. Quiet stays restrained over four seconds.
Its very fine contours still warrant owner inspection for shimmer at the
target resolution and display cadence.

Vault retains its intricate radial lattice vocabulary over four minutes;
the sequence does not support a claim of endlessly novel architecture.
Ribbon and Tidal retain the clearest membrane-tunnel depth impression.
Ribbon's mean encoded luminance declines from 0.1374 to 0.0745 over five
minutes, leaving a subdued endpoint. These remain pseudo-fractal chart
views, not exact 3D geometry.

All four routes reach `complete` at the authored endpoint. Vault moves
0.2 → 14.2 octaves, Ribbon 0.2 → 8.2, and Slow Observatory 0.35 → 3.35.
Tidal starts and returns at 1.6, reaching 13.6 halfway through its 360 seconds.
Unlike the older 036 capture, these fixtures preserve the curated ordinary
camera selections; Ribbon consequently begins at its preset's nonzero
lateral position and returns to that position within floating-point error.

The long routes are rendered at one-second simulation intervals and save
PNGs every ten seconds. They do not establish presented-frame cadence,
dropped frames or absence of subsecond shimmer. They also do not render
moving-camera route entry/stop coasting or hold after completion; those
remain separately tested numeric contracts. No physical GPU qualification
follows from these software-rendered captures.

## Offline replay

`long-quiet-offline-replay-f0f90a0.mp4` encodes all 241 actual PNG samples in
order at 60 frames/s without interpolation. A visible header labels it
“Offline deterministic replay | 60 sampled Hz | not live FPS”. The original
640 × 360 frame is placed below a 26-pixel header, giving 640 × 386 output.
`ffprobe` confirms 241 decoded H.264 frames and a 4.016667 s duration: the
samples span simulation times 0–4 s, with the final endpoint displayed for
one additional frame interval. This lossy viewing copy is not the authority
for pixel metrics; the original PNGs and report are.

## Delivery hashes

- [Complete CI artifact 16237139547](https://github.com/techrote/lineimation/actions/runs/48201989719/artifacts/16237139547), 344,045,163 bytes:
  `77a90df897bc626894deb2ac605e74f686d25255a7f8ed108d82aaba19b02a89`.
- Included `LINEIMATION-Expedition-f0f90a0e15fc.zip`, 28,277,639 bytes,
  Experimental / Draft / HOLD, 148 manifest files, no runtime dependencies:
  `3878aac1930fc5d869ac7098927558c4cc0f838d5c2f05bc20f6caa607b4f49f`.
- `navigation/navigation-report.json`:
  `fff10d5fb0aac878d04b50e898caffb3b0ab85c9e4edec6c7440840738fe6f7f`.
- Offline replay MP4, 1,407,146 bytes:
  `9aa57bf98b631751a8351bdb3f7c14bacebb135077fd83169c2d7d413734dd1b`.

The downloaded complete-artifact hash matches the GitHub artifact digest.
