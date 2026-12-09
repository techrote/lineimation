(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LineimationGeometry = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FAMILIES = Object.freeze([
    family(0, 'recursive-bloom-v1', 'Recursive bloom field', 'bounded', 72, 'Finite fold field. Continuous bounded depth; original modulo traversal remains in Reference.'),
    family(1, 'julia-flow-v1', 'Julia flow', 'bounded', 128, 'Finite-precision complex recurrence with parameter motion; not arbitrary-precision deep zoom.'),
    family(2, 'mandelbrot-orbit-v1', 'Mandelbrot orbit', 'bounded', 128, 'Finite-precision recurrence. The depth cap is a guard, not a guarantee that every pixel remains distinct.'),
    family(3, 'tricorn-v1', 'Tricorn', 'bounded', 128, 'Conjugated finite-precision escape recurrence.'),
    family(4, 'burning-ship-v1', 'Burning ship', 'bounded', 128, 'Absolute-value escape recurrence with finite precision and bounded useful depth.'),
    family(5, 'folded-lattice-v1', 'Folded lattice IFS', 'bounded', 72, 'Finite iterated fold lattice with continuous bounded depth.'),
    family(6, 'recursive-vault-v1', 'Recursive vault', 'log-periodic', 12, 'A planar architectural chart repeating exactly at the selected recursive scale. No whole-frame fade or coordinate reset.'),
    family(7, 'inversion-foam-v1', 'Inversion foam', 'bounded', 14, 'Planar tiled circle inversion with nested round pores. Bounded finite-precision navigation; not a volume.'),
    family(8, 'filament-atlas-v1', 'Filament atlas', 'log-periodic', 12, 'Coupled harmonic ridges on a periodic logarithmic chart. Infinite scale travel revisits a mathematically periodic structure.'),
    family(9, 'crystal-fold-v1', 'Crystal fold', 'bounded', 24, 'Planar Mandelbox-style box/sphere-fold distance estimator. The distance is a rendering approximation, not an exact 3D surface.')
  ]);
  const TAU = Math.PI * 2;
  const LOG_DEPTH_LIMIT = 14;
  function family(index, id, label, coordinatePolicy, iterationCap, scaleNotes) {
    return Object.freeze({ index, id, label, coordinatePolicy, iterationCap, scaleNotes, version: 1 });
  }
  function finite(value, fallback = 0) { const n = Number(value); return Number.isFinite(n) ? n : fallback; }
  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
  function positiveMod(value, modulus) {
    const remainder = value % modulus;
    return remainder < 0 ? remainder + modulus : remainder === 0 ? 0 : remainder;
  }
  function familyById(id) { return FAMILIES.find(entry => entry.id === id) || null; }

  function scaleInfo(mode, logZoom, lacunarity = 2, reference = false, output) {
    if (reference && typeof reference === 'object') { output = reference; reference = false; }
    const index = clamp(Math.trunc(finite(mode)), 0, FAMILIES.length - 1);
    const depth = finite(logZoom);
    const ratio = clamp(finite(lacunarity, 2), 1.15, 4.5);
    const chart = FAMILIES[index].coordinatePolicy === 'log-periodic';
    const legacyRepeat = reference && (index === 0 || index === 5);
    const period = chart ? Math.log2(ratio) : legacyRepeat ? Math.max(0.22, Math.log2(Math.max(1.16, ratio))) : null;
    const limit = reference ? 22 : LOG_DEPTH_LIMIT;
    const renderLogZoom = chart || legacyRepeat ? positiveMod(depth, period) : clamp(depth, -limit, limit);
    const result = Object.assign(output || {}, {
      policy: chart ? 'log-periodic' : legacyRepeat ? 'legacy-modulo' : 'bounded',
      renderLogZoom, worldPerScreen: chart ? 2.2 : 2.2 * Math.pow(2, -renderLogZoom),
      period, depthLimited: !chart && !legacyRepeat && renderLogZoom !== depth,
      depthLimit: chart || legacyRepeat ? null : limit
    });
    return output ? result : Object.freeze(result);
  }

  // Independent double-precision phase reduction; GLSL only uses integer
  // harmonics of each angle. This never resets an unrelated evolution clock.
  function boundedPhase(time, speed) {
    if (!speed) return 0;
    const period = TAU / Math.abs(speed);
    return positiveMod((Number.isFinite(period) ? positiveMod(time, period) : time) * speed, TAU);
  }
  function phaseInfo(params, time, output) {
    const p = params || {}, t = finite(time), result = output || new Array(4);
    result[0] = boundedPhase(t, clamp(finite(p.internalRotation), -5, 5) * 0.1);
    result[1] = boundedPhase(t, clamp(finite(p.evolveSpeed), 0, 4) * 0.1);
    result[2] = boundedPhase(t, clamp(finite(p.sliceSpeed), -4, 4) * 0.1);
    result[3] = boundedPhase(t, clamp(finite(p.writheSpeed), 0, 5) * 0.1);
    return output ? result : Object.freeze(result);
  }

  const EXTRA_GLSL = `
// Geometry v1: all additions are planar fields, never implicit 3D claims.
uniform vec4 uGeometryPhases;

vec2 expeditionCoordinates(vec2 uv, vec2 center, float logZoom, int mode) {
  if (mode == 6 || mode == 8) return center + uv * 2.2;
  return center + uv * (2.2 * exp2(-clamp(logZoom, -14.0, 14.0)));
}

vec2 expeditionDomain(vec2 p, float moving) {
  if (moving < 0.5) return p;
  vec4 phase = uGeometryPhases;
  p = rot(phase.x + 0.12 * sin(phase.y)) * p;
  float s = max(0.1, uWritheScale);
  p += 0.075 * uWritheAmount * vec2(
    sin(p.y * s + phase.w + 0.3 * sin(p.x * s * 0.5)),
    sin(p.x * s - phase.w + 0.3 * cos(p.y * s * 0.5))
  );
  p *= 1.0 + 0.045 * uBreathe * sin(phase.y);
  return p;
}

float expeditionMask(float score) {
  float width = max(uSilhouetteSoftness, 0.5 * fwidth(score));
  return smoothstep(uShapeThreshold - width, uShapeThreshold + width, score);
}

float expeditionRidge(float distance, float width) {
  float aa = fwidth(distance);
  float spread = sqrt(width * width + aa * aa * 0.25);
  return (width / spread) * exp(-distance * distance / max(0.000001, spread * spread));
}

// Every depth-dependent expression is periodic. Reducing the camera by one
// log2(lacunarity) period leaves geometry unchanged rather than hiding a reset.
vec3 expeditionChart(vec2 p, float moving, float architecture) {
  vec2 q = expeditionDomain(p * uFractalScale, moving);
  float radial = mix(length(q), max(abs(q.x), abs(q.y)) * 1.18,
                     architecture * clamp(uFold * 0.32, 0.0, 0.8));
  float pixel = max(1e-7, 2.2 * uFractalScale / max(2.0, uResolution.y));
  float period = log2(max(1.15, uLacunarity));
  // Soft radial regularization and footprint averaging, never a hard disc.
  float radius = sqrt(radial * radial + pixel * pixel * 0.25);
  float angle = atan(q.y, abs(q.x) + abs(q.y) < 1e-30 ? 1e-30 : q.x);
  float depth = (log2(radius) - uLogZoom) / period;
  float resolved = radial * radial / (radial * radial + pow(pixel / period, 2.0));
  return vec3(angle, TAU * depth, resolved);
}

Field recursiveVault(vec2 p, float moving) {
  vec3 chart = expeditionChart(p, moving, 1.0);
  vec4 ph = uGeometryPhases * moving;
  float angle = chart.x, depth = chart.y;
  float angular = angle + 0.14 * uParameterOrbit * sin(depth + ph.z);
  // Blend only integer angular harmonics. A fractional harmonic would open
  // the atan branch cut; smoothstep gives C1 handoffs as Power crosses orders.
  float order = clamp(uPower + 2.0, 3.0, 9.0);
  float lowerOrder = floor(order);
  float harmonicBlend = smoothstep(0.0, 1.0, fract(order));
  vec2 angularBands = mix(
    vec2(sin(lowerOrder * angular), cos(2.0 * lowerOrder * angular)),
    vec2(sin((lowerOrder + 1.0) * angular), cos(2.0 * (lowerOrder + 1.0) * angular)),
    harmonicBlend);
  float ribs = min(abs(angularBands.x), abs(sin(depth * 0.5)));
  float rib = expeditionRidge(ribs, 0.035 + 0.008 * uPower);
  // A broad structural body and a narrow bevel share the same boundary
  // coordinate. Their combination keeps resolved surfaces between the veins.
  float buttress = expeditionRidge(ribs, 0.22 + 0.014 * uPower);
  vec2 q = vec2(angularBands.y, cos(depth));
  float tracery = 0.0, coffers = 0.0, weight = 0.48, orbit = 0.0;
  int count = min(uIterations, 12);
  for (int i = 0; i < 12; ++i) {
    if (i >= count) break;
    float fi = float(i);
    q = abs(q) - vec2(0.48 + 0.035 * sin(ph.y + fi), 0.43);
    q = rot(0.31 + uFold * 0.17 + 0.045 * sin(ph.z + fi)) * q;
    q = abs(fract(q * (2.0 + 0.12 * uParameterOrbit * sin(ph.y)) + 0.5) - 0.5) * 2.0;
    float bevel = abs(max(q.x, q.y) - 0.56);
    tracery += weight * expeditionRidge(bevel, 0.055);
    coffers += weight * expeditionRidge(bevel, 0.17 + 0.018 * uFold);
    vec2 footprint = fwidth(q);
    float resolved = 1.0 / (1.0 + dot(footprint, footprint) * 4.0);
    orbit += weight * mix(1.0, q.x + q.y, resolved);
    weight *= 0.48;
  }
  float score = clamp(0.7 * buttress + 0.72 * coffers + 0.12 * tracery, 0.0, 1.0);
  float energy = 0.1 + 0.38 * coffers + 0.3 * buttress + 0.3 * tracery + 0.14 * rib;
  float signal = 10.0 + 5.0 * cos(depth) + 5.0 * orbit + 5.0 * coffers + 3.0 * angularBands.y;
  score = mix(0.4, score, chart.z);
  energy = mix(0.3, energy, chart.z);
  signal = mix(15.0, signal, chart.z);
  return Field(expeditionMask(score), signal, 1.0 - score, energy);
}

Field inversionFoam(vec2 p, float moving) {
  vec2 q = expeditionDomain(p * uFractalScale, moving);
  vec4 ph = uGeometryPhases * moving;
  float trap = 1.0, pore = 0.0, walls = 0.0, detail = 0.0, weight = 1.0;
  int count = min(uIterations, 14);
  for (int i = 0; i < 14; ++i) {
    if (i >= count) break;
    float fi = float(i);
    // Reflection makes the tiled cell boundary continuous before inversion.
    q = abs(fract(q * 0.5 + 0.5) * 2.0 - 1.0);
    q = rot(0.22 * uFold + 0.045 * sin(ph.z + fi)) * q;
    float radius = length(q);
    float circle = abs(radius - (0.54 + 0.025 * sin(ph.y + fi)));
    float shell = expeditionRidge(circle, 0.035 + 0.004 * uPower);
    pore += weight * shell;
    // Nested inversions need resolved cell bodies as well as thin shell traps.
    // The broader wall uses the same recurrence, so detail stays attached to it.
    walls += weight * expeditionRidge(circle, 0.13 + 0.009 * uPower);
    float footprint = fwidth(radius);
    detail += weight * mix(0.7, radius, 1.0 / (1.0 + footprint * footprint * 4.0));
    trap = min(trap, circle);
    float k = (1.0 + uFold * 0.09) / max(dot(q, q), 0.07);
    q = q * k - vec2(0.22 + 0.045 * uParameterOrbit * sin(ph.y), 0.17);
    weight *= 0.6;
  }
  float score = clamp(walls * 0.76 + pore * 0.16, 0.0, 1.0);
  return Field(expeditionMask(score), detail * 8.0 + pore * 6.0 + walls * 3.0,
               trap, 0.1 + walls * 0.35 + pore * 0.25);
}

Field filamentAtlas(vec2 p, float moving) {
  vec3 chart = expeditionChart(p, moving, 0.0);
  vec4 ph = uGeometryPhases * moving;
  float angle = chart.x, depth = chart.y;
  vec2 q = vec2(sin(3.0 * angle + 0.65 * sin(depth + ph.z)),
                cos(depth + 0.65 * sin(2.0 * angle - ph.y)));
  float strands = 0.0, membrane = 0.0, envelope = 0.0, weight = 0.58, trap = 1.0;
  int count = min(uIterations, 12);
  for (int i = 0; i < 12; ++i) {
    if (i >= count) break;
    float fi = float(i);
    q = rot(0.61 + uFold * 0.11) * q;
    q = q * (1.35 + uFold * 0.07) + 0.28 * vec2(
      sin(q.y * 2.1 + ph.y + fi), sin(q.x * 2.3 - ph.z - fi * 0.7));
    float ridge = abs(sin(q.x * (1.1 + uPower * 0.16)) + 0.58 * sin(q.y * 2.2));
    strands += weight * expeditionRidge(ridge, 0.075 + 0.01 * uParameterOrbit);
    membrane += weight * expeditionRidge(ridge, 0.28 + 0.025 * uFold);
    float footprint = fwidth(q.x + q.y);
    envelope += weight * cos(q.x + q.y) * exp(-0.5 * footprint * footprint);
    trap = min(trap, ridge);
    weight *= 0.62;
  }
  float score = clamp(membrane * 1.02 + strands * 0.35, 0.0, 1.0);
  float signal = 13.0 + 7.0 * envelope + 4.5 * membrane + 3.0 * sin(depth + 2.0 * angle);
  float energy = 0.08 + 0.52 * membrane + 0.42 * strands;
  score = mix(0.38, score, chart.z);
  signal = mix(17.0, signal, chart.z);
  energy = mix(0.3, energy, chart.z);
  return Field(expeditionMask(score), signal, trap, energy);
}

Field crystalFold(vec2 p, float moving) {
  vec2 original = expeditionDomain(p * uFractalScale, moving), q = original;
  vec4 ph = uGeometryPhases * moving;
  float derivative = 1.0, scale = -1.42 - uFold * 0.24;
  float trap = 1.0, orbit = 0.0, weight = 0.5;
  int count = min(uIterations, 24);
  for (int i = 0; i < 24; ++i) {
    if (i >= count) break;
    float fi = float(i);
    float box = 0.78 + 0.04 * sin(ph.y + fi * 0.5);
    q = clamp(q, -box, box) * 2.0 - q;
    q = rot(0.04 * uParameterOrbit * sin(ph.z + fi)) * q;
    float sphere = clamp(0.68 / max(dot(q, q), 0.12), 1.0, 4.0);
    q *= sphere;
    derivative *= sphere;
    q = q * scale + original;
    derivative = derivative * abs(scale) + 1.0;
    trap = min(trap, min(abs(q.x), abs(q.y)) / (1.0 + fi * 0.15));
    orbit += weight * exp(-abs(length(q) - 1.4) * 2.0);
    weight *= 0.76;
  }
  float distance = length(q) / max(derivative, 1.0);
  float score = exp(-distance * (5.0 + uPower));
  float facetPhase = log2(1.0 + derivative) * 1.8;
  float footprint = fwidth(facetPhase);
  float facets = 0.5 + 0.5 * cos(facetPhase) * exp(-0.5 * footprint * footprint);
  return Field(expeditionMask(score), 8.0 + 18.0 * orbit + 8.0 * facets,
               trap, 0.06 + 0.52 * orbit + 0.18 * facets);
}

Field expeditionField(vec2 p, float t, float moving, int mode) {
  if (mode == 6) return recursiveVault(p, moving);
  if (mode == 7) return inversionFoam(p, moving);
  if (mode == 8) return filamentAtlas(p, moving);
  if (mode == 9) return crystalFold(p, moving);
  return Field(0.0, 0.0, 1.0, 0.0);
}
`;
  return Object.freeze({ FAMILIES, LOG_DEPTH_LIMIT, familyById, scaleInfo, phaseInfo, EXTRA_GLSL });
});
