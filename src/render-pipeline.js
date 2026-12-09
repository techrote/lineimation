(function (root, factory) {
  let api;
  if (typeof module === 'object' && module.exports) {
    let geometry = null;
    try { geometry = require('./geometry.js'); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
    api = factory(require('./shaders.js'), require('./explorer-core.js'), geometry);
    module.exports = api;
  } else root.LineimationRenderer = factory(root.LineimationShaders, root.LineimationExplorer, root.LineimationGeometry);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Shaders, Explorer, Geometry) {
  'use strict';

  const TAU = Math.PI * 2;
  const DEFAULT_QUALITY = Object.freeze({ mode: 'stable', samples: 1, resolutionScale: 1, material: 'luminous' });
  const FLOAT_PARAMETERS = Object.freeze([
    'power','bailout','fold','lacunarity','fractalScale','silhouetteLock','silhouetteSoftness','shapeThreshold',
    'evolveSpeed','internalRotation','writheAmount','writheScale','writheSpeed','sliceSpeed','parameterOrbit','breathe',
    'contourDensity','contourStrength','glow','recoveredMix','textureScale','textureFlow','grain','chromatic','banding',
    'palettePhase','paletteSpeed','saturation','contrast','exposure','gamma'
  ]);
  const PARAMETER_ENTRIES = Object.entries(Explorer.PARAMETER_SPECS);
  const DEFAULT_PARAMS = new Explorer.ExplorerState(0).params;
  const FLOAT_UNIFORMS = FLOAT_PARAMETERS.map(key => 'u' + key[0].toUpperCase() + key.slice(1));
  const UNIFORM_NAMES = ['uResolution','uTime','uCenter','uLogZoom','uFractalMode','uIterations','uDetail','uDebugMode',
    'uDomainPhases','uEvolutionPhases','uParameterPhases','uMaterialPhases','uPaletteTime','uGeometryPhases', ...FLOAT_UNIFORMS];
  const now = () => typeof performance !== 'undefined' ? performance.now() : Date.now();
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

  function normalizeQuality(input = {}) {
    if (!input || typeof input !== 'object') input = {};
    return {
      mode: input.mode === 'reference' ? 'reference' : 'stable',
      samples: [1,2,4].includes(Number(input.samples)) ? Number(input.samples) : 1,
      resolutionScale: clamp(finite(input.resolutionScale, 1), 0.25, 1),
      material: input.material === 'legacy' ? 'legacy' : 'luminous'
    };
  }

  function phase(time, speed, period = TAU) {
    if (!speed || !Number.isFinite(time) || !Number.isFinite(speed)) return 0;
    const timePeriod = period / Math.abs(speed);
    const product = Number.isFinite(timePeriod) ? (time % timePeriod) * speed : time * speed;
    const remainder = product % period;
    return remainder === 0 ? 0 : remainder < 0 ? remainder + period : remainder;
  }

  function phaseSignals(params, time, output) {
    const result = output || {
      domain: new Float32Array(4), evolution: new Float32Array(4),
      parameter: new Float32Array(4), material: new Float32Array(4), palette: new Float32Array(3)
    };
    const p = params || {}, t = finite(time);
    result.domain[0] = phase(t, p.internalRotation);
    result.domain[1] = phase(t, p.evolveSpeed * 0.37);
    result.domain[2] = phase(t, p.writheSpeed);
    result.domain[3] = phase(t, p.writheSpeed * 0.83);
    result.evolution[0] = phase(t, p.evolveSpeed);
    result.evolution[1] = phase(t, p.sliceSpeed);
    result.evolution[2] = phase(t, p.sliceSpeed * 0.7);
    result.evolution[3] = phase(t, p.evolveSpeed * 0.7);
    result.parameter[0] = phase(t, p.evolveSpeed * 0.71);
    result.parameter[1] = phase(t, p.evolveSpeed * 0.83);
    result.parameter[2] = phase(t, p.sliceSpeed * 0.73);
    result.parameter[3] = phase(t, 0.8);
    result.material[0] = phase(t, p.textureFlow * 0.019, 1);
    result.material[1] = phase(t, -p.textureFlow * 0.013, 1);
    result.material[2] = phase(t, 0.17);
    result.material[3] = phase(t, 1);
    result.palette[0] = phase(t, p.paletteSpeed * 0.035 * TAU);
    result.palette[1] = phase(t, p.paletteSpeed * 0.035 * TAU * 0.83);
    result.palette[2] = phase(t, p.paletteSpeed * 0.035 * TAU * 0.61);
    return result;
  }

  class SampleWindow {
    constructor(capacity = 600) {
      this.values = new Float64Array(clamp(Math.trunc(finite(capacity, 600)), 1, 3600));
      this.cursor = 0; this.count = 0;
    }
    push(value) {
      if (!Number.isFinite(value) || value < 0) return;
      this.values[this.cursor] = value;
      this.cursor = (this.cursor + 1) % this.values.length;
      this.count = Math.min(this.count + 1, this.values.length);
    }
    clear() { this.cursor = this.count = 0; }
    summary() {
      if (!this.count) return { count: 0, p50: null, p95: null, p99: null, mean: null, max: null };
      const sorted = Array.from(this.values.subarray(0, this.count)).sort((a,b) => a-b);
      const at = p => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
      return { count: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99),
        mean: sorted.reduce((sum,value) => sum+value, 0) / sorted.length, max: sorted[sorted.length-1] };
    }
  }

  class Renderer {
    constructor(canvas, options = {}) {
      if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('Renderer needs a canvas.');
      this.canvas = canvas; this.options = options; this.quality = normalizeQuality(options.quality);
      // Pixel-equivalent family compilation removes unused geometric branches.
      // The explicit false option and setSpecialization(false) retain a generic reference.
      this.specializeFamilies = options.specializeFamilies !== false;
      this.gl = options.gl || canvas.getContext('webgl2', {
        alpha:false, antialias:false, preserveDrawingBuffer:true, powerPreference:'high-performance'
      });
      if (!this.gl) throw new Error('WebGL2 is required for LINEIMATION fractal exploration.');
      this.lost = false; this.disposed = false;
      this.programs = new Map(); this.compileHistory = []; this.shaderErrors = [];
      this.cpuTimes = new SampleWindow(); this.gpuTimes = new SampleWindow();
      this.frameTimes = new SampleWindow(); this.completionTimes = new SampleWindow();
      this.frameCount = 0; this.frameTimestamp = null; this.inputCorrections = 0;
      this.contextLosses = 0; this.contextRestores = 0; this.textureUploads = 0; this.textureAllocations = 0;
      this.retainedTexture = { kind:'pixels', width:1, height:1, pixels:new Uint8Array([0,0,0,255]) };
      this.params = { ...DEFAULT_PARAMS };
      this.phases = phaseSignals(this.params, 0); this.geometryPhases = new Float32Array(4); this.scale = {};
      this._onLost = event => {
        event.preventDefault(); this.lost = true; this.contextLosses += 1; this.frameTimestamp = null;
        this.programs.clear(); this.pendingQueries.length = 0; this.queryPool.length = 0;
        this.queryCount = 0; this.lastProgram = null; this.options.onContextLost?.();
      };
      this._onRestored = () => {
        if (this.disposed) return;
        try {
          this._initializeContext(); this.lost = false; this.contextRestores += 1;
          this._restoreTexture(); this.options.onContextRestored?.();
        } catch (error) { this.lost = true; this.options.onError?.(error); }
      };
      canvas.addEventListener('webglcontextlost', this._onLost);
      canvas.addEventListener('webglcontextrestored', this._onRestored);
      this._initializeContext(); this._restoreTexture();
    }

    _initializeContext() {
      const gl = this.gl;
      this.programs.clear(); this.lastProgram = null; this.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      this.textureWidth = this.textureHeight = 0;
      this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      this.maxRenderbufferSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
      this.timerExtension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this.pendingQueries = []; this.queryPool = []; this.queryCount = 0; this.disjointCount = 0;
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      this.device = {
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        version:gl.getParameter(gl.VERSION), shadingLanguage:gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
        fragmentHighp:gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? null,
        gpuTimer:Boolean(this.timerExtension)
      };
      gl.viewport(0,0,this.canvas.width,this.canvas.height);
    }

    _compile(type, source) {
      const gl = this.gl, shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader) || 'Unknown shader compilation failure.';
        gl.deleteShader(shader);
        const error = { stage:type===gl.VERTEX_SHADER?'vertex':'fragment', log };
        this.shaderErrors.push(error); if (this.shaderErrors.length>16) this.shaderErrors.shift();
        throw new Error(error.stage + ' shader: ' + log);
      }
      return shader;
    }

    _program(family) {
      const q = this.quality, specialized = this.specializeFamilies && q.mode !== 'reference';
      const key = q.mode==='reference'?'reference:1:legacy':q.mode+':'+q.samples+':'+q.material+(specialized?':family'+family:'');
      if (this.programs.has(key)) return this.programs.get(key);
      const gl = this.gl, start = now();
      let vertex = null, fragment = null, handle = null, failed = false;
      try {
        vertex = this._compile(gl.VERTEX_SHADER, Shaders.VERTEX);
        fragment = this._compile(gl.FRAGMENT_SHADER, Shaders.buildFragment({ ...q, geometry:q.mode==='reference'?null:Geometry, family:specialized?family:undefined }));
        handle = gl.createProgram(); gl.attachShader(handle,vertex); gl.attachShader(handle,fragment); gl.linkProgram(handle);
        if (!gl.getProgramParameter(handle,gl.LINK_STATUS)) throw new Error('Shader link: '+gl.getProgramInfoLog(handle));
      } catch (error) {
        failed = true;
        this.options.onError?.(error); throw error;
      } finally {
        if (vertex) { if (handle) gl.detachShader(handle,vertex); gl.deleteShader(vertex); }
        if (fragment) { if (handle) gl.detachShader(handle,fragment); gl.deleteShader(fragment); }
        if (failed && handle) gl.deleteProgram(handle);
      }
      const uniforms = Object.create(null);
      for (const name of UNIFORM_NAMES) uniforms[name] = gl.getUniformLocation(handle,name);
      const entry = { key, handle, uniforms, parameters:new Float64Array(FLOAT_PARAMETERS.length).fill(NaN) };
      this.programs.set(key,entry);
      while (this.programs.size>4) {
        const oldestKey = this.programs.keys().next().value, oldest = this.programs.get(oldestKey);
        gl.deleteProgram(oldest.handle); this.programs.delete(oldestKey);
      }
      this.compileHistory.push({ key, milliseconds:now()-start });
      if (this.compileHistory.length>32) this.compileHistory.shift();
      return entry;
    }

    setSpecialization(enabled) { this.specializeFamilies = Boolean(enabled); }

    setQuality(quality) {
      this.quality = normalizeQuality({ ...this.quality, ...quality });
      return { ...this.quality };
    }

    resize(cssWidth=this.canvas.clientWidth, cssHeight=this.canvas.clientHeight, dpr=1, scale=this.quality.resolutionScale) {
      const width = Math.max(2,Math.floor(finite(cssWidth,2)*Math.max(0.1,finite(dpr,1))*clamp(finite(scale,1),0.25,1)));
      const height = Math.max(2,Math.floor(finite(cssHeight,2)*Math.max(0.1,finite(dpr,1))*clamp(finite(scale,1),0.25,1)));
      if (width>this.maxRenderbufferSize || height>this.maxRenderbufferSize)
        throw new RangeError('Requested render size exceeds this WebGL2 device. Reduce the explicit resolution scale.');
      if (this.canvas.width===width && this.canvas.height===height) return false;
      this.canvas.width=width; this.canvas.height=height;
      if (!this.lost) this.gl.viewport(0,0,width,height);
      return true;
    }

    _textureDimensions(width,height) {
      if (!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
          width>this.maxTextureSize||height>this.maxTextureSize||width*height>67108864)
        throw new RangeError('Detail image dimensions exceed the supported WebGL2 texture size.');
    }

    _upload(source) {
      const gl=this.gl;
      this._textureDimensions(source.width,source.height);
      if (this.lost) return;
      gl.bindTexture(gl.TEXTURE_2D,this.texture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      if (source.kind==='pixels') {
        if (this.textureWidth===source.width && this.textureHeight===source.height)
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,source.width,source.height,gl.RGBA,gl.UNSIGNED_BYTE,source.pixels);
        else {
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,source.width,source.height,0,gl.RGBA,gl.UNSIGNED_BYTE,source.pixels);
          this.textureAllocations+=1;
        }
      } else {
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source.image); this.textureAllocations+=1;
      }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      this.textureWidth=source.width; this.textureHeight=source.height; this.textureUploads+=1;
    }

    _restoreTexture() { this._upload(this.retainedTexture); }
    uploadPixels(width,height,pixels) {
      this._textureDimensions(width,height);
      if (!(pixels instanceof Uint8Array || pixels instanceof Uint8ClampedArray) || pixels.byteLength!==width*height*4)
        throw new TypeError('Detail pixels must contain exactly width × height RGBA bytes.');
      const source={ kind:'pixels',width,height,pixels:new Uint8Array(pixels) };
      this._upload(source); this.retainedTexture=source;
    }
    uploadImage(image) {
      const source={ kind:'image',width:image.naturalWidth||image.width,height:image.naturalHeight||image.height,image };
      this._upload(source); this.retainedTexture=source;
    }

    markFrame(timestamp) {
      const value=finite(timestamp,NaN);
      if (!Number.isFinite(value)) return;
      if (this.frameTimestamp!==null && value>=this.frameTimestamp) this.frameTimes.push(value-this.frameTimestamp);
      this.frameTimestamp=value;
    }
    resetFrameClock() { this.frameTimestamp=null; }
    resetTimings() {
      this.cpuTimes.clear();this.gpuTimes.clear();this.frameTimes.clear();this.completionTimes.clear();this.frameTimestamp=null;
      // An asynchronous result from the previous window must not enter a new
      // scene or warmed benchmark merely because it arrives after this reset.
      if (!this.lost && !this.disposed) {
        for (const query of this.pendingQueries) this.gl.deleteQuery(query);
        this.queryCount-=this.pendingQueries.length;this.pendingQueries.length=0;
      }
    }

    _pollQueries() {
      if (!this.timerExtension) return;
      const gl=this.gl, disjoint=gl.getParameter(this.timerExtension.GPU_DISJOINT_EXT);
      if (disjoint) {
        this.disjointCount+=1; this.gpuTimes.clear();
        // A disjoint invalidates every outstanding query, including results
        // not yet available. Do not admit them on a later non-disjoint frame.
        for (const query of this.pendingQueries) gl.deleteQuery(query);
        this.queryCount-=this.pendingQueries.length; this.pendingQueries.length=0;
      }
      while (this.pendingQueries.length) {
        const query=this.pendingQueries[0];
        if (!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) break;
        this.pendingQueries.shift();
        if (!disjoint) this.gpuTimes.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
        this.queryPool.push(query);
      }
    }
    _beginQuery() {
      if (!this.timerExtension) return null;
      this._pollQueries();
      let query=this.queryPool.pop();
      if (!query && this.queryCount<6) { query=this.gl.createQuery();this.queryCount+=1; }
      if (query) this.gl.beginQuery(this.timerExtension.TIME_ELAPSED_EXT,query);
      return query||null;
    }

    render(state,pose,time,options={}) {
      if (this.disposed||this.lost) return false;
      if (options.quality) this.setQuality(options.quality);
      const maximumFamily=Geometry?Geometry.FAMILIES.length-1:5;
      const mode=clamp(Math.trunc(finite(state?.fractalMode,0)),0,maximumFamily);
      if (this.quality.mode === 'reference' && mode >= 6) {
        throw new RangeError('Reference renderer supports only the six original families. Select Stable for this geometry.');
      }
      const entry=this._program(mode), start=now(), gl=this.gl, uniforms=entry.uniforms;
      const input=state?.params||DEFAULT_PARAMS;
      for (const [key,spec] of PARAMETER_ENTRIES) {
        const value=Number(input[key]);
        let normalized=Number.isFinite(value)?clamp(value,spec.min,spec.max):DEFAULT_PARAMS[key];
        if (spec.integer) normalized=Math.round(normalized);
        if (value!==normalized) this.inputCorrections+=1;
        this.params[key]=normalized;
      }
      const p=this.params;
      const safeTime=clamp(finite(time,0),-1e12,1e12), logZoom=clamp(finite(pose?.logZoom,0),-1e12,1e12);
      const x=clamp(finite(pose?.x,0),-1e6,1e6), y=clamp(finite(pose?.y,0),-1e6,1e6);
      if (Geometry) Geometry.scaleInfo(mode,logZoom,p.lacunarity,this.quality.mode==='reference',this.scale);
      else Object.assign(this.scale,{renderLogZoom:clamp(logZoom,-14,14),policy:'bounded'});
      if (this.lastProgram!==entry) { gl.useProgram(entry.handle);this.lastProgram=entry; }
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.uniform2f(uniforms.uResolution,this.canvas.width,this.canvas.height);
      gl.uniform2f(uniforms.uCenter,x,y);gl.uniform1f(uniforms.uTime,safeTime);
      // Original modes in Reference retain the original float-uniform/modulo path.
      gl.uniform1f(uniforms.uLogZoom,this.quality.mode==='reference' && mode<6?logZoom:this.scale.renderLogZoom);
      gl.uniform1i(uniforms.uFractalMode,mode);gl.uniform1i(uniforms.uIterations,p.iterations);
      gl.uniform1i(uniforms.uDetail,0);gl.uniform1i(uniforms.uDebugMode,clamp(Math.trunc(finite(options.debug??options.diagnostic,0)),0,4));
      for (let i=0;i<FLOAT_PARAMETERS.length;i+=1) {
        const value=p[FLOAT_PARAMETERS[i]];
        if (entry.parameters[i]!==value) { gl.uniform1f(uniforms[FLOAT_UNIFORMS[i]],value);entry.parameters[i]=value; }
      }
      if (this.quality.mode!=='reference') {
        phaseSignals(p,safeTime,this.phases);
        gl.uniform4fv(uniforms.uDomainPhases,this.phases.domain);gl.uniform4fv(uniforms.uEvolutionPhases,this.phases.evolution);
        gl.uniform4fv(uniforms.uParameterPhases,this.phases.parameter);gl.uniform4fv(uniforms.uMaterialPhases,this.phases.material);
        gl.uniform3fv(uniforms.uPaletteTime,this.phases.palette);
      }
      if (Geometry && uniforms.uGeometryPhases!==null) {
        Geometry.phaseInfo(p,safeTime,this.geometryPhases);gl.uniform4fv(uniforms.uGeometryPhases,this.geometryPhases);
      }
      const query=this._beginQuery();gl.drawArrays(gl.TRIANGLES,0,3);
      if (query) { gl.endQuery(this.timerExtension.TIME_ELAPSED_EXT);this.pendingQueries.push(query); }
      this.cpuTimes.push(now()-start);
      if (options.finish) { gl.finish();this.completionTimes.push(now()-start); }
      this.frameCount+=1;return true;
    }

    pixels() {
      const result=new Uint8Array(this.canvas.width*this.canvas.height*4);
      this.gl.readPixels(0,0,this.canvas.width,this.canvas.height,this.gl.RGBA,this.gl.UNSIGNED_BYTE,result);
      return result;
    }
    diagnostics() {
      if (!this.lost&&!this.disposed) this._pollQueries();
      const cadence=this.frameTimes.summary();
      return {
        device:{...this.device},quality:{...this.quality},specialized:this.specializeFamilies && this.quality.mode!=='reference',effectiveSamples:this.quality.mode==='reference'?1:this.quality.samples,
        width:this.canvas.width,height:this.canvas.height,scale:{...this.scale},frameCount:this.frameCount,
        achievedFPS:cadence.mean>0?1000/cadence.mean:null,frameIntervals:cadence,cpuSubmission:this.cpuTimes.summary(),
        gpuDraw:this.gpuTimes.summary(),submitAndFinishCall:this.completionTimes.summary(),
        timingNotes:{submitAndFinishCall:'CPU wall time through gl.finish(); not proof of backend GPU completion. Qualification uses explicit pixel readback.',
          frameIntervals:'RAF timestamps at draw submission; achievedFPS describes submitted draws, not GPU completion or physical presentation.'},
        compileHistory:this.compileHistory.map(entry=>({...entry})),shaderErrors:this.shaderErrors.map(entry=>({...entry})),
        contextLosses:this.contextLosses,contextRestores:this.contextRestores,lost:this.lost,inputCorrections:this.inputCorrections,
        timerDisjoints:this.disjointCount,
        resources:{textures:this.disposed||this.lost?0:1,programs:this.programs.size,timerQueries:this.queryCount,
          pendingQueries:this.pendingQueries.length,timingCapacity:this.frameTimes.values.length,textureUploads:this.textureUploads,
          textureAllocations:this.textureAllocations,retainedTextureBytes:this.retainedTexture?this.retainedTexture.width*this.retainedTexture.height*4:0}
      };
    }
    dispose() {
      if (this.disposed) return;
      const gl=this.gl;
      this.canvas.removeEventListener('webglcontextlost',this._onLost);this.canvas.removeEventListener('webglcontextrestored',this._onRestored);
      if (!this.lost) {
        for (const entry of this.programs.values()) gl.deleteProgram(entry.handle);
        for (const query of this.pendingQueries) gl.deleteQuery(query);
        for (const query of this.queryPool) gl.deleteQuery(query);
        gl.deleteTexture(this.texture);
      }
      this.programs.clear();this.pendingQueries.length=this.queryPool.length=0;this.queryCount=0;
      this.retainedTexture=null;this.lastProgram=null;this.disposed=true;
    }
  }
  return Object.freeze({Renderer,DEFAULT_QUALITY,normalizeQuality,phaseSignals,SampleWindow});
});

