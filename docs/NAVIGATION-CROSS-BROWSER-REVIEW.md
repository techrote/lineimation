# Windows and Firefox interaction review — source e807278

This review concerns exact source
`e807278cf0d2615b69f976f162802cfcae0bb51c`, tree
`2febbe54b175e5c72de85a97c0ca7cb8a644ceff`, from
[CI run 48197750769](https://github.com/techrote/lineimation/actions/runs/48197750769).
It does not qualify later source changes.

## Results and environments

| Environment | Actual application interaction results | Job result |
| --- | --- | --- |
| Windows Server 2025, Chromium 151.0.7922.34, ANGLE Vulkan SwiftShader | 21 pass, one unsupported, zero failures | [Windows job 147942099585](https://github.com/techrote/lineimation/actions/runs/48197750769/job/147942099585) succeeded |
| Linux, Firefox 153.0 headed under Xvfb, Mesa renderer reported as “llvmpipe, or similar” | 21 pass, one unsupported, zero failures | [Firefox job 147942099586](https://github.com/techrote/lineimation/actions/runs/48197750769/job/147942099586) failed its separate shader extreme-parameter check |

Both used Playwright 1.62.1 for development-only automation. Both application
reports are complete, with no uncaught page errors and no attempted runtime
HTTP requests. WebGL2 was available. Windows also passed all 91 Node tests.

The Firefox renderer failure is specifically the recursive-bloom family at
the maximum parameter corner: its invalid-value diagnostic reached 255.
The other 13 tested family/corner combinations reported zero. Passing the
Firefox interaction suite does not make that overall job green.

## Ordinary playback, pause and camera lock

These assertions ran from the extracted `file:` application without the
`?test=1` hook, using the application's normal requestAnimationFrame loop.

| Readout observation | Windows world / camera seconds | Firefox world / camera seconds |
| --- | --- | --- |
| Camera held | 0.77 / 0.28 | 0.61 / 0.37 |
| World evolved while camera remained held | 1.67 / 0.28 | 0.93 / 0.37 |
| Paused | 2.10 / 0.28 | 1.17 / 0.37 |
| Resumed while camera remained held | 2.42 / 0.28 | 1.34 / 0.37 |

The clocks above are the UI's two-decimal readouts. During pause, the harness
also compared actual canvas PNG strings and clock readouts after a 600 ms
observation interval: both remained exactly equal. These observations
establish the asserted transport behavior; they are not an FPS benchmark.

The deterministic browser-hook checks separately passed exact pause/step,
locked manual drag and wheel input, explicit expedition start/seek/stop,
calm-motion route reconfiguration without a pose jump, framing a family
after 14,400 simulated seconds, and preserving preset selection after
86,400 simulated seconds. Those large histories were advanced
deterministically, not played for their corresponding wall-clock durations.

## Extracted Windows startup and compatibility

The Windows job copied the verified package to
`artifacts/Windows evaluator with spaces/LINEIMATION`, set
`LINEIMATION_EXTRACTED_ROOT` to that path, and passed both extracted startup
and ordinary playback through `file:` URLs with networking disabled.
The Windows and Firefox package manifests have identical hashes for all
83 packaged files, including the original launcher and recovered artifact.
Different ZIP archive hashes do not imply different application source.

Exact numeric entry, proportional macros, full saved-state reload, original
version-1 save migration, invalid-profile rejection, portable-profile
round-trip, local image handling, PNG download, resize invariance and
fullscreen entry/exit all passed on both browsers. Repeated switching
retained one texture, one shader program and a recovered-texture cache of
four entries. The Windows timer-query count was one; Firefox reported zero
and has no GPU timer extension in this environment.

The browser opened the extracted `index.html` directly. This does not test
invoking `0Play.cmd` through Windows Explorer or the machine's default
browser association. Physical TITAN RTX/Firefox performance remains a
separate owner qualification.

## Unsupported background-tab observation

The automation created another page and brought it forward, but
`document.hidden` on the original page remained false in both environments.
The case is correctly marked unsupported, not passed. Actual hidden-tab
suspension and resume therefore remain unqualified by these runs. The
FrameClock hidden-state and elapsed-gap cases have separate numeric tests.

The source-e807 report's reason incorrectly calls both environments
“headless” and mentions separate explicit visibility-event tests. Firefox
was headed under Xvfb, and the current independent tests are numeric
FrameClock tests. A later wording correction records these limits accurately;
it does not change assertions or recategorize this result.

## Evidence provenance

Artifacts were downloaded and their SHA-256 values matched the GitHub
artifact digests:

- [Windows artifact 16234842350](https://github.com/techrote/lineimation/actions/runs/48197750769/artifacts/16234842350):
  `fbf75ced4bfa2ddc57c2ee2fe26bdcbc83ced8013200520ac0b95b05e6da5e7b`.
- [Firefox artifact 16234809606](https://github.com/techrote/lineimation/actions/runs/48197750769/artifacts/16234809606):
  `896ccf17b34a6182ab2da224e81846889c40e250590370ad6a9ce7bef1949436`.
- Windows `interactions/interaction-results.json`:
  `095e6c5b47cefc1a074e50d73aab55886e23e83f11fae22916f47406d0dfc461`.
- Firefox `interactions/interaction-results.json`:
  `23a0bdb1c2a03bb1be303cc43bda8663d3b69d4886f4c08f307a2bef01f77a5c`.

Actual extracted-startup, exported-canvas and instrument-UI PNGs accompany
both reports. The two instrument-UI images were inspected and show the
rendered vault and complete ordinary controls rather than an error page.
