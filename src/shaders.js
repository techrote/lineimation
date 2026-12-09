(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LineimationShaders = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Shader literals preserved byte-for-byte from main fe5c44c.
  const VERTEX = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
  const REFERENCE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;

out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uCenter;
uniform float uLogZoom;
uniform int uFractalMode;
uniform int uIterations;

uniform float uPower;
uniform float uBailout;
uniform float uFold;
uniform float uLacunarity;
uniform float uFractalScale;
uniform float uSilhouetteLock;
uniform float uSilhouetteSoftness;
uniform float uShapeThreshold;

uniform float uEvolveSpeed;
uniform float uInternalRotation;
uniform float uWritheAmount;
uniform float uWritheScale;
uniform float uWritheSpeed;
uniform float uSliceSpeed;
uniform float uParameterOrbit;
uniform float uBreathe;

uniform float uContourDensity;
uniform float uContourStrength;
uniform float uGlow;
uniform float uRecoveredMix;
uniform float uTextureScale;
uniform float uTextureFlow;
uniform float uGrain;
uniform float uChromatic;
uniform float uBanding;

uniform float uPalettePhase;
uniform float uPaletteSpeed;
uniform float uSaturation;
uniform float uContrast;
uniform float uExposure;
uniform float uGamma;

uniform sampler2D uDetail;

const float PI = 3.141592653589793;
const float TAU = 6.283185307179586;

struct Field {
  float shape;
  float smoothIter;
  float trap;
  float energy;
};

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

vec2 cpowv(vec2 z, float p) {
  float r = max(length(z), 1e-8);
  float a = atan(z.y, z.x);
  float rp = pow(r, p);
  return rp * vec2(cos(a * p), sin(a * p));
}

vec2 dynamicDomain(vec2 p, float t, float moving) {
  if (moving < 0.5) return p;
  float local = t * uEvolveSpeed;
  float angle = t * uInternalRotation + 0.18 * sin(local * 0.37);
  p = rot(angle) * p;
  float w = uWritheAmount;
  float s = max(0.05, uWritheScale);
  p += w * 0.11 * vec2(
    sin(p.y * s + t * uWritheSpeed + sin(p.x * s * 0.37)),
    cos(p.x * s * 0.91 - t * uWritheSpeed * 0.83 + sin(p.y * s * 0.29))
  );
  p *= 1.0 + 0.075 * uBreathe * sin(local + length(p) * 2.0);
  return p;
}

Field recursiveBloom(vec2 p, float t, float moving) {
  vec2 q = dynamicDomain(p * uFractalScale, t, moving);
  float trap = 1e9;
  float energy = 0.0;
  float scaleAcc = 1.0;
  float slice = moving * t * uSliceSpeed;
  int count = min(uIterations, 72);

  for (int i = 0; i < 72; ++i) {
    if (i >= count) break;
    float fi = float(i);
    float a = 0.37 + uFold * 0.11 + moving * 0.08 * sin(slice + fi * 0.31);
    q = rot(a) * q;
    q = abs(q);
    q -= vec2(
      0.54 + 0.12 * sin(fi * 0.73 + slice),
      0.43 + 0.10 * cos(fi * 0.61 - slice * 0.7)
    );
    q *= max(1.05, uLacunarity);
    float ring = abs(length(q) - (0.38 + 0.12 * sin(fi * 0.47 + slice)));
    trap = min(trap, ring / max(scaleAcc, 1e-5));
    energy += exp(-5.5 * ring) / (1.0 + fi * 0.16);
    scaleAcc *= max(1.05, uLacunarity);
    if (scaleAcc > 1e7) break;
  }

  float shape = exp(-trap * 9.0);
  shape = smoothstep(uShapeThreshold - uSilhouetteSoftness,
                     uShapeThreshold + uSilhouetteSoftness,
                     shape);
  return Field(shape, energy * 7.0, trap, energy);
}

Field foldedIFS(vec2 p, float t, float moving) {
  vec2 q = dynamicDomain(p * uFractalScale, t, moving);
  float trap = 1e9;
  float energy = 0.0;
  float local = moving * t * uEvolveSpeed;
  int count = min(uIterations, 72);

  for (int i = 0; i < 72; ++i) {
    if (i >= count) break;
    float fi = float(i);
    q = abs(q);
    q -= vec2(0.52, 0.39) + 0.09 * vec2(sin(local + fi), cos(local * 0.7 - fi * 0.83));
    q = rot(0.82 + uFold * 0.23 + moving * 0.12 * sin(local + fi * 0.4)) * q;
    q *= max(1.05, uLacunarity);
    float d = min(abs(q.x), abs(q.y));
    trap = min(trap, d / (1.0 + fi));
    energy += exp(-3.0 * length(q - round(q)));
  }

  float shape = exp(-trap * 16.0);
  shape = smoothstep(uShapeThreshold - uSilhouetteSoftness,
                     uShapeThreshold + uSilhouetteSoftness,
                     shape);
  return Field(shape, energy * 0.6, trap, energy);
}

Field escapeField(vec2 p, float t, float moving, int mode) {
  vec2 pp = dynamicDomain(p * uFractalScale, t, moving);
  float local = moving * t * uEvolveSpeed;
  vec2 orbit = uParameterOrbit * vec2(cos(local * 0.71), sin(local * 0.83));
  vec2 z = vec2(0.0);
  vec2 c = pp;
  if (mode == 1) {
    z = pp;
    c = vec2(-0.72, 0.27) + orbit * 0.22 + vec2(
      0.08 * sin(t * uSliceSpeed),
      0.07 * cos(t * uSliceSpeed * 0.73)
    );
  }

  float trap = 1e9;
  float r2 = 0.0;
  int n = 0;
  for (int i = 0; i < 128; ++i) {
    if (i >= uIterations) break;
    vec2 a = z;
    if (mode == 3) a.y = -a.y;
    if (mode == 4) a = abs(a);
    if (mode == 1 || mode == 2 || mode == 3 || mode == 4) {
      z = cpowv(a, uPower) + c;
    }
    trap = min(trap, abs(z.x * z.y) + 0.11 * abs(z.x + z.y));
    r2 = dot(z, z);
    n = i + 1;
    if (r2 > uBailout * uBailout) break;
  }

  float escaped = r2 > uBailout * uBailout ? 1.0 : 0.0;
  float rr = max(sqrt(max(r2, 1e-10)), 1.000001);
  float smoothN = float(n);
  if (escaped > 0.5) {
    smoothN = float(n) + 1.0 - log2(max(log2(rr), 1e-6));
  }

  float iterFrac = float(n) / max(1.0, float(uIterations));
  float shape = smoothstep(
    uShapeThreshold - uSilhouetteSoftness,
    uShapeThreshold + uSilhouetteSoftness,
    iterFrac
  );
  float energy = exp(-trap * 6.0);
  return Field(shape, smoothN, trap, energy);
}

Field sampleField(vec2 p, float t, float moving) {
  if (uFractalMode == 0) return recursiveBloom(p, t, moving);
  if (uFractalMode == 5) return foldedIFS(p, t, moving);
  return escapeField(p, t, moving, uFractalMode);
}

vec3 palette(float x) {
  vec3 a = vec3(0.48, 0.50, 0.55);
  vec3 b = vec3(0.46, 0.42, 0.38);
  vec3 c = vec3(1.00, 0.83, 0.61);
  vec3 d = vec3(0.06, 0.20, 0.39) + vec3(uPalettePhase * 0.11, uPalettePhase * 0.07, -uPalettePhase * 0.08);
  return a + b * cos(TAU * (c * x + d));
}

vec3 grade(vec3 color) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = vec3(luma) + (color - vec3(luma)) * uSaturation;
  color = (color - 0.5) * uContrast + 0.5;
  color *= uExposure;
  color = pow(max(color, vec3(0.0)), vec3(1.0 / max(0.05, uGamma)));
  return color;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (frag - 0.5 * uResolution) / max(1.0, uResolution.y);

  float logZoom = uLogZoom;
  float zoom;
  if (uFractalMode == 0 || uFractalMode == 5) {
    float period = max(0.22, log2(max(1.16, uLacunarity)));
    float localLog = mod(logZoom, period);
    if (localLog < 0.0) localLog += period;
    zoom = exp2(localLog);
  } else {
    zoom = exp2(clamp(logZoom, -22.0, 22.0));
  }

  vec2 p = uCenter + uv * 2.2 / max(1e-7, zoom);

  Field base = sampleField(p, 0.0, 0.0);
  Field moving = sampleField(p, uTime, 1.0);
  float silhouette = mix(moving.shape, base.shape, uSilhouetteLock);

  float iterSignal = moving.smoothIter * 0.031 + moving.energy * 0.15;
  float contourPhase = fract(iterSignal * max(0.0, uContourDensity));
  float contour = 1.0 - smoothstep(0.08, 0.34, abs(contourPhase - 0.5) * 2.0);
  contour *= uContourStrength;

  vec2 texUv = fract(
    p * uTextureScale +
    vec2(uTime * uTextureFlow * 0.019, -uTime * uTextureFlow * 0.013) +
    0.025 * uWritheAmount * vec2(sin(moving.smoothIter), cos(moving.smoothIter))
  );
  vec3 recovered = texture(uDetail, texUv).rgb;

  float phase = iterSignal + uPalettePhase + uTime * uPaletteSpeed * 0.035;
  vec3 color = palette(phase);
  color += uGlow * moving.energy * vec3(0.32, 0.18, 0.42);
  color = mix(color, recovered, clamp(uRecoveredMix * (0.35 + moving.energy), 0.0, 0.92));

  float bands = 0.5 + 0.5 * sin((p.y * 34.0 + moving.smoothIter * 0.19) + uTime * 0.17);
  color *= mix(1.0, 0.58 + 0.72 * bands, clamp(uBanding, 0.0, 1.5));

  float edge = abs(base.shape - moving.shape);
  color += contour * vec3(0.22, 0.28, 0.34);
  color += edge * (1.0 - uSilhouetteLock) * vec3(0.4, 0.2, 0.3);

  float grain = hash21(frag + floor(uTime * 60.0));
  color += (grain - 0.5) * uGrain * 0.09;

  float interior = mix(0.16 + moving.energy * 0.4, 1.0, silhouette);
  color *= interior;

  if (uChromatic > 0.0001) {
    float split = uChromatic * (0.5 + moving.energy);
    color.r += split * sin(moving.smoothIter * 0.7 + uTime);
    color.b += split * cos(moving.smoothIter * 0.6 - uTime * 0.8);
  }

  color = grade(color);
  fragColor = vec4(clamp(color, 0.0, 8.0), 1.0);
}`;

  function replaceOnce(source, before, after) {
    if (!source.includes(before)) throw new Error('Shader assembly anchor missing: ' + before.slice(0, 70));
    return source.replace(before, after);
  }

  function buildFragment(options = {}) {
    const reference = options.mode === 'reference';
    const samples = reference ? 1 : ([1, 2, 4].includes(options.samples) ? options.samples : 1);
    const geometry = options.geometry;
    let source = REFERENCE_FRAGMENT;
    source = replaceOnce(source, 'uniform sampler2D uDetail;', `uniform sampler2D uDetail;
