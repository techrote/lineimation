#!/usr/bin/env python3
"""Optional Linux/Mesa GLES diagnostic; this is not browser WebGL qualification."""
import ctypes as C
import hashlib
import json
import os
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts" / "experiments" / "bloom-tail-mesa-results.json"
os.environ.setdefault("LIBGL_ALWAYS_SOFTWARE", "1")
os.environ.setdefault("LP_NUM_THREADS", "1")
data = json.loads(subprocess.check_output(["node", "-e", r"""
const E=require('./src/explorer-core.js'),G=require('./src/geometry.js'),S=require('./src/shaders.js'),R=require('./src/render-pipeline.js');
const params={};for(const[key,spec]of Object.entries(E.PARAMETER_SPECS))params[key]=spec.max;
const phases=R.phaseSignals(params,1e7);
const uniforms={uResolution:[2,2],uTime:1e7,uCenter:[1e6,-1e6],uLogZoom:14,uFractalMode:0,uIterations:params.iterations,uDebugMode:4,uDetail:0,
uDomainPhases:[...phases.domain],uEvolutionPhases:[...phases.evolution],uParameterPhases:[...phases.parameter],uMaterialPhases:[...phases.material],uPaletteTime:[...phases.palette],uGeometryPhases:[...G.phaseInfo(params,1e7)]};
for(const[key,value]of Object.entries(params))uniforms['u'+key[0].toUpperCase()+key.slice(1)]=value;
const options={mode:'stable',samples:1,material:'luminous',geometry:G};
console.log(JSON.stringify({vertex:S.VERTEX,generic:S.buildFragment(options),specialized:S.buildFragment({...options,family:0}),params,uniforms}));
"""], cwd=ROOT, text=True))

E, G = C.CDLL("libEGL.so.1"), C.CDLL("libGLESv2.so.2")
I, U, P, F = C.c_int, C.c_uint, C.c_void_p, C.c_float


def bind(library, name, result, arguments):
    function = getattr(library, name)
    function.restype, function.argtypes = result, arguments
    return function


getproc = bind(E, "eglGetProcAddress", P, [C.c_char_p])
platform_display = C.CFUNCTYPE(P, U, P, C.POINTER(I))(getproc(b"eglGetPlatformDisplayEXT"))
display = platform_display(0x31DD, None, None)  # EGL_PLATFORM_SURFACELESS_MESA
assert bind(E, "eglInitialize", U, [P, C.POINTER(I), C.POINTER(I)])(display, C.byref(I()), C.byref(I()))
assert bind(E, "eglBindAPI", U, [U])(0x30A0)  # OpenGL ES
attributes = (I * 13)(0x3033, 1, 0x3040, 0x40, 0x3024, 8, 0x3023, 8, 0x3022, 8, 0x3021, 8, 0x3038)
config, count = P(), I()
assert bind(E, "eglChooseConfig", U, [P, C.POINTER(I), C.POINTER(P), I, C.POINTER(I)])(display, attributes, C.byref(config), 1, C.byref(count)) and count.value
surface = bind(E, "eglCreatePbufferSurface", P, [P, P, C.POINTER(I)])(display, config, (I * 5)(0x3057, 2, 0x3056, 2, 0x3038))
context = bind(E, "eglCreateContext", P, [P, P, P, C.POINTER(I)])(display, config, None, (I * 3)(0x3098, 3, 0x3038))
assert bind(E, "eglMakeCurrent", U, [P, P, P, P])(display, surface, surface, context)
get_string = bind(G, "glGetString", C.c_char_p, [U])
report = {"schema": 1, "evidenceKind": "Actual native GLES 3 on a surfaceless Mesa context; not Firefox/WebGL qualification.",
          "device": get_string(0x1F01).decode(), "version": get_string(0x1F02).decode(),
          "sourceCommit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
          "trackedChanges": subprocess.check_output(["git", "diff", "--name-only", "HEAD"], cwd=ROOT, text=True).strip().splitlines(),
          "parameters": data["params"], "uniforms": data["uniforms"], "cases": []}
