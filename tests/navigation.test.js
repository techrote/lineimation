'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Explorer = require('../src/explorer-core.js');
const Navigation = require('../src/navigation.js');

function close(a, b, tolerance = 1e-10, label = '') {
  assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} versus ${b}; difference ${Math.abs(a - b)}`);
}
function poseClose(a, b, tolerance = 1e-10) {
  for (const key of ['x', 'y', 'logZoom']) close(a[key], b[key], tolerance, key);
}
function motionClose(a, b, tolerance = 1e-8) {
  for (let axis = 0; axis < 3; axis += 1) for (let derivative = 0; derivative < 4; derivative += 1) {
    close(a[axis][derivative], b[axis][derivative], tolerance, `${axis} derivative ${derivative}`);
  }
}
function runTo(rig, duration, deltas) {
  let elapsed = 0, index = 0;
  while (elapsed < duration) {
    const dt = Math.min(deltas[index++ % deltas.length], duration - elapsed);
    rig.advance(dt); elapsed += dt;
  }
}
function finiteTree(value) {
  if (typeof value === 'number') assert.equal(Number.isFinite(value), true);
  else if (value && typeof value === 'object') Object.values(value).forEach(finiteTree);
}

test('analytic targets retain all seven original camera paths', () => {
  for (let preset = 0; preset < Explorer.PRESETS.length; preset += 1) {
    const state = new Explorer.ExplorerState(preset);
    for (let mode = 0; mode < 7; mode += 1) {
      state.cameraMode = mode;
      for (const time of [0, 0.001, 1, 27.19, 600, 10000]) {
        const manual = { x: 0.1, y: -0.3, zoom: 4.56 };
        poseClose(Navigation.targetSample(state, time, manual), Explorer.cameraSample(state, time, manual), 2e-11);
      }
    }
  }
});

test('automatic motion at matched time is independent of render cadence', () => {
  for (let mode = 0; mode < 7; mode += 1) {
    const state = new Explorer.ExplorerState(5); state.cameraMode = mode;
    const direct = new Navigation.CameraRig(state); direct.advance(123.456);
    for (const cadence of [[1 / 30], [1 / 60], [1 / 144], [0.009, 0.074, 0.013, 0.2, 0.031]]) {
      const sampled = new Navigation.CameraRig(state); runTo(sampled, 123.456, cadence);
      poseClose(sampled.pose(), direct.pose(), 2e-10);
      close(sampled.simTime, direct.simTime, 2e-10);
      close(sampled.cameraTime, direct.cameraTime, 2e-10);
    }
  }
});

test('camera smoothing remains meaningful without frame-dependent lag', () => {
  const state = new Explorer.ExplorerState(1); state.params.zoomRate = 1; state.params.cameraLag = 0.2;
  const slow = new Navigation.CameraRig(state);
  state.params.cameraLag = 20;
  const quick = new Navigation.CameraRig(state);
  slow.advance(0.5); quick.advance(0.5);
  assert.ok(quick.pose().logZoom > slow.pose().logZoom + 0.2);
  slow.advance(1000); quick.advance(1000);
  close(quick.pose().logZoom - slow.pose().logZoom, 1 / 0.2 - 1 / 20, 1e-9);
});

test('mode and parameter changes preserve position through jerk', () => {
  const state = new Explorer.ExplorerState(5), rig = new Navigation.CameraRig(state);
  rig.advance(11.314); const before = rig.motion();
  state.cameraMode = 4; state.params.cameraLag = 0.4; state.params.orbitRadius = 0.9;
  state.params.orbitSpeed = -2; state.params.zoomRate = -1; state.params.centerX = 1.2;
  rig.reconfigure(state); motionClose(rig.motion(), before, 2e-9);
  const start = rig.pose(); rig.advance(1e-5);
  assert.ok(Math.abs(rig.pose().x - start.x) < 0.001); finiteTree(rig.snapshot());
});

test('slow motion has no fixed-step plateaus or alternating displacement', () => {
  const state = new Explorer.ExplorerState(1); state.cameraMode = 0; state.params.zoomRate = 0.0001;
  const rig = new Navigation.CameraRig(state); rig.advance(20);
  let previous = rig.pose().logZoom;
  for (let frame = 0; frame < 2400; frame += 1) {
    rig.advance(1 / 120); const current = rig.pose().logZoom;
    assert.ok(current > previous, 'every 120 Hz sample moves at a genuinely slow speed');
    close(current - previous, 0.0001 / 120, 2e-14); previous = current;
  }
});

test('long logarithmic histories remain finite, signed, and locally continuous', () => {
  const state = new Explorer.ExplorerState(1); state.params.zoomRate = 0.75;
  const inward = new Navigation.CameraRig(state); inward.advance(1e9);
  assert.ok(inward.pose().logZoom > 700000000); const before = inward.pose();
  for (let i = 0; i < 120; i += 1) inward.advance(1 / 120);
  close(inward.pose().logZoom - before.logZoom, 0.75, 2e-7);
  state.cameraMode = 1;
  const outward = new Navigation.CameraRig(state); outward.advance(1e9);
  assert.ok(outward.pose().logZoom < -700000000);
  finiteTree(inward.snapshot()); finiteTree(outward.snapshot());
});

test('global pause is exact and explicit step advances only the requested interval', () => {
  const rig = new Navigation.CameraRig(new Explorer.ExplorerState(3)); rig.advance(3.1); rig.setPaused(true);
  const pose = rig.pose(), snapshot = rig.snapshot();
  rig.advance(1000); assert.deepEqual(rig.snapshot(), snapshot); assert.deepEqual(rig.pose(), pose);
  rig.step(); close(rig.simTime - snapshot.simTime, 1 / 60, 1e-15);
  close(rig.cameraTime - snapshot.cameraTime, 1 / 60, 1e-15); assert.equal(rig.paused, true);
  const continued = new Navigation.CameraRig(); continued.restore(snapshot);
  continued.setPaused(false); continued.advance(1 / 60); poseClose(rig.pose(), continued.pose());
});

test('camera lock freezes the camera clock while world evolution continues', () => {
  const rig = new Navigation.CameraRig(new Explorer.ExplorerState(5)); rig.advance(7.9);
  const pose = rig.pose(), cameraTime = rig.cameraTime, worldTime = rig.simTime;
  rig.setLocked(true); rig.advance(3600);
  assert.deepEqual(rig.pose(), pose); assert.equal(rig.cameraTime, cameraTime); close(rig.simTime, worldTime + 3600);
  rig.setLocked(false); poseClose(rig.pose(), pose, 1e-12);
  motionClose(rig.motion(), [[pose.x, 0, 0, 0], [pose.y, 0, 0, 0], [pose.logZoom, 0, 0, 0]], 1e-8);
  rig.advance(1 / 60);
  assert.ok(Math.abs(rig.pose().logZoom - pose.logZoom) < 0.001, 'unlock eases from rest without a one-hour catch-up');
});

test('manual steering remains exact while paused or locked and respects rendered scale', () => {
  const rig = new Navigation.CameraRig(new Explorer.ExplorerState(1)); rig.setLocked(true); rig.setPaused(true);
  const before = rig.pose(); rig.panPixels(25, -10, 1000, 2.2); rig.zoom(0.125);
  close(rig.pose().x, before.x - 0.055); close(rig.pose().y, before.y - 0.022);
  close(rig.pose().logZoom, before.logZoom + 0.125); const middle = rig.pose();
  rig.panPixels(25, -10, 1000, 2.2 / 1024);
  close(rig.pose().x - middle.x, -0.055 / 1024); close(rig.pose().y - middle.y, -0.022 / 1024);
  rig.recenter(); poseClose(rig.pose(), before);
});

test('snapshot restores exact filtered pose and subsequent trajectory', () => {
  const state = new Explorer.ExplorerState(3), original = new Navigation.CameraRig(state); original.advance(7.2);
  state.params.zoomRate = -0.4; state.params.cameraLag = 0.7; original.reconfigure(state); original.advance(0.23);
  original.panPixels(-23, 15, 700, 2.2 / 4); original.zoom(-0.05);
  const restored = new Navigation.CameraRig(); restored.restore(JSON.parse(JSON.stringify(original.snapshot())), state);
  poseClose(restored.pose(), original.pose(), 1e-14); motionClose(restored.motion(), original.motion(), 1e-12);
  for (const dt of [1 / 60, 0.23, 0.05, 10]) {
    original.advance(dt); restored.advance(dt); poseClose(restored.pose(), original.pose(), 1e-13);
  }
});

test('legacy version-one save preserves saved smooth pose, offsets, time and lock', () => {
  const state = new Explorer.ExplorerState(2);
  const payload = { version: 1, explorer: state.snapshot(), simTime: 123.4,
    camera: { x: 0.87, y: -0.23, logZoom: -43.71 }, manual: { x: 0.11, y: 0.02, zoom: 0.7 },
    cameraLocked: true, paused: false };
  const rig = new Navigation.CameraRig(); rig.restoreLegacy(payload, state);
  poseClose(rig.pose(), payload.camera, 1e-12); assert.deepEqual(rig.manual, payload.manual);
  assert.equal(rig.simTime, payload.simTime); assert.equal(rig.locked, true);
  rig.advance(100); poseClose(rig.pose(), payload.camera, 1e-12);
});

test('invalid controls and nonfinite inputs do not poison coordinates', () => {
  const rig = new Navigation.CameraRig({ cameraMode: NaN, params: {
    cameraLag: Infinity, zoomRate: NaN, orbitRadius: -Infinity, centerX: 'broken'
  } }, { simTime: Infinity, manual: { x: Infinity, y: NaN, zoom: 'broken' }, pose: { x: NaN } });
  for (const value of [NaN, Infinity, -Infinity, 'no']) {
    rig.advance(value); rig.zoom(value); rig.panPixels(value, value, value, value);
  }
  rig.advance(-1); finiteTree(rig.snapshot()); poseClose(rig.pose(), Navigation.targetSample({}, 0));
  rig.reconfigure({ cameraMode: 99999, params: { zoomRate: 1e100, cameraLag: -1e100 } }); rig.advance(1e100);
  finiteTree(rig.snapshot());
});

test('unsupported saved versions and unknown expedition identifiers fail atomically', () => {
  const rig = new Navigation.CameraRig(new Explorer.ExplorerState(5)); rig.advance(3); const before = rig.snapshot();
  assert.throws(() => rig.restore({ version: 999 }), /version/); assert.deepEqual(rig.snapshot(), before);
  const stale = JSON.parse(JSON.stringify(before)); stale.expedition.id = 'removed-future-path';
  assert.throws(() => rig.restore(stale), /identifier/); assert.deepEqual(rig.snapshot(), before);
});

test('FrameClock accepts slow render cadence without clipping simulation time', () => {
  const clock = new Navigation.FrameClock(); assert.equal(clock.tick(100).dt, 0);
  close(clock.tick(350).dt, 0.25); close(clock.tick(1350).dt, 1); assert.equal(clock.discontinuities, 0);
});

test('FrameClock drops hidden-tab time, backward clocks and suspension gaps', () => {
  const clock = new Navigation.FrameClock(); clock.tick(0);
  assert.equal(clock.tick(3600000).dt, 0); assert.equal(clock.discontinuities, 1);
  close(clock.tick(3600016).dt, 0.016); assert.equal(clock.tick(3601000, { hidden: true }).dt, 0);
  assert.equal(clock.tick(7200000).dt, 0); close(clock.tick(7200016).dt, 0.016);
  assert.equal(clock.tick(10).dt, 0); assert.equal(clock.tick(NaN).dt, 0);
  assert.equal(clock.tick(10000).dt, 0); assert.equal(clock.tick(10000).dt, 0, 'duplicate timestamps do not invent motion');
});

test('authored expeditions begin and finish smoothly and never cycle presets', () => {
  for (const item of Navigation.EXPEDITIONS) {
    const timeline = new Navigation.ExpeditionTimeline(item.id); assert.equal(timeline.status, 'idle'); timeline.start(item.id);
    motionClose(timeline.sampleMotion(0), [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 1e-12);
    const end = timeline.sampleMotion(item.duration);
    for (const axis of end) for (let d = 1; d < 4; d += 1) close(axis[d], 0, 1e-14);
    timeline.advance(item.duration + 60); assert.equal(timeline.status, 'complete');
    const final = timeline.snapshot(); timeline.advance(3600); assert.deepEqual(timeline.snapshot(), final);
    assert.equal(timeline.id, item.id); finiteTree(end);
  }
});

test('tidal return is a continuous return path with identical endpoints', () => {
  const route = new Navigation.ExpeditionTimeline('tidal-return-v1');
  poseClose(route.sample(0), route.sample(route.duration), 1e-14); assert.ok(route.sample(route.duration / 2).logZoom > 11.9);
  let last = route.sample(0);
  for (let t = 1; t <= route.duration; t += 1) {
    const sample = route.sample(t); assert.ok(Math.abs(sample.logZoom - last.logZoom) < 0.3); last = sample;
  }
});

test('expedition start, stop and edits preserve pose through jerk', () => {
  const rig = new Navigation.CameraRig(new Explorer.ExplorerState(5)); rig.advance(12); let before = rig.motion();
  rig.startExpedition('ribbon-survey-v1'); motionClose(rig.motion(), before, 1e-9); rig.advance(50);
  before = rig.motion(); const worldBefore = rig.simTime;
  rig.configureExpedition({ duration: 600, intensity: 0.2 }); motionClose(rig.motion(), before, 1e-9);
  assert.equal(rig.simTime, worldBefore); rig.advance(20); before = rig.motion(); rig.stopExpedition();
  motionClose(rig.motion(), before, 1e-8); assert.equal(rig.expedition.status, 'stopped');
  rig.advance(1 / 60); finiteTree(rig.snapshot());
});

test('expedition cadence, lock, seek and complete save state are deterministic', () => {
  const state = new Explorer.ExplorerState(1), direct = new Navigation.CameraRig(state), sampled = new Navigation.CameraRig(state);
  direct.startExpedition('slow-observatory-v1', { duration: 90, intensity: 0.7 });
  sampled.startExpedition('slow-observatory-v1', { duration: 90, intensity: 0.7 });
  direct.advance(45); runTo(sampled, 45, [0.01, 0.09, 1 / 60]); poseClose(sampled.pose(), direct.pose(), 1e-11);
  direct.setLocked(true); const elapsed = direct.expedition.elapsed, pose = direct.pose(); direct.advance(300);
  assert.equal(direct.expedition.elapsed, elapsed); assert.deepEqual(direct.pose(), pose);
  const restored = new Navigation.CameraRig(); restored.restore(JSON.parse(JSON.stringify(direct.snapshot())), state);
  assert.deepEqual(restored.pose(), direct.pose()); direct.setLocked(false); restored.setLocked(false);
  direct.advance(0.01); restored.advance(0.01); poseClose(direct.pose(), restored.pose(), 1e-12);
  const world = direct.simTime; direct.seekExpedition(90); assert.equal(direct.simTime, world);
  assert.equal(direct.expedition.status, 'complete');
});

test('expedition analytic derivatives agree with independent finite differences', () => {
  const route = new Navigation.ExpeditionTimeline('vault-descent-v1', { duration: 30 }), t = 11.7, h = 0.001;
  const minus = route.sampleMotion(t - h), at = route.sampleMotion(t), plus = route.sampleMotion(t + h);
  for (let axis = 0; axis < 3; axis += 1) {
    close((plus[axis][0] - minus[axis][0]) / (2 * h), at[axis][1], 2e-7);
    close((plus[axis][1] - minus[axis][1]) / (2 * h), at[axis][2], 2e-7);
    close((plus[axis][2] - minus[axis][2]) / (2 * h), at[axis][3], 2e-7);
  }
});