uniform int uDebugMode;`);
    if (geometry && geometry.EXTRA_GLSL) {
      source = replaceOnce(source, 'Field sampleField(vec2 p, float t, float moving) {', geometry.EXTRA_GLSL + `
Field sampleField(vec2 p, float t, float moving) {
  if (uFractalMode >= 6) return expeditionField(p, t, moving, uFractalMode);`);
    }

    if (!reference) {
      source = replaceOnce(source, 'uniform int uDebugMode;', `uniform int uDebugMode;
uniform vec4 uDomainPhases;
uniform vec4 uEvolutionPhases;
uniform vec4 uParameterPhases;
uniform vec4 uMaterialPhases;
uniform vec3 uPaletteTime;`);
      source = replaceOnce(source, 'vec2 cpowv(vec2 z, float p) {', `vec2 cpowv(vec2 z, float p) {
  // All supported powers are positive. Define 0^p exactly before atan(0,0),
  // whose result is undefined in GLSL ES on other rendering backends.
  if (z.x == 0.0 && z.y == 0.0) return vec2(0.0);`);
      source = replaceOnce(source, 'float rp = pow(r, p);', `// Keep the final escape step finite, including high-power inputs.
  if (abs(p - 2.0) < 1e-7) return vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y);
  float rp = exp2(min(60.0, log2(r) * p));`);
      // Mesa can produce a nonfinite result for this exponential inside the
      // bloom recurrence at extreme finite coordinates. Its bounded tail is
      // below 1.81e-35, far below any supported display/material precision.
      source = replaceOnce(source, 'exp(-5.5 * ring)', 'exp(-min(80.0, 5.5 * ring))');
      source = replaceOnce(source, 'exp(-trap * 9.0)', 'exp(-min(80.0, trap * 9.0))');
      source = replaceOnce(source, 'float angle = t * uInternalRotation + 0.18 * sin(local * 0.37);', 'float angle = uDomainPhases.x + 0.18 * sin(uDomainPhases.y);');
      source = replaceOnce(source, 'p.y * s + t * uWritheSpeed +', 'p.y * s + uDomainPhases.z +');
      source = replaceOnce(source, 'p.x * s * 0.91 - t * uWritheSpeed * 0.83 +', 'p.x * s * 0.91 - uDomainPhases.w +');
      source = replaceOnce(source, 'sin(local + length(p) * 2.0)', 'sin(uEvolutionPhases.x + length(p) * 2.0)');
      source = replaceOnce(source, 'float slice = moving * t * uSliceSpeed;', 'float slice = moving * uEvolutionPhases.y;');
      source = replaceOnce(source, 'cos(fi * 0.61 - slice * 0.7)', 'cos(fi * 0.61 - moving * uEvolutionPhases.z)');
      source = source.replaceAll('float local = moving * t * uEvolveSpeed;', 'float local = moving * uEvolutionPhases.x;');
      source = replaceOnce(source, 'cos(local * 0.7 - fi * 0.83)', 'cos(moving * uEvolutionPhases.w - fi * 0.83)');
      source = replaceOnce(source, 'energy += exp(-3.0 * length(q - round(q)));', `// Float32 cannot retain useful fractional-cell detail beyond this scale.
    if (max(abs(q.x), abs(q.y)) > 65536.0) break;
    energy += exp(-3.0 * length(q - round(q)));`);
      source = replaceOnce(source, 'vec2(cos(local * 0.71), sin(local * 0.83))', 'vec2(cos(moving * uParameterPhases.x), sin(moving * uParameterPhases.y))');
      source = replaceOnce(source, 'sin(t * uSliceSpeed)', 'sin(moving * uEvolutionPhases.y)');
      source = replaceOnce(source, 'cos(t * uSliceSpeed * 0.73)', 'cos(moving * uParameterPhases.z)');
      source = replaceOnce(source, 'return a + b * cos(TAU * (c * x + d));', 'return a + b * cos(TAU * (c * x + d) + uPaletteTime);');
      const zoomStart = source.indexOf('  float logZoom = uLogZoom;');
      const zoomEnd = source.indexOf('  vec2 p = uCenter + uv * 2.2 / max(1e-7, zoom);', zoomStart);
      if (zoomStart < 0 || zoomEnd < 0) throw new Error('Shader zoom assembly anchor missing.');
      source = source.slice(0, zoomStart) + `  // JS retains logical depth. Finite families use a declared float32 domain;
  // periodic families receive their CPU-reduced phase, with no time reset.
  float zoom = exp2(clamp(uLogZoom, -14.0, 14.0));

` + source.slice(zoomEnd);
      source = replaceOnce(source, 'vec2(uTime * uTextureFlow * 0.019, -uTime * uTextureFlow * 0.013)', 'uMaterialPhases.xy');
      source = replaceOnce(source, 'float phase = iterSignal + uPalettePhase + uTime * uPaletteSpeed * 0.035;', 'float phase = iterSignal + uPalettePhase;');
      source = replaceOnce(source, '+ uTime * 0.17)', '+ uMaterialPhases.z)');
      source = replaceOnce(source, 'float grain = hash21(frag + floor(uTime * 60.0));', '// Stationary screen grain has no 60 Hz temporal reseeding.\n  float grain = hash21(floor(frag));');
      source = replaceOnce(source, 'sin(moving.smoothIter * 0.7 + uTime)', 'sin(moving.smoothIter * 0.7 + uMaterialPhases.w)');
      source = replaceOnce(source, 'cos(moving.smoothIter * 0.6 - uTime * 0.8)', 'cos(moving.smoothIter * 0.6 - uParameterPhases.w)');
      source = replaceOnce(source, `float contourPhase = fract(iterSignal * max(0.0, uContourDensity));
  float contour = 1.0 - smoothstep(0.08, 0.34, abs(contourPhase - 0.5) * 2.0);`, `float contourCoordinate = iterSignal * max(0.0, uContourDensity);
  float contourWidth = max(0.0001, fwidth(contourCoordinate));
  float contourPhase = fract(contourCoordinate);
  float contour = 1.0 - smoothstep(0.08 - contourWidth, 0.34 + contourWidth, abs(contourPhase - 0.5) * 2.0);
  // Unresolved contours lose contrast smoothly instead of producing moire.
  contour *= 1.0 - smoothstep(0.35, 1.2, contourWidth);`);
      if (options.material !== 'legacy') {
        source = replaceOnce(source, 'color += uGlow * moving.energy * vec3(0.32, 0.18, 0.42);', `float luminousEnergy = max(0.0, moving.energy) / (1.0 + max(0.0, moving.energy) * 0.65);
  color = pow(max(color, vec3(0.0)), vec3(1.35));
  color += uGlow * luminousEnergy * vec3(0.22, 0.12, 0.30);`);
        source = replaceOnce(source, 'color = grade(color);', `// Screen-space relief cue: this is not a three-dimensional surface normal.
  float relief = min(max(moving.energy, 0.0), 4.0);
  vec2 slope = vec2(dFdx(relief), dFdy(relief)) * uResolution.y * 0.006;
  vec3 normal = normalize(vec3(-slope, 1.0));
  color *= 0.58 + 0.42 * max(0.0, dot(normal, normalize(vec3(-0.4, 0.5, 1.0))));
  color *= 1.0 - 0.14 * smoothstep(0.2, 0.95, length(uv));
  color = grade(color);
  color = max(color, vec3(0.0)) / (vec3(0.72) + max(color, vec3(0.0)));
  // At a locked zero-coverage boundary, even the background is time independent.
  color = mix(vec3(0.008, 0.012, 0.019), color, clamp(silhouette, 0.0, 1.0));`);
      }
    }

    if (geometry && geometry.EXTRA_GLSL) {
      source = replaceOnce(source, 'vec2 p = uCenter + uv * 2.2 / max(1e-7, zoom);', `vec2 p = uCenter + uv * 2.2 / max(1e-7, zoom);
  if (uFractalMode >= 6) p = expeditionCoordinates(uv, uCenter, uLogZoom, uFractalMode);`);
    }
    source = replaceOnce(source, 'float silhouette = mix(moving.shape, base.shape, uSilhouetteLock);', `bool finiteField = !any(isnan(vec4(base.shape, base.smoothIter, base.trap, base.energy)))
                  && !any(isinf(vec4(base.shape, base.smoothIter, base.trap, base.energy)))
                  && !any(isnan(vec4(moving.shape, moving.smoothIter, moving.trap, moving.energy)))
                  && !any(isinf(vec4(moving.shape, moving.smoothIter, moving.trap, moving.energy)));
  if (uDebugMode == 4) return finiteField ? vec3(0.0) : vec3(1.0, 0.0, 1.0);
  if (!finiteField) return vec3(0.0);
  float silhouette = mix(moving.shape, base.shape, uSilhouetteLock);
  if (uDebugMode == 1) return vec3(silhouette);
  if (uDebugMode == 2) return vec3(base.shape);
  if (uDebugMode == 3) return vec3(moving.shape);`);
    source = replaceOnce(source, 'void main() {\n  vec2 frag = gl_FragCoord.xy;', 'vec3 shade(vec2 frag) {');
    source = replaceOnce(source, 'fragColor = vec4(clamp(color, 0.0, 8.0), 1.0);', 'return clamp(color, 0.0, 8.0);');
    const sampleCode = samples === 4 ? `
  color += shade(gl_FragCoord.xy + vec2(-0.25, -0.25));
  color += shade(gl_FragCoord.xy + vec2( 0.25, -0.25));
  color += shade(gl_FragCoord.xy + vec2(-0.25,  0.25));
  color += shade(gl_FragCoord.xy + vec2( 0.25,  0.25));
  color *= 0.25;` : samples === 2 ? `
  color += shade(gl_FragCoord.xy + vec2(-0.25,  0.25));
  color += shade(gl_FragCoord.xy + vec2( 0.25, -0.25));
  color *= 0.5;` : '\n  color = shade(gl_FragCoord.xy);';
    source += `
void main() {
  vec3 color = vec3(0.0);${sampleCode}
  fragColor = vec4(color, 1.0);
}
`;
    if (Number.isInteger(options.family) && options.family >= 0 && options.family <= 9) {
      source = replaceOnce(source, 'uniform int uFractalMode;', 'const int uFractalMode = ' + options.family + ';');
    }
    return source;
  }

  return Object.freeze({ VERTEX, REFERENCE_FRAGMENT, buildFragment });
});
