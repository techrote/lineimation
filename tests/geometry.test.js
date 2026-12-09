'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Geometry = require('../src/geometry.js');
const Reference = require('./geometry-reference.js');
const Explorer = require('../src/explorer-core.js');
const distance = (a, b) => Math.max(...Object.keys(a).map(k => Math.abs(a[k] - b[k])));
function finiteField(field) {
  for (const [key, value] of Object.entries(field)) assert.ok(Number.isFinite(value), key + ' finite');
  assert.ok(field.shape >= 0 && field.shape <= 1);
  assert.ok(field.energy >= 0 && field.energy <= 2);
  assert.ok(field.trap >= 0);
}

test('family IDs preserve the six original indices and declare geometric limits', () => {
  assert.equal(Geometry.FAMILIES.length, 10);
  assert.equal(new Set(Geometry.FAMILIES.map(f => f.id)).size, 10);
  for (const [index, entry] of Geometry.FAMILIES.entries()) {
    assert.equal(entry.index, index);
    assert.equal(entry.version, 1);
    assert.equal(Geometry.familyById(entry.id), entry);
    assert.ok(['bounded', 'log-periodic'].includes(entry.coordinatePolicy));
    assert.ok(entry.iterationCap >= 4 && entry.iterationCap <= 128);
  }
  assert.deepEqual(Geometry.FAMILIES.slice(0, 6).map(f => f.label), Explorer.FRACTAL_MODES.slice(0, 6));
  assert.equal(Geometry.familyById('unknown-v99'), null);
});

test('new family parameter domains agree with the instrument controls', () => {
  for (const [key, [min, max, fallback]] of Object.entries(Reference.DOMAINS)) {
    assert.equal(Explorer.PARAMETER_SPECS[key].min, min, key);
    assert.equal(Explorer.PARAMETER_SPECS[key].max, max, key);
    assert.ok(fallback >= min && fallback <= max);
  }
});

test('bounded navigation never wraps; unchanged reference is explicitly identified', () => {
  for (const mode of [0, 1, 2, 3, 4, 5, 7, 9]) {
    const a = Geometry.scaleInfo(mode, 0.99999, 2), b = Geometry.scaleInfo(mode, 1.00001, 2);
    assert.ok(Math.abs(a.worldPerScreen - b.worldPerScreen) < 0.0001);
    assert.equal(Geometry.scaleInfo(mode, 1e9, 2).renderLogZoom, 14);
    assert.equal(Geometry.scaleInfo(mode, -1e9, 2).renderLogZoom, -14);
    assert.equal(Geometry.scaleInfo(mode, 1e9, 2).depthLimited, true);
  }
  assert.equal(Geometry.scaleInfo(0, 1.1, 2, true).policy, 'legacy-modulo');
  assert.ok(Math.abs(Geometry.scaleInfo(0, 1.1, 2, true).renderLogZoom - 0.1) < 1e-12);
});

test('log charts reindex exactly and remain continuous at scale seams', () => {
  const points = [[0.72, 0.31], [-0.51, 0.73], [0.08, -0.35], [0, 0]];
  for (const mode of [6, 8]) for (const lacunarity of [1.15, 1.7, 2, 4.5]) {
    const period = Math.log2(lacunarity);
    for (const point of points) {
      const a = Reference.sample(mode, point, { lacunarity }, { logZoom: period * 0.37, time: 37 });
      const b = Reference.sample(mode, point, { lacunarity }, { logZoom: period * 7.37, time: 37 });
      assert.ok(distance(a, b) < 1e-9, mode + ' reindex ' + point);
      const epsilon = period * 1e-10;
      const left = Reference.sample(mode, point, { lacunarity }, { logZoom: period * 2 - epsilon, time: 37 });
      const right = Reference.sample(mode, point, { lacunarity }, { logZoom: period * 2 + epsilon, time: 37 });
      assert.ok(distance(left, right) < 0.001, mode + ' seam ' + point + ': ' + distance(left, right));
    }
    assert.equal(Geometry.scaleInfo(mode, 1e12, lacunarity).worldPerScreen, 2.2);
    assert.equal(Geometry.scaleInfo(mode, 1e12, lacunarity).depthLimited, false);
  }
});

