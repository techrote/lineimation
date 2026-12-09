'use strict';

// Independent double-precision scalar reference for geometric invariants.
// GPU derivative antialiasing is absent: this is deliberately not a pixel oracle.
const Geometry = require('../src/geometry.js');
const TAU = Math.PI * 2;
const DOMAINS = Object.freeze({
  iterations: [4, 128, 36], power: [1.2, 12, 2], fold: [0, 2.5, 1.2],
  lacunarity: [1.15, 4.5, 2], fractalScale: [0.2, 4, 1],
  silhouetteSoftness: [0.001, 0.35, 0.045], shapeThreshold: [0.05, 0.95, 0.4],
  internalRotation: [-5, 5, 0.7], evolveSpeed: [0, 4, 0.35],
  writheAmount: [0, 2.5, 0.25], writheScale: [0.1, 12, 3],
  writheSpeed: [0, 5, 0.4], sliceSpeed: [-4, 4, 0.2],
  parameterOrbit: [0, 1.5, 0.15], breathe: [0, 1.5, 0.08]
});
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const finite = (x, fallback = 0) => Number.isFinite(Number(x)) ? Number(x) : fallback;
const length = q => Math.hypot(...q);
const fract = x => x - Math.floor(x);
const rot = (q, a) => [Math.cos(a) * q[0] + Math.sin(a) * q[1], -Math.sin(a) * q[0] + Math.cos(a) * q[1]];
const ridge = (d, width) => Math.exp(-d * d / (width * width));

