(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LineimationNavigation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Defensive double-precision arithmetic limits; no arbitrary-precision claim.
  const VERSION = 2;
  const MAX_VALUE = Math.pow(2, 40);
  const TAU = Math.PI * 2;
  const CAMERA_LIMITS = Object.freeze({
    zoomRate: [-2.5, 2.5, 0.16], zoomBase: [-12, 12, 1.1],
    centerX: [-2.5, 2.5, 0], centerY: [-2, 2, 0],
    panSpeed: [0, 2.5, 0.04], orbitRadius: [0, 1.5, 0.04],
    orbitSpeed: [-3, 3, 0.22], cameraLag: [0.2, 20, 7]
  });
  const LEGACY_EXPEDITIONS = Object.freeze([
    Object.freeze({ id: 'vault-descent-v1', name: 'Vault descent', duration: 240,
      description: 'A four-minute inward journey with broad lateral arcs and a gentle arrival.',
      scaleAdvice: 'Use a periodic-scale family for the full fourteen-octave journey.' }),
    Object.freeze({ id: 'ribbon-survey-v1', name: 'Ribbon survey', duration: 300,
      description: 'A five-minute weaving survey with deliberate changes of depth and direction.',
      scaleAdvice: 'Eight octaves of inward travel; finite-depth families may reach their precision boundary.' }),
    Object.freeze({ id: 'tidal-return-v1', name: 'Tidal return', duration: 360,
      description: 'A six-minute descent and return to the initial viewpoint, without a loop reset.',
      scaleAdvice: 'A continuous out-and-back path; the endpoint stays held until you choose another action.' }),
    Object.freeze({ id: 'slow-observatory-v1', name: 'Slow observatory', duration: 300,
      description: 'A restrained five-minute glide for inspecting slow motion and internal evolution.',
      scaleAdvice: 'Three octaves at normal strength; the path is intentionally quiet.' })
  ]);

  const EXPEDITIONS = Object.freeze(LEGACY_EXPEDITIONS.map(item => Object.freeze({
    ...item, id: item.id.replace('-v1', '-v2'), pathVersion: 2, rampSeconds: 6,
    description: item.id === 'tidal-return-v1'
      ? 'A six-minute descent and return to its settled entry anchor, without a loop reset.' : item.description
  })));

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function finite(value, fallback = 0, min = -MAX_VALUE, max = MAX_VALUE) {
    const number = Number(value);
    return Number.isFinite(number) ? clamp(number, min, max) : fallback;
  }
  function seconds(value) { return finite(value, 0, 0, MAX_VALUE); }
  function record(value) { return value && typeof value === 'object' ? value : {}; }
  function copyManual(value = {}) {
    value = record(value); return { x: finite(value.x), y: finite(value.y), zoom: finite(value.zoom) };
  }
  function copyPose(value = {}, fallback = { x: 0, y: 0, logZoom: 0 }) {
    value = record(value);
    return { x: finite(value.x, fallback.x), y: finite(value.y, fallback.y),
      logZoom: finite(value.logZoom, fallback.logZoom) };
  }
  function configFrom(state = {}) {
    state = record(state);
    const params = {}, input = record(state.params);
    for (const [key, bounds] of Object.entries(CAMERA_LIMITS)) {
      params[key] = finite(input[key], bounds[2], bounds[0], bounds[1]);
    }
    return { cameraMode: Math.round(finite(state.cameraMode, 0, 0, 6)), params };
  }
  function sameConfig(a, b) {
    return a.cameraMode === b.cameraMode && Object.keys(CAMERA_LIMITS).every(key => a.params[key] === b.params[key]);
  }
  function zeros(position = 0) { return [position, 0, 0, 0]; }
  function stationary(pose) { return [zeros(pose.x), zeros(pose.y), zeros(pose.logZoom)]; }
  function motionPosition(motion) { return { x: motion[0][0], y: motion[1][0], logZoom: motion[2][0] }; }
  function positiveMod(value, period) { return ((value % period) + period) % period; }
  function validNumber(value, min, max, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      throw new RangeError('Invalid saved navigation ' + label + '.');
    }
    return value;
  }
  function validConfig(value) {
    if (!value || typeof value !== 'object' || !value.params || typeof value.params !== 'object') {
      throw new TypeError('Missing saved navigation configuration.');
    }
    validNumber(value.cameraMode, 0, 6, 'camera mode');
    if (!Number.isInteger(value.cameraMode)) throw new RangeError('Invalid saved navigation camera mode.');
    for (const [key, bounds] of Object.entries(CAMERA_LIMITS)) validNumber(value.params[key], bounds[0], bounds[1], key);
    return configFrom(value);
  }
  function clockTolerance(value) { return 8 * Number.EPSILON * Math.max(1, Math.abs(value)); }
  function validClockError(error, value) {
    if (error === undefined) return 0;
    return validNumber(error, -clockTolerance(value), clockTolerance(value), 'clock compensation');
  }
  function validVector(value, length, label) {
    if (!Array.isArray(value) || value.length !== length) throw new TypeError('Invalid saved navigation ' + label + '.');
    return value.map(number => validNumber(number, -MAX_VALUE, MAX_VALUE, label));
  }
  function validMotion(value) {
    if (!Array.isArray(value) || value.length !== 3) throw new TypeError('Invalid saved navigation motion.');
    return value.map(row => validVector(row, 4, 'motion derivative'));
  }

  class CompensatedClock {
    constructor(value = 0, error = 0) { this.value = seconds(value); this.error = finite(error, 0, -1, 1); }
    add(delta) {
      const amount = seconds(delta);
      if (amount === 0) return this.value;
      const corrected = amount - this.error;
      const next = this.value + corrected;
      this.error = (next - this.value) - corrected;
      this.value = clamp(next, 0, MAX_VALUE);
      if (next > MAX_VALUE) this.error = 0;
      return this.value;
    }
  }

  // All seven original paths are constants, linear drifts and small Fourier
  // sums. Their smoothing can therefore be evaluated analytically at any time.
  function axis(constant = 0, slope = 0) { return { constant, slope, waves: [] }; }
  function wave(target, amplitude, frequency, phase, phaseTime) {
    target.waves.push({ amplitude, frequency, phase: positiveMod(phase + frequency * phaseTime, TAU) });
  }
  function targetModel(config, phaseTime = 0, offset = [0, 0, 0]) {
    const p = config.params, mode = config.cameraMode;
    const x = axis(p.centerX + offset[0]), y = axis(p.centerY + offset[1]), z = axis(p.zoomBase + offset[2]);
    const rate = mode === 0 ? Math.abs(p.zoomRate) : mode === 1 ? -Math.abs(p.zoomRate) : p.zoomRate;
    if (mode <= 4) { z.constant += phaseTime * rate; z.slope = rate; }
    if (mode === 2) {
      wave(x, p.orbitRadius, p.orbitSpeed, Math.PI / 2, phaseTime);
      wave(y, p.orbitRadius, p.orbitSpeed, 0, phaseTime);
    } else if (mode === 3) {
      wave(x, p.orbitRadius, p.panSpeed * 0.73, 0, phaseTime);
      wave(x, p.orbitRadius * 0.4, p.panSpeed * 1.91, 1.3, phaseTime);
      wave(y, p.orbitRadius, p.panSpeed * 0.51, 0.7 + Math.PI / 2, phaseTime);
      wave(y, p.orbitRadius * 0.35, p.panSpeed * 1.37, 0, phaseTime);
    } else if (mode === 4) {
      const speed = Math.max(0.01, Math.abs(p.orbitSpeed));
      wave(x, p.orbitRadius, speed * 1.37, 0, phaseTime);
      wave(y, p.orbitRadius * 0.75, speed * 0.83, 1.2, phaseTime);
    } else if (mode === 5) {
      wave(z, 1.2 + Math.abs(p.zoomRate), Math.max(0.05, Math.abs(p.zoomRate)), 0, phaseTime);
    }
    return [x, y, z];
  }
  function evaluateAxis(target, time, rate = 0) {
    const out = [target.constant + target.slope * (time - (rate ? 4 / rate : 0)), target.slope, 0, 0];
    for (const item of target.waves) {
      const frequency = item.frequency;
      const amplitude = rate ? item.amplitude * Math.pow(rate / Math.hypot(rate, frequency), 4) : item.amplitude;
      const phase = positiveMod(item.phase + frequency * time - (rate ? 4 * Math.atan2(frequency, rate) : 0), TAU);
      out[0] += amplitude * Math.sin(phase);
      out[1] += amplitude * frequency * Math.cos(phase);
      out[2] -= amplitude * frequency * frequency * Math.sin(phase);
      out[3] -= amplitude * frequency * frequency * frequency * Math.cos(phase);
    }
    return out;
  }
  function targetSample(state, time = 0, manual = {}) {
    const offset = copyManual(manual), model = targetModel(configFrom(state), seconds(time));
    return { x: evaluateAxis(model[0], 0)[0] + offset.x, y: evaluateAxis(model[1], 0)[0] + offset.y,
      logZoom: evaluateAxis(model[2], 0)[0] + offset.zoom };
  }

  // (D+k)^4 y = k^4 target. Sinusoids have transfer (k/(k+i*w))^4.
  // The homogeneous solution exp(-k*t) times a cubic matches position through
  // jerk, so parameter edits and path changes are C3 rather than per-frame jumps.
  function correction(initial, particular, rate) {
    return initial.map((row, i) => {
      const q = particular[i], b0 = row[0] - q[0];
      const b1 = (row[1] - q[1]) / rate + b0;
      const b2 = ((row[2] - q[2]) / (rate * rate) + 2 * b1 - b0) / 2;
      const b3 = ((row[3] - q[3]) / (rate * rate * rate) + 6 * b2 - 3 * b1 + b0) / 6;
      return [b0, b1, b2, b3];
    });
  }
  function addCorrection(motion, coefficients, time, rate) {
    // Dimensionless k*t avoids t^3 overflow after the exponential has decayed.
    if (time > 128 / rate) return motion;
    const u = Math.max(0, time * rate), e = Math.exp(-u);
    return motion.map((row, i) => {
      const b = coefficients[i];
      const p = ((b[3] * u + b[2]) * u + b[1]) * u + b[0];
      const d1 = (3 * b[3] * u + 2 * b[2]) * u + b[1], d2 = 6 * b[3] * u + 2 * b[2], d3 = 6 * b[3];
      return [row[0] + e * p, row[1] + rate * e * (d1 - p),
        row[2] + rate * rate * e * (d2 - 2 * d1 + p),
        row[3] + rate * rate * rate * e * (d3 - 3 * d2 + 3 * d1 - p)];
    });
  }
  function makeSegment(config, phaseTime, offset, initial, elapsed = 0, error = 0) {
    const model = targetModel(config, phaseTime, offset), rate = config.params.cameraLag * 4;
    return { config, phaseTime, offset: offset.slice(), initial: initial.map(row => row.slice()),
      clock: new CompensatedClock(elapsed, error), model, rate,
      coefficients: correction(initial, model.map(item => evaluateAxis(item, 0, rate)), rate) };
  }
  function continuingSegment(config, phaseTime, initial) {
    const rate = config.params.cameraLag * 4;
    const particular = targetModel(config, phaseTime).map(item => evaluateAxis(item, 0, rate));
    const offset = initial.map((row, i) => {
      const q = particular[i];
      const coast = 3 * (row[1] - q[1]) / rate + 3 * (row[2] - q[2]) / (rate * rate) +
        (row[3] - q[3]) / (rate * rate * rate);
      return row[0] + coast - q[0];
    });
    return makeSegment(config, phaseTime, offset, initial);
  }

  function segmentMotion(segment) {
    const t = segment.clock.value;
    return addCorrection(segment.model.map(item => evaluateAxis(item, t, segment.rate)), segment.coefficients, t, segment.rate);
  }

  // Derivative jets carry position through jerk analytically, including at very
  // slow speeds where numerical differencing would lose useful precision.
  function jadd(a, b) { return a.map((v, i) => v + b[i]); }
  function jscale(a, scale) { return a.map(v => v * scale); }
  function jmul(a, b) {
    return [a[0] * b[0], a[1] * b[0] + a[0] * b[1],
      a[2] * b[0] + 2 * a[1] * b[1] + a[0] * b[2],
      a[3] * b[0] + 3 * a[2] * b[1] + 3 * a[1] * b[2] + a[0] * b[3]];
  }
  function jsin(a) {
    const s = Math.sin(a[0]), c = Math.cos(a[0]);
    return [s, c * a[1], c * a[2] - s * a[1] * a[1],
      c * a[3] - 3 * s * a[1] * a[2] - c * a[1] * a[1] * a[1]];
  }
  function jcos(a) { return jsin(jadd(a, zeros(Math.PI / 2))); }
  function polynomial(a, coefficients) {
    let out = zeros(0);
    for (let i = coefficients.length - 1; i >= 0; i -= 1) out = jadd(jmul(out, a), zeros(coefficients[i]));
    return out;
  }
  function routePhase(elapsed, duration, legacy = false) {
    if (elapsed <= 0) return zeros(0);
    if (elapsed >= duration) return zeros(1);
    if (legacy) {
      // Preserve already-saved v1 route motion exactly.
      return polynomial([elapsed / duration, 1 / duration, 0, 0], [0, 0, 0, 0, 35, -84, 70, -20]);
    }
    const ramp = Math.min(6, duration / 4);
    const distance = duration - ramp;
    if (elapsed < ramp) {
      // Integral of the quintic velocity 10s^3 - 15s^4 + 6s^5.
      // Position through jerk agrees with the constant-speed middle section.
      return jscale(polynomial([elapsed / ramp, 1 / ramp, 0, 0],
        [0, 0, 0, 0, 2.5, -3, 1]), ramp / distance);
    }
    if (elapsed > duration - ramp) {
      return jadd(zeros(1), jscale(polynomial([(duration - elapsed) / ramp, -1 / ramp, 0, 0],
        [0, 0, 0, 0, 2.5, -3, 1]), -ramp / distance));
    }
    return [(elapsed - ramp / 2) / distance, 1 / distance, 0, 0];
  }
  function routeMotion(id, elapsed, duration, intensity) {
    const u = routePhase(elapsed, duration, id.endsWith('-v1')), a = jscale(u, TAU);
    const routeId = id.replace(/-v[12]$/, '');
    let x, y, z;
    if (routeId === 'ribbon-survey') {
      x = jscale(jsin(jscale(a, 1.5)), 0.42);
      y = jadd(jscale(jsin(a), 0.22), jscale(jsin(jscale(a, 2)), 0.06));
      z = jadd(jscale(u, 8), jscale(jsin(a), 1.2));
    } else if (routeId === 'tidal-return') {
      x = jscale(jsin(a), 0.28);
      y = jscale(jadd(zeros(1), jscale(jcos(a), -1)), 0.22);
      z = jscale(jadd(zeros(1), jscale(jcos(a), -1)), 6);
    } else if (routeId === 'slow-observatory') {
      x = jscale(jsin(jscale(a, 0.5)), 0.07);
      y = jscale(jsin(a), 0.04);
      z = jadd(jscale(u, 3), jscale(jsin(a), 0.2));
    } else {
      x = jscale(jadd(jsin(a), jscale(jsin(jscale(a, 3)), 0.3)), 0.24);
      y = jadd(jscale(jadd(jcos(a), zeros(-1)), 0.2), jscale(jsin(jscale(a, 2)), 0.05));
      z = jadd(jscale(u, 14), jscale(jsin(jscale(a, 2)), 0.6));
    }
    return [x, y, z].map(row => jscale(row, intensity));
  }
  function expeditionById(id) {
    return EXPEDITIONS.find(item => item.id === id) || LEGACY_EXPEDITIONS.find(item => item.id === id) || null;
  }
  function findExpedition(id) { return expeditionById(id) || EXPEDITIONS[0]; }

  class ExpeditionTimeline {
    constructor(id = EXPEDITIONS[0].id, options = {}) {
      options = record(options);
      this.id = findExpedition(id).id;
      this.duration = finite(options.duration, findExpedition(this.id).duration, 30, 3600);
      this.intensity = finite(options.intensity, 1, 0, 2);
      this._clock = new CompensatedClock(); this.status = 'idle';
    }
    get elapsed() { return this._clock.value; }
    get progress() { return clamp(this.elapsed / this.duration, 0, 1); }
    start(id = this.id, options = {}) {
      options = record(options);
      this.id = findExpedition(id).id;
      this.duration = finite(options.duration, findExpedition(this.id).duration, 30, 3600);
      this.intensity = finite(options.intensity, 1, 0, 2);
      this._clock = new CompensatedClock(); this.status = 'running'; return this;
    }
    advance(delta) {
      if (this.status !== 'running') return this.sample();
      this._clock.add(delta);
      if (this.elapsed >= this.duration) { this._clock = new CompensatedClock(this.duration); this.status = 'complete'; }
      return this.sample();
    }
    stop() { this.status = 'stopped'; return this; }
    seek(elapsed) {
      this._clock = new CompensatedClock(finite(elapsed, this.elapsed, 0, this.duration));
      if (this.status === 'running' || this.status === 'complete') {
        this.status = this.elapsed >= this.duration ? 'complete' : 'running';
      }
      return this.sample();
    }
    sample(elapsed = this.elapsed) { return motionPosition(this.sampleMotion(elapsed)); }
    sampleMotion(elapsed = this.elapsed) {
      return routeMotion(this.id, finite(elapsed, 0, 0, this.duration), this.duration, this.intensity);
    }
    snapshot() {
      return { version: 1, id: this.id, duration: this.duration, intensity: this.intensity,
        elapsed: this.elapsed, clockError: this._clock.error, status: this.status };
    }
    restore(snapshot) {
      if (!snapshot || snapshot.version !== 1) throw new RangeError('Unsupported expedition state version.');
      if (!expeditionById(snapshot.id)) throw new RangeError('Unknown expedition identifier.');
      const duration = validNumber(snapshot.duration, 30, 3600, 'expedition duration');
      const intensity = validNumber(snapshot.intensity, 0, 2, 'expedition intensity');
      const elapsed = validNumber(snapshot.elapsed, 0, duration, 'expedition elapsed time');
      const error = validClockError(snapshot.clockError, elapsed);
      if (!['idle', 'running', 'stopped', 'complete'].includes(snapshot.status) ||
          (snapshot.status === 'complete' && elapsed !== duration) ||
          (snapshot.status === 'running' && elapsed === duration)) {
        throw new RangeError('Inconsistent saved expedition status.');
      }
      this.id = snapshot.id; this.duration = duration; this.intensity = intensity;
      this._clock = new CompensatedClock(elapsed, error); this.status = snapshot.status;
      return this;
    }
  }

  class CameraRig {
    constructor(state = {}, options = {}) {
      options = record(options);
      this._config = configFrom(state);
      this._worldClock = new CompensatedClock(options.simTime);
      this._cameraClock = new CompensatedClock(options.cameraTime === undefined ? options.simTime : options.cameraTime);
      this.manual = copyManual(options.manual);
      this.locked = Boolean(options.locked); this.paused = Boolean(options.paused);
      this.expedition = new ExpeditionTimeline(); this._route = null;
      const automatic = targetSample(this._config, this.cameraTime);
      const total = copyPose(options.pose, { x: automatic.x + this.manual.x, y: automatic.y + this.manual.y,
        logZoom: automatic.logZoom + this.manual.zoom });
      const initial = stationary({ x: total.x - this.manual.x, y: total.y - this.manual.y,
        logZoom: total.logZoom - this.manual.zoom });
      this._segment = makeSegment(this._config, this.cameraTime, [0, 0, 0], initial);
    }
    get simTime() { return this._worldClock.value; }
    get cameraTime() { return this._cameraClock.value; }
    _motion() {
      if (!this._route) return segmentMotion(this._segment);
      const route = this._route, particular = this.expedition.sampleMotion();
      for (let i = 0; i < 3; i += 1) particular[i][0] += route.anchor[i];
      return addCorrection(particular, route.coefficients, route.clock.value, route.rate);
    }
    pose(out = {}) {
      const motion = this._motion();
      out.x = finite(motion[0][0] + this.manual.x); out.y = finite(motion[1][0] + this.manual.y);
      out.logZoom = finite(motion[2][0] + this.manual.zoom); return out;
    }
    motion() {
      const out = this._motion();
      out[0][0] += this.manual.x; out[1][0] += this.manual.y; out[2][0] += this.manual.zoom; return out;
    }
    advance(delta) { return this.paused ? this.pose() : this._advance(delta); }
    step(delta = 1 / 60) { return this._advance(delta); }
    _advance(delta) {
      const amount = seconds(delta); this._worldClock.add(amount);
      if (!this.locked) {
        this._cameraClock.add(amount);
        if (this._route) { this.expedition.advance(amount); this._route.clock.add(amount); }
        else this._segment.clock.add(amount);
      }
      return this.pose();
    }
    setPaused(value) { this.paused = Boolean(value); return this.paused; }
    setLocked(value) {
      const next = Boolean(value);
      if (this.locked && !next) {
        // Resume from rest without catching up to the independently moving world.
        const initial = stationary(motionPosition(this._motion()));
        if (this._route) this._setRouteCorrection(initial);
        else {
          const target = this._segment.model.map(item => evaluateAxis(item, this._segment.clock.value)[0]);
          const raw = targetModel(this._config, this.cameraTime).map(item => evaluateAxis(item, 0)[0]);
          this._segment = makeSegment(this._config, this.cameraTime, target.map((v, i) => v - raw[i]), initial);
        }
      }
      this.locked = next; return this.locked;
    }
    reconfigure(state) {
      const next = configFrom(state);
      if (sameConfig(next, this._config)) return this.pose();
      const initial = this._motion(), previous = this._config;
      this._config = next;
      if (this._route) this._setRouteCorrection(initial);
      else {
        const target = this._segment.model.map(item => evaluateAxis(item, this._segment.clock.value)[0]);
        const raw = targetModel(next, this.cameraTime).map(item => evaluateAxis(item, 0)[0]);
        const explicit = [next.params.centerX - previous.params.centerX, next.params.centerY - previous.params.centerY,
          next.params.zoomBase - previous.params.zoomBase];
        this._segment = makeSegment(next, this.cameraTime, target.map((v, i) => v - raw[i] + explicit[i]), initial);
      }
      return this.pose();
    }
    panPixels(dx, dy, canvasHeight, worldPerScreen = 2.2) {
      const height = finite(canvasHeight, 1, 1, 1e7), scale = finite(worldPerScreen, 2.2, 0, MAX_VALUE);
      this.manual.x = finite(this.manual.x - finite(dx) / height * scale);
      this.manual.y = finite(this.manual.y + finite(dy) / height * scale); return this.pose();
    }
    zoom(delta) { this.manual.zoom = finite(this.manual.zoom + finite(delta)); return this.pose(); }
    recenter() { this.manual = { x: 0, y: 0, zoom: 0 }; return this.pose(); }
    reset(state = this._config) { Object.assign(this, new CameraRig(state, { paused: this.paused })); return this.pose(); }
    startExpedition(id, options = {}) {
      const sampled = this._motion();
      const initial = this.paused || this.locked ? stationary(motionPosition(sampled)) : sampled;
      this.expedition.start(id, options);
      const rate = this._config.params.cameraLag * 4;
      // V2 entries coast into their route instead of moving forward then
      // decaying backward toward the point where Start was pressed.
      const anchor = initial.map(row => row[0] + (this.expedition.id.endsWith('-v2')
        ? 3 * row[1] / rate + 3 * row[2] / (rate * rate) + row[3] / (rate * rate * rate) : 0));
      this._route = { anchor }; this._setRouteCorrection(initial); return this.pose();
    }
    _setRouteCorrection(initial) {
      const particular = this.expedition.sampleMotion();
      for (let i = 0; i < 3; i += 1) particular[i][0] += this._route.anchor[i];
      this._route.rate = this._config.params.cameraLag * 4;
      this._route.originElapsed = this.expedition.elapsed;
      this._route.clock = new CompensatedClock();
      this._route.initial = initial.map(row => row.slice());
      this._route.coefficients = correction(initial, particular, this._route.rate);
    }
    stopExpedition() {
      if (!this._route) { this.expedition.stop(); return this.pose(); }
      const sampled = this._motion();
      const initial = this.paused || this.locked ? stationary(motionPosition(sampled)) : sampled;
      this._segment = continuingSegment(this._config, this.cameraTime, initial);
      this.expedition.stop(); this._route = null; return this.pose();
    }
    seekExpedition(elapsed) {
      if (!this._route) return this.pose();
      this.expedition.seek(elapsed);
      const target = this.expedition.sampleMotion();
      for (let i = 0; i < 3; i += 1) target[i][0] += this._route.anchor[i];
      this._setRouteCorrection(target); return this.pose();
    }
    configureExpedition(options = {}) {
      options = record(options);
      const initial = this._motion(), progress = this.expedition.progress;
      this.expedition.duration = finite(options.duration, this.expedition.duration, 30, 3600);
      this.expedition.intensity = finite(options.intensity, this.expedition.intensity, 0, 2);
      this.expedition.seek(progress * this.expedition.duration);
      if (this._route) {
        const target = this.expedition.sampleMotion();
        this._route.anchor = initial.map((row, i) => row[0] - target[i][0]); this._setRouteCorrection(initial);
      }
      return this.pose();
    }
    snapshot() {
      const segment = this._segment;
      return {
        version: VERSION, simTime: this.simTime, worldClockError: this._worldClock.error,
        cameraTime: this.cameraTime, cameraClockError: this._cameraClock.error,
        manual: { ...this.manual }, locked: this.locked, paused: this.paused,
        configuration: { cameraMode: this._config.cameraMode, params: { ...this._config.params } }, pose: this.pose(),
        segment: { configuration: { cameraMode: segment.config.cameraMode, params: { ...segment.config.params } },
          phaseTime: segment.phaseTime, elapsed: segment.clock.value, clockError: segment.clock.error,
          offset: segment.offset.slice(), initial: segment.initial.map(row => row.slice()) },
        expedition: this.expedition.snapshot(),
        route: this._route ? { anchor: this._route.anchor.slice(), originElapsed: this._route.originElapsed,
          correctionElapsed: this._route.clock.value, clockError: this._route.clock.error,
          initial: this._route.initial.map(row => row.slice()) } : null
      };
    }
    restore(snapshot, state) {
      if (!snapshot || snapshot.version !== VERSION) throw new RangeError('Unsupported navigation state version.');
      const configuration = validConfig(snapshot.configuration);
      if (state !== undefined && !sameConfig(configuration, configFrom(state))) {
        throw new RangeError('Saved navigation configuration does not match explorer camera settings.');
      }
      validNumber(snapshot.simTime, 0, MAX_VALUE, 'world time');
      validNumber(snapshot.cameraTime, 0, MAX_VALUE, 'camera time');
      const worldError = validClockError(snapshot.worldClockError, snapshot.simTime);
      const cameraError = validClockError(snapshot.cameraClockError, snapshot.cameraTime);
      const next = new CameraRig(configuration, { simTime: snapshot.simTime, cameraTime: snapshot.cameraTime,
        manual: snapshot.manual, locked: snapshot.locked, paused: snapshot.paused, pose: snapshot.pose });
      next._worldClock.error = worldError; next._cameraClock.error = cameraError;
      const input = snapshot.segment;
      if (!input || typeof input !== 'object') throw new TypeError('Missing saved navigation segment.');
      const segmentConfig = validConfig(input.configuration);
      const offset = validVector(input.offset, 3, 'path offset');
      const initial = validMotion(input.initial);
      validNumber(input.phaseTime, 0, MAX_VALUE, 'path phase time');
      validNumber(input.elapsed, 0, MAX_VALUE, 'path elapsed time');
      const segmentError = validClockError(input.clockError, input.elapsed);
      if (!snapshot.route && (!sameConfig(segmentConfig, configuration) ||
          Math.abs(Math.min(MAX_VALUE, input.phaseTime + input.elapsed) - snapshot.cameraTime) > clockTolerance(snapshot.cameraTime))) {
        throw new RangeError('Inconsistent saved navigation segment and camera clock.');
      }
      next._segment = makeSegment(segmentConfig, input.phaseTime, offset, initial, input.elapsed, segmentError);
      if (snapshot.expedition) next.expedition.restore(snapshot.expedition);
      const routeActive = ['running', 'complete'].includes(next.expedition.status);
      if (Boolean(snapshot.route) !== routeActive) throw new RangeError('Inconsistent saved expedition path and status.');
      if (snapshot.route) {
        const inputRoute = snapshot.route;
        const anchor = validVector(inputRoute.anchor, 3, 'expedition anchor');
        const originElapsed = validNumber(inputRoute.originElapsed, 0, next.expedition.elapsed, 'expedition correction origin');
        const correctionElapsed = validNumber(inputRoute.correctionElapsed, 0, MAX_VALUE, 'expedition correction time');
        const expectedElapsed = next.expedition.elapsed - originElapsed;
        const tolerance = clockTolerance(next.expedition.elapsed);
        if ((next.expedition.status === 'running' && Math.abs(correctionElapsed - expectedElapsed) > tolerance) ||
            (next.expedition.status === 'complete' && correctionElapsed < expectedElapsed - tolerance)) {
          throw new RangeError('Inconsistent saved expedition correction clock.');
        }
        next._route = { anchor, originElapsed, initial: validMotion(inputRoute.initial), rate: next._config.params.cameraLag * 4,
          clock: new CompensatedClock(correctionElapsed, validClockError(inputRoute.clockError, correctionElapsed)) };
        const particular = next.expedition.sampleMotion(next._route.originElapsed);
        for (let i = 0; i < 3; i += 1) particular[i][0] += next._route.anchor[i];
        next._route.coefficients = correction(next._route.initial, particular, next._route.rate);
      }
      // Validate first: unknown versions or inconsistent clocks cannot half-restore the view.
      Object.assign(this, next); return this.pose();
    }
    restoreLegacy(payload, state) {
      if (!payload || payload.version !== 1) throw new RangeError('Unsupported legacy explorer state version.');
      const restored = new CameraRig(state || payload.explorer, { simTime: payload.simTime, cameraTime: payload.simTime,
        manual: payload.manual, locked: payload.cameraLocked, paused: payload.paused, pose: payload.camera });
      if (restored.locked) {
        // V1 did not store a separate camera clock. Anchor its frozen pose so
        // unlocking cannot chase the world time accumulated while it was locked.
        const initial = stationary(motionPosition(restored._motion()));
        const raw = targetModel(restored._config, restored.cameraTime).map(item => evaluateAxis(item, 0)[0]);
        restored._segment = makeSegment(restored._config, restored.cameraTime,
          initial.map((row, i) => row[0] - raw[i]), initial);
      }
      Object.assign(this, restored); return this.pose();
    }
  }

  class FrameClock {
    constructor(options = {}) {
      options = record(options);
      this.maxGap = finite(options.maxGap, 2, 0.1, 60); this.lastNow = null;
      this.droppedSeconds = 0; this.discontinuities = 0;
    }
    reset(now) { this.lastNow = Number.isFinite(Number(now)) ? Number(now) : null; }
    tick(now, options = {}) {
      options = record(options);
      const current = Number(now);
      if (options.hidden || !Number.isFinite(current)) {
        this.lastNow = null; return { dt: 0, rawDt: 0, discontinuity: true };
      }
      if (this.lastNow === null) { this.lastNow = current; return { dt: 0, rawDt: 0, discontinuity: false }; }
      const rawDt = (current - this.lastNow) / 1000; this.lastNow = current;
      if (rawDt < 0 || rawDt > this.maxGap) {
        this.droppedSeconds += Math.max(0, rawDt); this.discontinuities += 1;
        return { dt: 0, rawDt, discontinuity: true };
      }
      return { dt: rawDt, rawDt, discontinuity: false };
    }
  }

  return Object.freeze({ VERSION, MAX_VALUE, CAMERA_LIMITS, EXPEDITIONS, LEGACY_EXPEDITIONS, expeditionById, CameraRig,
    ExpeditionTimeline, FrameClock, targetSample });
});