test('angular seams and unresolved centers remain finite and continuous', () => {
  for (const mode of [6, 8]) for (const time of [0, 17, 10000]) {
    const p = { writheAmount: 0, internalRotation: 0 };
    const a = Reference.sample(mode, [-0.8, -1e-9], p, { time });
    const b = Reference.sample(mode, [-0.8, 1e-9], p, { time });
    assert.ok(distance(a, b) < 0.001, 'angular seam ' + mode);
    for (const point of [[0, 0], [1e-300, -1e-300], [1e-8, 0]]) finiteField(Reference.sample(mode, point, {}, { time }));
  }
});

test('vault harmonic organization changes continuously with Power and stays periodic', () => {
  const points = [[0.13, 0.47], [-0.72, 0.31], [0.19, -0.8], [-0.8, 0]];
  for (const power of [2, 3, 4, 5, 6, 7]) for (const point of points) {
    const a = Reference.sample(6, point, { power: power - 1e-6 }, { time: 37, logZoom: 0.37 });
    const b = Reference.sample(6, point, { power: power + 1e-6 }, { time: 37, logZoom: 0.37 });
    assert.ok(distance(a, b) < 0.0001, 'continuous integer-order handoff at Power ' + power);
  }
  for (const power of [1.2, 1.6, 2.4, 4.4, 6.5, 7, 12]) {
    const a = Reference.sample(6, [-0.8, -1e-9], { power }, { moving: false, logZoom: 0.37 });
    const b = Reference.sample(6, [-0.8, 1e-9], { power }, { moving: false, logZoom: 0.37 });
    assert.ok(distance(a, b) < 0.001, 'integer harmonic angular seam at Power ' + power);
    for (const lacunarity of [1.15, 2.7, 4.5]) {
      const period = Math.log2(lacunarity), params = { power, lacunarity };
      const a = Reference.sample(6, [0.37, -0.81], params, { time: 19, logZoom: 0.37 * period });
      const b = Reference.sample(6, [0.37, -0.81], params, { time: 19, logZoom: 7.37 * period });
      assert.ok(distance(a, b) < 1e-8, 'blended harmonics retain logarithmic period');
    }
  }
  let signalChange = 0, count = 0;
  for (let y = -8; y <= 8; y++) for (let x = -12; x <= 12; x++) {
    const point = [x * 0.13 + 0.003, y * 0.13 + 0.007];
    const a = Reference.sample(6, point, { power: 1.6 }, { moving: false });
    const b = Reference.sample(6, point, { power: 4.4 }, { moving: false });
    signalChange += Math.abs(a.smoothIter - b.smoothIter); count++;
  }
  // Before harmonic blending, Power changed the rib width but this entire
  // coffer/orbit signal was identical. It must now reorganize the recurrence.
  assert.ok(signalChange / count > 1, 'Power changes coffer organization, not only rib width');
});

test('static masks stay exactly fixed while the interiors really evolve', () => {
  for (const mode of [6, 7, 8, 9]) {
    let movingChange = 0, occupied = 0, unoccupied = 0;
    for (let y = -8; y <= 8; y++) for (let x = -12; x <= 12; x++) {
      const point = [x * 0.24, y * 0.24];
      const base = Reference.sample(mode, point, {}, { moving: false, time: 0 });
      assert.deepEqual(Reference.sample(mode, point, {}, { moving: false, time: 99999 }), base);
      occupied += base.shape > 0.5 ? 1 : 0;
      unoccupied += base.shape < 0.5 ? 1 : 0;
      movingChange += distance(Reference.sample(mode, point, {}, { time: 0 }), Reference.sample(mode, point, {}, { time: 15 }));
    }
    assert.ok(movingChange > 10, 'mode ' + mode + ' must evolve');
    assert.ok(occupied > 0 && unoccupied > 0, 'mode ' + mode + ' cannot be wholly empty or solid');
  }
});

