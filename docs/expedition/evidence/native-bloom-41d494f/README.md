# Isolated bloom finite-value diagnostic

This is an actual native GLES 3 / Mesa llvmpipe diagnostic from a clean local
integration at commit `41d494f453e942239ea44d5b4d9a9ea684ca29ec`. Each compiled
fragment variant has a SHA-256 in `probe.json`. The later published checkpoint
combines these runtime changes with documentation and evidence; the exact-source
Firefox CI rerun remains the browser qualification gate.

At the captured maximum controls, center and time, the unchanged exponential
energy expression produced the magenta invalid-field diagnostic. Bounding only
the energy exponential fixed the field; bounding only the shape exponential
did not. Both bounded generic and specialized production shaders returned the
finite black diagnostic, with zero GL errors. The bounded tail is below
1.81e-35. The original Reference shader literal remains unchanged.

Reproduce on a system with the optional Mesa EGL/GLES libraries:

```sh
python3 scripts/probe-bloom-tail.py
```

This probe is separate from WebGL browser evidence and from physical GPU
performance. It does not substitute for the Firefox extreme-parameter test.
