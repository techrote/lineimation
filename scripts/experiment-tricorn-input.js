'use strict';

// Development-only native GLES experiment. The production app has no Node dependency.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const child = require('node:child_process');
const root = path.resolve(process.env.LINEIMATION_REPO || path.join(__dirname, '..'));
const review = require('../evidence/tricorn-native-curation.json');
const requested = process.argv[2] || 'selected-minute-check';
const group = review.groups.find(item => item.id === requested);
if (!group) throw new Error('Unknown grid: ' + requested);
const Geometry = require(path.join(root, 'src/geometry.js'));
const Shaders = require(path.join(root, 'src/shaders.js'));
const Rendering = require(path.join(root, 'src/render-pipeline.js'));
const Navigation = require(path.join(root, 'src/navigation.js'));
const shader = Shaders.buildFragment({ mode: 'stable', samples: group.samples, material: 'luminous', family: 3, geometry: Geometry });
const configurations = {}, variants = {}, variantUniforms = {};

for (const [name, fixture] of Object.entries(group.configurations)) {
  const p = fixture.params, time = fixture.worldTime;
  let pose = fixture.pose;
  if (requested === 'selected-minute-check') {
    const rig = new Navigation.CameraRig({ params: p, fractalMode: 3, cameraMode: 4 });
    rig.advance(time); pose = rig.pose();
  }
  const phase = Rendering.phaseSignals(p, time);
  const uniforms = {
    uResolution: group.resolution, uTime: time, uCenter: [pose.x, pose.y], uLogZoom: pose.logZoom,
    uFractalMode: 3, uIterations: p.iterations, uDebugMode: 0, uDetail: 0,
    uDomainPhases: [...phase.domain], uEvolutionPhases: [...phase.evolution],
    uParameterPhases: [...phase.parameter], uMaterialPhases: [...phase.material],
    uPaletteTime: [...phase.palette], uGeometryPhases: [...Geometry.phaseInfo(p, time)]
  };
  for (const [key, value] of Object.entries(p)) uniforms['u' + key[0].toUpperCase() + key.slice(1)] = value;
  variants[name] = shader; variantUniforms[name] = uniforms;
  configurations[name] = { ...fixture, pose };
}

const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const sourceHashes = { fragment: hash(shader), vertex: hash(Shaders.VERTEX) };
for (const file of ['src/navigation.js', 'src/geometry.js', 'src/shaders.js', 'src/render-pipeline.js']) sourceHashes[file] = hash(fs.readFileSync(path.join(root, file)));
const result = {
  schema: 1,
  commit: child.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceHashes,
  fixture: { purpose: 'Actual native GLES Tricorn framing reproduction; not browser qualification.', grid: requested, recordedSourceCommit: group.sourceCommit, configurations },
  vertex: Shaders.VERTEX,
  uniforms: variantUniforms[Object.keys(variants)[0]], variants, variantUniforms
};
process.stdout.write(JSON.stringify(result));
