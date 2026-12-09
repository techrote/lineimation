'use strict';

// Pure numerical witness generation. This is not a rendered-frame benchmark.
function buildEvidence(Navigation, Explorer, source = {}) {
  const cameraState = new Explorer.ExplorerState(5);
  const cameraParameters = Object.fromEntries(Object.keys(Navigation.CAMERA_LIMITS).map(key => [key, cameraState.params[key]]));
  const sampleTimes = [0, 1 / 120, 0.1, 1, 10, 60, 600, 3600, 14400];
  const trajectories = [];
  for (let mode = 0; mode < 7; mode += 1) {
    cameraState.cameraMode = mode;
    const samples = sampleTimes.map(time => {
      const rig = new Navigation.CameraRig(cameraState); rig.advance(time);
      return { seconds: time, pose: rig.pose(), derivatives: rig.motion().map(row => row.slice(1)) };
    });
    trajectories.push({ mode, name: Explorer.CAMERA_MODES[mode], samples });
  }
  const cadences = [[1 / 30], [1 / 60], [1 / 144], [0.009, 0.074, 0.013, 0.2, 0.031]];
  const cadenceComparison = [];
  for (let mode = 0; mode < 7; mode += 1) {
    cameraState.cameraMode = mode;
    const direct = new Navigation.CameraRig(cameraState); direct.advance(123.456);
    const reference = direct.pose();
    for (const cadence of cadences) {
      const rig = new Navigation.CameraRig(cameraState);
      let time = 0, frame = 0;
      while (time < 123.456) {
        const dt = Math.min(cadence[frame++ % cadence.length], 123.456 - time);
        rig.advance(dt); time += dt;
      }
      const pose = rig.pose();
      cadenceComparison.push({ mode, cadenceSeconds: cadence,
        maximumCoordinateError: Math.max(...Object.keys(reference).map(key => Math.abs(reference[key] - pose[key]))) });
    }
  }
  const slowState = new Explorer.ExplorerState(1);
  slowState.params.zoomRate = 0.0001;
  const slow = new Navigation.CameraRig(slowState); slow.advance(20);
  let last = slow.pose().logZoom, min = Infinity, max = -Infinity, plateaus = 0;
  for (let i = 0; i < 2400; i += 1) {
    slow.advance(1 / 120); const next = slow.pose().logZoom, delta = next - last;
    min = Math.min(min, delta); max = Math.max(max, delta); if (delta <= 0) plateaus += 1;
    last = next;
  }
  const longState = new Explorer.ExplorerState(1); longState.params.zoomRate = 0.75;
  const longRig = new Navigation.CameraRig(longState); longRig.advance(1e9);
  const longStart = longRig.pose();
  for (let i = 0; i < 120; i += 1) longRig.advance(1 / 120);
  const routes = Navigation.EXPEDITIONS.map(item => {
    const timeline = new Navigation.ExpeditionTimeline(item.id);
    const maxDerivative = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let frame = 0; frame <= 2400; frame += 1) {
      const motion = timeline.sampleMotion(item.duration * frame / 2400);
      for (let axis = 0; axis < 3; axis += 1) for (let derivative = 1; derivative < 4; derivative += 1) {
        maxDerivative[axis][derivative - 1] = Math.max(maxDerivative[axis][derivative - 1], Math.abs(motion[axis][derivative]));
      }
    }
    return { id: item.id, name: item.name, durationSeconds: item.duration, intensity: 1,
      samples: Array.from({ length: 13 }, (_, i) => ({ seconds: i * item.duration / 12,
        poseOffset: timeline.sample(i * item.duration / 12) })),
      sampledMaxAbsDerivatives: { x: maxDerivative[0], y: maxDerivative[1], logZoom: maxDerivative[2] },
      derivativeOrder: ['velocity', 'acceleration', 'jerk'] };
  });
  const legacyState = new Explorer.ExplorerState(2);
  const legacy = { version: 1, savedAt: 'deterministic migration fixture', explorer: legacyState.snapshot(),
    manual: { x: 0.11, y: 0.02, zoom: 0.7 }, simTime: 123.4,
    cameraLocked: true, camera: { x: 0.87, y: -0.23, logZoom: -43.71 }, paused: false,
    texture: { kind: 'custom', recoveredScene: 17 } };
  return { schema: 'lineimation.navigation-trajectories.v1', source,
    evidenceKind: 'Pure JavaScript numerical trajectories. No GPU, browser rendering or physical performance claim.',
    cameraParameters, trajectories, cadenceComparison,
    slowFlight: { rateOctavesPerSecond: 0.0001, sampledHz: 120, samples: 2400, minStep: min, maxStep: max, plateaus },
    longHistory: { initialSeconds: 1e9, initialPose: longStart, additionalSeconds: 1,
      finalPose: longRig.pose(), measuredZoomDelta: longRig.pose().logZoom - longStart.logZoom, expectedZoomDelta: 0.75 },
    routes, legacySaveFixture: legacy };
}

if (typeof module === 'object' && module.exports) {
  module.exports = { buildEvidence };
  if (require.main === module) {
    const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
    const Navigation = require('../src/navigation.js'), Explorer = require('../src/explorer-core.js');
    const content = fs.readFileSync(path.join(__dirname, '../src/navigation.js'));
    const source = { sha256: crypto.createHash('sha256').update(content).digest('hex'),
      gitBlobSha: crypto.createHash('sha1').update(Buffer.from('blob ' + content.length + '\0')).update(content).digest('hex'),
      runtime: 'Node ' + process.version };
    process.stdout.write(JSON.stringify(buildEvidence(Navigation, Explorer, source), null, 2) + '\n');
  }
}
