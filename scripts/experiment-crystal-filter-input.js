'use strict';

// Development-only input generation for a rejected material-filter experiment.
// This script does not modify runtime modules or their defaults.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(process.env.LINEIMATION_REPO || path.join(__dirname, '..'));
const review = require('../evidence/crystal-filter-native-review.json');
const Geometry = require(path.join(root, 'src/geometry.js'));
const Shaders = require(path.join(root, 'src/shaders.js'));
const Rendering = require(path.join(root, 'src/render-pipeline.js'));
const fixture = review.fixture, params = fixture.parameters;
const phases = Rendering.phaseSignals(params, fixture.worldTime);
const uniforms = {
  uResolution: [fixture.width, fixture.height], uTime: fixture.worldTime,
  uCenter: [fixture.pose.x, fixture.pose.y], uLogZoom: fixture.pose.logZoom,
  uFractalMode: 9, uIterations: params.iterations, uDebugMode: 0, uDetail: 0,
  uDomainPhases: [...phases.domain], uEvolutionPhases: [...phases.evolution],
  uParameterPhases: [...phases.parameter], uMaterialPhases: [...phases.material],
  uPaletteTime: [...phases.palette], uGeometryPhases: [...Geometry.phaseInfo(params, fixture.worldTime)]
};
for (const [key, value] of Object.entries(params)) uniforms['u' + key[0].toUpperCase() + key.slice(1)] = value;
const options = { mode: 'stable', samples: 1, material: 'luminous', family: 9, geometry: Geometry };
const baseline = Shaders.buildFragment(options);
const domainAnchor = '  vec2 original = expeditionDomain(p * uFractalScale, moving), q = original;';
const domainReplacement = domainAnchor + '\n  vec2 materialDx = dFdx(original), materialDy = dFdy(original);\n  float materialPixel = sqrt(dot(materialDx, materialDx) + dot(materialDy, materialDy));';
const orbitAnchor = '    orbit += weight * exp(-abs(length(q) - 1.4) * 2.0);';
function replaceOnce(source, anchor, replacement) {
  if (source.indexOf(anchor) < 0 || source.indexOf(anchor) !== source.lastIndexOf(anchor)) throw new Error('Experiment anchor must occur exactly once: ' + anchor);
  return source.replace(anchor, replacement);
}
function floating(value) { return Number.isInteger(value) ? value + '.0' : String(value); }
const variants = { baseline, samples4: Shaders.buildFragment({ ...options, samples: 4 }) };
const main = baseline.lastIndexOf('void main()');
if (main < 0) throw new Error('Missing fragment main.');
variants.samples16 = baseline.slice(0, main) + 'void main() {\n  vec3 color = vec3(0.0);\n  for (int y=0;y<4;y++) for (int x=0;x<4;x++) {\n    color += shade(gl_FragCoord.xy + vec2(float(x),float(y))*0.25 - vec2(0.375));\n  }\n  fragColor = vec4(color / 16.0, 1.0);\n}\n';
for (const strength of [0.015625, 0.03125, 0.0625, 0.125, 0.25, 0.5, 1]) {
  const body = '    float materialFootprint = min(64.0, derivative * materialPixel * ' + floating(strength) + ');\n    float materialWidth = sqrt(0.25 + materialFootprint * materialFootprint / 12.0);\n    orbit += weight * (0.5 / materialWidth) * exp(-abs(length(q) - 1.4) / materialWidth);';
  variants['laplace-' + strength] = replaceOnce(replaceOnce(baseline, domainAnchor, domainReplacement), orbitAnchor, body);
}
for (const strength of [0.25, 1]) {
  const body = '    float materialFootprint = min(64.0, derivative * materialPixel * ' + floating(strength) + ');\n    float materialResolved = 1.0 / (1.0 + materialFootprint * materialFootprint);\n    orbit += weight * mix(0.4, exp(-abs(length(q) - 1.4) * 2.0), materialResolved);';
  variants['mean-' + strength] = replaceOnce(replaceOnce(baseline, domainAnchor, domainReplacement), orbitAnchor, body);
}
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
let commit = null;
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch {}
const sourceHashes = Object.fromEntries(['geometry', 'shaders', 'render-pipeline'].map(name => [name, hash(fs.readFileSync(path.join(root, 'src', name + '.js')))]));
process.stdout.write(JSON.stringify({ schema: 1, purpose: 'Native GLES material-only experiment; production unchanged.', commit, sourceHashes, fixture,
  uniforms, vertex: Shaders.VERTEX, variants, shaderHashes: Object.fromEntries(Object.entries(variants).map(([name, source]) => [name, hash(source)])) }, null, 2) + '\n');
