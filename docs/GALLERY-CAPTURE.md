# Reproduce the actual WebGL gallery

The gallery script opens the real offline application through its deterministic
test hook. It does not copy shaders, synthesize CPU images or postprocess the
canvas output. Playwright is a development dependency for this capture task;
the delivered explorer and gallery need no npm install or runtime network.

Run from a checkout with the development browser available:

```sh
node scripts/capture-gallery.js
```

The default output is `artifacts/gallery/index.html`. The script uses the shared
browser helper and its `LINEIMATION_BROWSER`, `LINEIMATION_BROWSER_PATH` and
optional display settings. `LINEIMATION_REPO` can select a source checkout;
`LINEIMATION_GALLERY_OUTPUT` can select the output directory. The default canvas
is exactly 1280 × 720 with Stable rendering, Luminous material, one sample and
resolution scale 1. Explicit width/height overrides are recorded in every capture
and never concealed as a performance improvement.

There are twelve collection stills at simulation time 12 seconds, plus 0-, 30-
and 90-second views of Stillwater Observatory and Long Quiet Flight. Mineral
Cathedral adds 0-, 180- and 300-second views of its slow inward inspection. Each capture
starts afresh from its selected preset and advances the analytical camera/world
state to the requested time. Optional expedition routes are not started. The
stationary showcase must retain the same pose while producing different images;
the slow-flight showcase must show monotonically increasing logarithmic depth.
These sparse samples are a composition gallery, not a replacement for the denser
motion sequences and timing qualification.

A twenty-second capture repeats Mineral Cathedral at the same pose and time with
four spatial samples. The HTML presents the one/four-sample pair together and
each loadable profile retains its explicit sampling choice. This comparison
changes sampling cost, not the geometry, material or camera. The experimental
palette and orbit filters were rejected; they are not used to produce this pair.

Each PNG has a full, loadable profile and a JSON capture record. Profiles restore
paused at the exact recorded simulation time and pose. Open the evaluator, choose
IMPORT JSON, select the JSON file and press RESUME to continue. Macro baselines,
family identities, navigation state, quality settings and optional route authoring
settings remain in the profile.

The manifest records the checkout commit/tree, CI run identity when present,
SHA-256 hashes of every local runtime file and the forensic recovered artifact,
browser/device identity, quality, resolution, pixel statistics and per-image
hashes. Runtime hashes are checked again after capture. External HTTP(S) requests
are blocked and counted. Shader errors, context loss, constant images, changed
source or incomplete collections leave an incomplete manifest and fail the job;
no substitute image is generated.

The HTML is a self-contained local contact gallery referencing sibling PNG,
profile and metadata files. It loads no scripts, fonts, stylesheets or other
external resources. Captured software rendering remains separate from physical
TITAN RTX/Firefox performance and owner artistic acceptance.

Other development harnesses may share one already-launched browser:

```js
const { captureGallery } = require('./capture-gallery.js');
await captureGallery(browser, browserMetadata, { root, output });
```

The function creates and closes its own isolated context, preserving the caller's
browser. It returns the completed manifest. Keep the whole output directory
together when distributing the gallery.