create_shader = bind(G, "glCreateShader", U, [U])
shader_source = bind(G, "glShaderSource", None, [U, I, C.POINTER(C.c_char_p), C.POINTER(I)])
compile_shader = bind(G, "glCompileShader", None, [U])
get_shader = bind(G, "glGetShaderiv", None, [U, U, C.POINTER(I)])
shader_log = bind(G, "glGetShaderInfoLog", None, [U, I, C.POINTER(I), C.c_char_p])


def shader(kind, source):
    handle, text = create_shader(kind), C.c_char_p(source.encode())
    shader_source(handle, 1, C.byref(text), None)
    compile_shader(handle)
    valid = I()
    get_shader(handle, 0x8B81, C.byref(valid))
    if not valid.value:
        message = C.create_string_buffer(10000)
        shader_log(handle, 10000, None, message)
        raise RuntimeError(message.value.decode())
    return handle


vertex = shader(0x8B31, data["vertex"])
original = data["generic"]
assert "exp(-min(80.0, 5.5 * ring))" in original, "The bounded production exponential was not found."
unsafe = original.replace("exp(-min(80.0, 5.5 * ring))", "exp(-5.5 * ring)").replace("exp(-min(80.0, trap * 9.0))", "exp(-trap * 9.0)")
variants = {"bounded-generic": original, "bounded-specialized": data["specialized"], "unbounded-negative-control": unsafe,
            "energy-only-bound": unsafe.replace("exp(-5.5 * ring)", "exp(-min(80.0, 5.5 * ring))"),
            "shape-only-bound": unsafe.replace("exp(-trap * 9.0)", "exp(-min(80.0, trap * 9.0))")}
try:
    bind(G, "glViewport", None, [I, I, I, I])(0, 0, 2, 2)
    for name, source in variants.items():
        fragment = shader(0x8B30, source)
        program = bind(G, "glCreateProgram", U, [])()
        attach = bind(G, "glAttachShader", None, [U, U])
        attach(program, vertex)
        attach(program, fragment)
        bind(G, "glLinkProgram", None, [U])(program)
        linked = I()
        bind(G, "glGetProgramiv", None, [U, U, C.POINTER(I)])(program, 0x8B82, C.byref(linked))
        assert linked.value, "Native diagnostic program failed to link."
        bind(G, "glUseProgram", None, [U])(program)
        for uniform, value in data["uniforms"].items():
            location = bind(G, "glGetUniformLocation", I, [U, C.c_char_p])(program, uniform.encode())
            if location < 0:
                continue
            if uniform in ["uFractalMode", "uIterations", "uDebugMode", "uDetail"]:
                bind(G, "glUniform1i", None, [I, I])(location, int(value))
            elif isinstance(value, list):
                bind(G, "glUniform" + str(len(value)) + "f", None, [I] + [F] * len(value))(location, *value)
            else:
                bind(G, "glUniform1f", None, [I, F])(location, value)
        bind(G, "glDrawArrays", None, [U, I, I])(4, 0, 3)
        pixel = (C.c_ubyte * 4)()
        bind(G, "glReadPixels", None, [I, I, I, I, U, U, P])(0, 0, 1, 1, 0x1908, 0x1401, pixel)
        report["cases"].append({"name": name, "shaderSha256": hashlib.sha256(source.encode()).hexdigest(), "rgba": list(pixel), "finite": list(pixel) == [0, 0, 0, 255], "glError": bind(G, "glGetError", U, [])()})
        bind(G, "glDeleteProgram", None, [U])(program)
        bind(G, "glDeleteShader", None, [U])(fragment)
finally:
    bind(G, "glDeleteShader", None, [U])(vertex)
    bind(E, "eglTerminate", U, [P])(display)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
if not all(case["finite"] and not case["glError"] for case in report["cases"] if case["name"].startswith("bounded-")):
    raise SystemExit("Bounded production bloom still returned a nonfinite field.")