function parameters(incoming = {}) {
  const p = {};
  for (const [key, [low, high, fallback]] of Object.entries(DOMAINS)) p[key] = clamp(finite(incoming[key], fallback), low, high);
  p.iterations = Math.round(p.iterations);
  return p;
}
function domain(point, p, ph, moving) {
  if (!moving) return point;
  let q = rot(point, ph[0] + 0.12 * Math.sin(ph[1]));
  const s = Math.max(0.1, p.writheScale);
  const wx = Math.sin(q[1] * s + ph[3] + 0.3 * Math.sin(q[0] * s * 0.5));
  const wy = Math.sin(q[0] * s - ph[3] + 0.3 * Math.cos(q[1] * s * 0.5));
  q = [q[0] + 0.075 * p.writheAmount * wx, q[1] + 0.075 * p.writheAmount * wy];
  return q.map(x => x * (1 + 0.045 * p.breathe * Math.sin(ph[1])));
}
function mask(score, p) {
  const t = clamp((score - p.shapeThreshold + p.silhouetteSoftness) / (2 * p.silhouetteSoftness), 0, 1);
  return t * t * (3 - 2 * t);
}
function chart(point, p, phases, moving, architecture, logZoom, resolutionY) {
  const q = domain(point.map(x => x * p.fractalScale), p, phases, moving);
  const blend = architecture * clamp(p.fold * 0.32, 0, 0.8);
  const radial = length(q) * (1 - blend) + Math.max(...q.map(Math.abs)) * 1.18 * blend;
  const pixel = Math.max(1e-7, 2.2 * p.fractalScale / Math.max(2, resolutionY));
  const period = Math.log2(Math.max(1.15, p.lacunarity));
  const radius = Math.sqrt(radial * radial + pixel * pixel * 0.25);
  return [Math.atan2(q[1], q[0]), TAU * (Math.log2(radius) - logZoom) / period,
    radial * radial / (radial * radial + Math.pow(pixel / period, 2))];
}
function vault(point, p, ph, moving, logZoom, resolutionY) {
  const [angle, depth, resolved] = chart(point, p, ph, moving, 1, logZoom, resolutionY);
  const angular = angle + 0.14 * p.parameterOrbit * Math.sin(depth + ph[2]);
  const order = clamp(p.power + 2, 3, 9), lowerOrder = Math.floor(order);
  const fraction = order - lowerOrder, blend = fraction * fraction * (3 - 2 * fraction);
  const sine = (1 - blend) * Math.sin(lowerOrder * angular) + blend * Math.sin((lowerOrder + 1) * angular);
  const cosine = (1 - blend) * Math.cos(2 * lowerOrder * angular) + blend * Math.cos(2 * (lowerOrder + 1) * angular);
  const ribs = Math.min(Math.abs(sine), Math.abs(Math.sin(depth * 0.5)));
  const rib = ridge(ribs, 0.035 + 0.008 * p.power);
  const buttress = ridge(ribs, 0.22 + 0.014 * p.power);
  let q = [cosine, Math.cos(depth)], tracery = 0, coffers = 0, weight = 0.48, orbit = 0;
  for (let i = 0; i < Math.min(p.iterations, 12); i++) {
    q = [Math.abs(q[0]) - 0.48 - 0.035 * Math.sin(ph[1] + i), Math.abs(q[1]) - 0.43];
    q = rot(q, 0.31 + p.fold * 0.17 + 0.045 * Math.sin(ph[2] + i));
    q = q.map(x => Math.abs(fract(x * (2 + 0.12 * p.parameterOrbit * Math.sin(ph[1])) + 0.5) - 0.5) * 2);
    const bevel = Math.abs(Math.max(...q) - 0.56);
    tracery += weight * ridge(bevel, 0.055);
    coffers += weight * ridge(bevel, 0.17 + 0.018 * p.fold);
    orbit += weight * (q[0] + q[1]);
    weight *= 0.48;
  }
  const score = 0.4 * (1 - resolved) + clamp(0.7 * buttress + 0.72 * coffers + 0.12 * tracery, 0, 1) * resolved;
  const energy = 0.3 * (1 - resolved) + (0.1 + 0.38 * coffers + 0.3 * buttress + 0.3 * tracery + 0.14 * rib) * resolved;
  const signal = 15 * (1 - resolved) + (10 + 5 * Math.cos(depth) + 5 * orbit + 5 * coffers + 3 * cosine) * resolved;
  return { shape: mask(score, p), smoothIter: signal, trap: 1 - score, energy };
}
function foam(point, p, ph, moving) {
  let q = domain(point.map(x => x * p.fractalScale), p, ph, moving);
  let trap = 1, pore = 0, walls = 0, detail = 0, weight = 1;
  for (let i = 0; i < Math.min(p.iterations, 14); i++) {
    q = q.map(x => Math.abs(fract(x * 0.5 + 0.5) * 2 - 1));
    q = rot(q, 0.22 * p.fold + 0.045 * Math.sin(ph[2] + i));
    const radius = length(q), circle = Math.abs(radius - (0.54 + 0.025 * Math.sin(ph[1] + i)));
    pore += weight * ridge(circle, 0.035 + 0.004 * p.power);
    walls += weight * ridge(circle, 0.13 + 0.009 * p.power);
    detail += weight * radius;
    trap = Math.min(trap, circle);
    const k = (1 + p.fold * 0.09) / Math.max(q[0] * q[0] + q[1] * q[1], 0.07);
    q = [q[0] * k - 0.22 - 0.045 * p.parameterOrbit * Math.sin(ph[1]), q[1] * k - 0.17];
    weight *= 0.6;
  }
  return { shape: mask(clamp(walls * 0.76 + pore * 0.16, 0, 1), p),
    smoothIter: detail * 8 + pore * 6 + walls * 3, trap, energy: 0.1 + walls * 0.35 + pore * 0.25 };
}
function filaments(point, p, ph, moving, logZoom, resolutionY) {
  const [angle, depth, resolved] = chart(point, p, ph, moving, 0, logZoom, resolutionY);
  let q = [Math.sin(3 * angle + 0.65 * Math.sin(depth + ph[2])), Math.cos(depth + 0.65 * Math.sin(2 * angle - ph[1]))];
  let strands = 0, membrane = 0, envelope = 0, weight = 0.58, trap = 1;
  for (let i = 0; i < Math.min(p.iterations, 12); i++) {
    q = rot(q, 0.61 + p.fold * 0.11);
    const wx = 0.28 * Math.sin(q[1] * 2.1 + ph[1] + i), wy = 0.28 * Math.sin(q[0] * 2.3 - ph[2] - i * 0.7);
    q = [q[0] * (1.35 + p.fold * 0.07) + wx, q[1] * (1.35 + p.fold * 0.07) + wy];
    const d = Math.abs(Math.sin(q[0] * (1.1 + p.power * 0.16)) + 0.58 * Math.sin(q[1] * 2.2));
    strands += weight * ridge(d, 0.075 + 0.01 * p.parameterOrbit);
    membrane += weight * ridge(d, 0.28 + 0.025 * p.fold);
    envelope += weight * Math.cos(q[0] + q[1]);
    trap = Math.min(trap, d);
    weight *= 0.62;
  }
  const score = 0.38 * (1 - resolved) + clamp(membrane * 1.02 + strands * 0.35, 0, 1) * resolved;
  const signal = 17 * (1 - resolved) + (13 + 7 * envelope + 4.5 * membrane + 3 * Math.sin(depth + 2 * angle)) * resolved;
  const energy = 0.3 * (1 - resolved) + (0.08 + 0.52 * membrane + 0.42 * strands) * resolved;
  return { shape: mask(score, p), smoothIter: signal, trap, energy };
}
function crystal(point, p, ph, moving) {
  const original = domain(point.map(x => x * p.fractalScale), p, ph, moving);
  let q = original, derivative = 1, trap = 1, orbit = 0, weight = 0.5;
  const scale = -1.42 - p.fold * 0.24;
  for (let i = 0; i < Math.min(p.iterations, 24); i++) {
    const box = 0.78 + 0.04 * Math.sin(ph[1] + i * 0.5);
    q = q.map(x => clamp(x, -box, box) * 2 - x);
    q = rot(q, 0.04 * p.parameterOrbit * Math.sin(ph[2] + i));
    const sphere = clamp(0.68 / Math.max(q[0] * q[0] + q[1] * q[1], 0.12), 1, 4);
    q = q.map(x => x * sphere);
    derivative *= sphere;
    q = [q[0] * scale + original[0], q[1] * scale + original[1]];
    derivative = derivative * Math.abs(scale) + 1;
    trap = Math.min(trap, Math.min(...q.map(Math.abs)) / (1 + i * 0.15));
    orbit += weight * Math.exp(-Math.abs(length(q) - 1.4) * 2);
    weight *= 0.76;
  }
  const score = Math.exp(-length(q) / Math.max(derivative, 1) * (5 + p.power));
  const facets = 0.5 + 0.5 * Math.cos(Math.log2(1 + derivative) * 1.8);
  return { shape: mask(score, p), smoothIter: 8 + 18 * orbit + 8 * facets, trap, energy: 0.06 + 0.52 * orbit + 0.18 * facets };
}
function sample(mode, point, incoming = {}, options = {}) {
  const p = parameters(incoming), moving = options.moving !== false;
  const ph = moving ? Geometry.phaseInfo(p, options.time || 0) : [0, 0, 0, 0];
  const q = point.map(x => clamp(finite(x), -1e6, 1e6));
  const logZoom = Geometry.scaleInfo(mode, options.logZoom || 0, p.lacunarity).renderLogZoom;
  const resolutionY = clamp(finite(options.resolutionY, 1080), 2, 16384);
  if (mode === 6) return vault(q, p, ph, moving, logZoom, resolutionY);
  if (mode === 7) return foam(q, p, ph, moving);
  if (mode === 8) return filaments(q, p, ph, moving, logZoom, resolutionY);
  if (mode === 9) return crystal(q, p, ph, moving);
  throw new RangeError('Reference covers only modes 6–9.');
}
module.exports = { DOMAINS, parameters, sample };