test('vault, inversion and filament structures retain broad surfaces as well as open space', () => {
  // Regression for the first actual WebGL gallery: both charts were mostly
  // empty thin wires. This scalar coverage gate checks structure, not beauty
  // or the derivative-filtered rendered image, which remain browser gates.
  for (const mode of [6, 7, 8]) {
    const params = {
      fold: mode === 6 ? 1.45 : mode === 7 ? 0.65 : 0.7,
      lacunarity: mode === 6 ? 2.8 : 2.25,
      power: 2.4, iterations: mode === 7 ? 14 : 12,
      shapeThreshold: mode === 6 ? 0.38 : mode === 7 ? 0.26 : 0.34
    };
    let occupied = 0, open = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) {
      const point = [(x / 40 - 0.5) * 3.8, (y / 24 - 0.5) * 2.2];
      const field = Reference.sample(mode, point, params, { logZoom: 0.2, time: 12 });
      occupied += field.shape > 0.5;
      open += field.shape < 0.05;
    }
    assert.ok(occupied > 960 * 0.25 && occupied < 960 * 0.8, 'mode ' + mode + ' resolved structure coverage');
    assert.ok(open > 960 * 0.15, 'mode ' + mode + ' retains meaningful open space');
  }
});

test('phase reduction keeps slow evolution smooth in long histories and rejects nonfinite input', () => {
  const p = { internalRotation: 0.002, evolveSpeed: 0.005, sliceSpeed: -0.003, writheSpeed: 0.004 };
  const rates = [0.0002, 0.0005, -0.0003, 0.0004];
  for (const time of [0, 1e4, 1e7, 1e10]) {
    const a = Geometry.phaseInfo(p, time), b = Geometry.phaseInfo(p, time + 1 / 60);
    for (let i = 0; i < 4; i++) {
      const delta = Math.atan2(Math.sin(b[i] - a[i]), Math.cos(b[i] - a[i]));
      assert.ok(Math.abs(delta - rates[i] / 60) < 2e-9);
    }
  }
  for (const time of [NaN, Infinity, -Infinity, Number.MAX_VALUE, -Number.MAX_VALUE]) {
    for (const angle of Geometry.phaseInfo(p, time)) assert.ok(Number.isFinite(angle) && angle >= 0 && angle < Math.PI * 2);
  }
  for (const speed of [0, 1e-320, -1e-310, 1e-300]) {
    for (const angle of Geometry.phaseInfo({ internalRotation: speed }, Number.MAX_VALUE)) assert.ok(Number.isFinite(angle));
  }
  const out = new Float32Array(4), scaleOut = {};
  assert.equal(Geometry.phaseInfo(p, 5, out), out);
  assert.equal(Geometry.scaleInfo(6, 3, 2, scaleOut), scaleOut);
});

test('extreme controls and coordinates yield finite fields within bounded work', () => {
  const combinations = [0, 1].map(index => Object.fromEntries(Object.entries(Reference.DOMAINS).map(([k, d]) => [k, d[index]])));
  combinations.push(...[NaN, Infinity].map(v => Object.fromEntries(Object.keys(Reference.DOMAINS).map(k => [k, v]))));
  for (const mode of [6, 7, 8, 9]) for (const params of combinations) for (const point of [[0, 0], [0.3, -0.7], [1e6, -1e6], [NaN, Infinity]]) {
    finiteField(Reference.sample(mode, point, params, { time: 1e10, logZoom: 1e12 }));
  }
});

test('iteration limits cannot be exceeded by the shared expert slider', () => {
  for (const mode of [6, 7, 8, 9]) for (const point of [[0.19, 0.47], [-0.8, 0.7]]) {
    assert.deepEqual(Reference.sample(mode, point, { iterations: Geometry.FAMILIES[mode].iterationCap }), Reference.sample(mode, point, { iterations: 128 }));
  }
});

test('versioned reference fixtures retain their documented scalar results', () => {
  const fixtures = require('./fixtures/geometry-reference-v1.json');
  assert.equal(fixtures.version, 1);
  for (const item of fixtures.fixtures) {
    const actual = Reference.sample(item.mode, item.point, item.parameters, item.options);
    assert.ok(distance(actual, item.field) < 1e-10, 'fixture mode ' + item.mode + ' point ' + item.point);
  }
});
