// Glimm: the About transition (Sasha 2026-11-29). Reference: snts.im playground → about, "just not colourful". Then:
// the ripple variant was rejected ("keep the prev version but more bubbly, glitchy, futuristic"); the curve wipe that
// replaced it moved to page entry (js/curveWipe.js) and this band came back for About ("on the about return the prev
// version").
//
// A band of brushed silver sweeps left to right in WebGL and the About overlay is revealed behind its crest; the crest
// is the reveal's edge, so the dark page turning into the light About page never flashes. On top of the reference band:
//   bubbly     soft bulges drift along the crest, and lens-like bubbles (dark rim, white ring, highlight, so they read on
//              dark and on paper) form at it, swell and pop
//   glitchy    32 slices of the edge tear sideways in 66ms steps (strongest mid-sweep), with pixel-block artifacts in torn
//              rows and a faint flicker; the reveal polygon reads the same tear offsets, so the page tears with the band
//   futuristic a thin laser line on the leading edge, scanlines across the band, a faint HUD grid in the wash
// Everything is one neutral grey ramp plus white highlights: no hue. Closing runs the band back right to left. The About
// type decodes behind the crest (js/decode.js), or rises with its line masks (js/lineMask.js) without it.
//
//   Glimm.reveal(overlay, 'open' | 'close', { onDone, rise: elements })
//     → true if it ran; false means "use your fallback" (no WebGL, reduced motion). Callers keep their old circle.
//   Glimm.sweep({ rect: () => DOMRect, ms, outro, axis: 'x' | 'y', flip, swell, onFrame(pos, t, rows), onSwept,
//                 onFade(alpha, t), onDone })
//     the same band, inside one box (the home's work index switches projects with it, 2026-12-02). axis 'x' runs left to
//     right like About; 'y' runs bottom to top, and flip reverses either (top to bottom). The caller draws its own reveal
//     from onFrame: pos is the crest along the axis (from -0.25 to 1.25), t the band's clock and rows the 32 tear offsets
//     across it (from the bottom for 'x', from the left for 'y'), as the shader reads them. swell (default 1) adds a
//     wave that runs along the crest; onFade reports the band fading out after the crest has left. A sweep is calmer than
//     About's reveal (Sasha 12-02, "smoother"): sine pace over 1.15s, tears at half strength every 110ms, 1.5x resolution.
//     → { crestAt(x) } (ms until the crest reaches x, 0..1 of the box), or false: use your fallback.
(function () {
    'use strict';
    if (window.Glimm) return;

    var ROWS = 32;   // glitch slices, top to bottom
    var VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';
    var FRAG = [
        'precision highp float;',
        'uniform vec2 uRes; uniform float uTime; uniform float uPos; uniform float uAlpha; uniform float uFade;',
        'uniform float uGlitch; uniform float uStep; uniform float uShift; uniform float uRow[' + ROWS + '];',
        'uniform float uAxis; uniform float uFlip;',   // the sweep's axis (0 across, 1 up) and direction (1 = reversed)
        'uniform float uSwell;',                        // a sweep's travelling wave along the crest (0 for About's reveal)
        '#define PI 3.14159265359',
        'float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); }',
        'float grey(float t){ return 0.80 + 0.20 * cos(2.0 * PI * t); }',
        'float wave(float c, float t){ return sin(c*6.0 + t*1.3)*0.020 + sin(c*13.0 - t*0.9 + 1.4)*0.012 + sin(c*21.0 + t*1.7 + 2.6)*0.006; }',
        // a sweep's swell: a bigger, quicker wave that runs along the crest (Sasha 12-02: "add some wave effect")
        'float swell(float c, float t){ return uSwell * (sin(c*5.0 - t*3.0)*0.045 + sin(c*11.0 + t*2.2 + 1.2)*0.015); }',
        // bubbly: four soft bulges drifting up and down the crest (same constants in JS, for the reveal edge)
        'float bump(float c, float m, float w, float a){ float z = (c - m) / w; return a * exp(-z * z); }',
        'float bulge(float c, float t){',
        '  return bump(c, 0.5 + 0.45*sin(t*0.9 + 0.3), 0.07, 0.055) + bump(c, 0.5 + 0.45*sin(t*1.3 + 2.1), 0.10, 0.045)',
        '       + bump(c, 0.5 + 0.45*sin(t*0.7 + 4.0), 0.05, 0.060) + bump(c, 0.5 + 0.45*sin(t*1.1 + 5.3), 0.12, 0.035); }',
        'void main(){',
        '  vec2 uv = gl_FragCoord.xy / uRes;',
        '  float aspect = uRes.x / uRes.y;',
        '  float vert = step(0.5, uAxis);',
        '  float axis = mix(uv.x, uv.y, vert), cross = mix(uv.y, uv.x, vert);',
        '  axis = mix(axis, 1.0 - axis, step(0.5, uFlip));',
        '  float sa = mix(aspect, 1.0, vert), sc = mix(1.0, aspect, vert);',   // bubbles stay round: both in heights
        '  int row = int(floor(clamp(cross, 0.0, 0.9999) * ' + ROWS + '.0));',
        '  float tear = 0.0;',
        '  for (int i = 0; i < ' + ROWS + '; i++) { if (i == row) tear = uRow[i]; }',
        '  float edge = uPos + wave(cross, uTime) + bulge(cross, uTime) + swell(cross, uTime) + tear;',
        '  float d = axis - edge;',                                            // < 0 behind the crest (revealed)
        '  float band = exp(-d * d * 14.0);',
        '  float slope = -2.0 * d * 14.0 * band;',
        '  vec3 N = normalize(vec3(-slope * 0.18, 0.0, 1.0));',
        '  float trail = pow(clamp(0.5 - d * 1.3, 0.0, 1.0), 2.5) * 0.16;',
        '  float vfade = smoothstep(0.0, 0.015, cross) * smoothstep(1.0, 0.985, cross);',
        // futuristic: scanlines across the band, a laser line on the edge, a faint grid in the wash
        '  float scan = 0.86 + 0.14 * step(0.5, fract(mix(gl_FragCoord.y, gl_FragCoord.x, vert) / 3.0));',
        '  float laser = exp(-d * d * 9000.0);',
        '  vec2 g = abs(fract(gl_FragCoord.xy / 28.0) - 0.5);',
        '  float grid = (1.0 - smoothstep(0.0, 0.035, min(g.x, g.y))) * smoothstep(0.0, -0.08, d) * smoothstep(-0.6, -0.1, d) * 0.10;',
        // glitchy: pixel blocks in torn rows, around the crest
        '  float blocks = 0.0;',
        '  if (abs(tear) > 0.0001) { float bx = floor(axis * 48.0); float h = hash(bx * 7.13 + float(row) * 31.7 + uStep * 3.1);',
        '    blocks = step(0.72, h) * smoothstep(0.22, 0.0, abs(d + 0.04)) * 0.55; }',
        '  float flick = 0.94 + 0.06 * hash(uStep * 1.7);',
        // bubbly: lens bubbles born at the crest that swell and pop
        '  vec2 p = vec2(axis * sa, cross * sc);',
        '  float bub = 0.0, bubHi = 0.0, bubDark = 0.0;',
        // bubbles sit from 0.07 behind the crest to 0.19 ahead of it: skip their loop everywhere else (most of the frame)
        '  float d0 = axis - (uPos + wave(cross, uTime) + bulge(cross, uTime) + swell(cross, uTime));',
        '  if (d0 > -0.1 && d0 < 0.25)',
        '  for (int i = 0; i < 22; i++) {',
        '    float fi = float(i);',
        '    float life = fract(uTime * (0.55 + 0.5 * hash(fi + 3.0)) + hash(fi + 7.0));',
        '    float cy = hash(fi + 1.0);',
        '    float bxp = uPos + wave(cy, uTime) + bulge(cy, uTime) + swell(cy, uTime) + (hash(fi + 5.0) * 0.10 - 0.02) + life * 0.06;',
        '    vec2 c = vec2(bxp * sa, (cy + life * 0.03) * sc);',
        '    float r = (0.012 + 0.036 * hash(fi + 9.0)) * (0.35 + 0.65 * life);',
        '    float dist = length(p - c);',
        '    float fade = pow(1.0 - life, 1.4) * smoothstep(0.0, 0.12, life);',
        '    float px = 1.0 / uRes.y;',
        '    float rim = 1.0 - smoothstep(0.0, 1.4 * px, abs(dist - r));',
        '    float ring = 1.0 - smoothstep(0.0, 1.4 * px, abs(dist - (r - 2.2 * px)));',
        '    float fill = (1.0 - smoothstep(r * 0.55, r, dist)) * 0.16;',
        '    float spot = 1.0 - smoothstep(0.0, r * 0.28, length(p - c - vec2(-r * 0.38, r * 0.38)));',
        '    bub += (ring * 0.85 + fill) * fade; bubHi += spot * fade * 0.9; bubDark += rim * fade * 0.55;',
        '  }',
        '  float intensity = (max(band * 0.95, trail) * scan + grid + blocks + bub * 0.85) * flick;',
        '  float t = N.x * 0.45 + axis * 1.4 + cross * 0.35 + uShift + uTime * 0.04;',
        '  vec3 col = vec3(grey(t));',
        '  vec3 L = normalize(vec3(0.35, 0.55, 0.9)); vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));',
        '  float fres = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);',
        '  float spec = pow(clamp(dot(N, H), 0.0, 1.0), 80.0);',
        '  float env = vfade * uAlpha * uFade;',
        '  float bodyA = min(intensity, 1.0) * env;',
        '  float hi = band * env * 0.55;',
        '  float darkA = min(bubDark, 0.6) * env;',
        '  vec3 rgb = col * bodyA + (col * fres * 0.55 + vec3(spec) * 1.1) * hi + vec3(1.0) * (laser * 0.9 + bubHi) * env + vec3(0.12) * darkA;',
        '  gl_FragColor = vec4(rgb, min(bodyA + (fres * 0.4 + spec * 0.9) * hi + (laser * 0.9 + bubHi) * env + darkA, 1.0));',
        '}'
    ].join('\n');

    // Travel eases in and out (1.15s): the band is also the reveal's edge, and the reference's easeOutQuart crossed 80%
    // of the screen in 200ms.
    var SWEEP_MS = 1150, OUTRO_MS = 650, START = -0.25, END = 1.25, STEP_MS = 66;
    var easeInOutCubic = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
    var easeInOutSine = function (x) { return -(Math.cos(Math.PI * x) - 1) / 2; };   // a sweep's softer pace
    var wave = function (c, t) { return Math.sin(c * 6 + t * 1.3) * 0.020 + Math.sin(c * 13 - t * 0.9 + 1.4) * 0.012 + Math.sin(c * 21 + t * 1.7 + 2.6) * 0.006; };
    var bump = function (c, m, w, a) { var z = (c - m) / w; return a * Math.exp(-z * z); };
    var bulge = function (c, t) {
        return bump(c, 0.5 + 0.45 * Math.sin(t * 0.9 + 0.3), 0.07, 0.055) + bump(c, 0.5 + 0.45 * Math.sin(t * 1.3 + 2.1), 0.10, 0.045)
             + bump(c, 0.5 + 0.45 * Math.sin(t * 0.7 + 4.0), 0.05, 0.060) + bump(c, 0.5 + 0.45 * Math.sin(t * 1.1 + 5.3), 0.12, 0.035);
    };

    var gl = null, canvas = null, U = {}, failed = false, t0 = performance.now(), shift = Math.random() * 0.4;
    var run = null, rows = new Float32Array(ROWS), stepN = -1;
    var box = null;   // a sweep's box (sweep()); null = the whole window (reveal())
    var dirn = { axis: 0, flip: 0, swell: 0 };
    var pace = { step: STEP_MS, tear: 1, dpr: 2 };   // a sweep runs calmer (fewer, smaller tears) and at a lighter resolution   // a sweep's axis, direction and swell; reveal() is across, left to right, no swell

    function init() {
        if (gl || failed) return !!gl;
        try {
            canvas = document.createElement('canvas');
            canvas.setAttribute('aria-hidden', 'true');
            canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100000;display:none;';
            gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true });
            if (!gl) throw new Error('no webgl');
            var sh = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
            var prog = gl.createProgram();
            gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
            gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            var a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
            ['uRes', 'uTime', 'uPos', 'uAlpha', 'uFade', 'uGlitch', 'uStep', 'uShift', 'uAxis', 'uFlip', 'uSwell'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
            U.uRow = gl.getUniformLocation(prog, 'uRow');
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            document.body.appendChild(canvas);
            return true;
        } catch (e) {
            failed = true; gl = null;
            if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
            return false;
        }
    }

    // glitch: every 66ms some rows tear sideways; how many and how far follows g (0 at the ends of the sweep, 1 mid-way)
    function tearRows(now, g) {
        var n = Math.floor(now / pace.step);
        if (n === stepN) return n;
        stepN = n;
        g *= pace.tear;
        for (var i = 0; i < ROWS; i++) rows[i] = Math.random() < 0.22 * g ? (Math.random() - 0.5) * 0.08 * g : 0;
        if (g > 0.35 && Math.random() < 0.45) rows[Math.floor(Math.random() * ROWS)] = (Math.random() < 0.5 ? -1 : 1) * (0.06 + Math.random() * 0.06) * g;   // one bigger tear
        return n;
    }

    function draw(pos, alpha, t, g, n) {
        var dpr = Math.min(window.devicePixelRatio || 1, pace.dpr);
        var bw = box ? box.width : innerWidth, bh = box ? box.height : innerHeight;
        var w = Math.max(1, Math.round(bw * dpr)), h = Math.max(1, Math.round(bh * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        var p = (pos - START) / (END - START);
        gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uTime, t); gl.uniform1f(U.uPos, pos); gl.uniform1f(U.uAlpha, alpha);
        gl.uniform1f(U.uFade, 0.25 + 0.75 * Math.min(1, 4 * p * (1 - p) * 1.5)); gl.uniform1f(U.uGlitch, g);
        gl.uniform1f(U.uStep, n % 997); gl.uniform1f(U.uShift, shift); gl.uniform1fv(U.uRow, rows);
        gl.uniform1f(U.uAxis, dirn.axis); gl.uniform1f(U.uFlip, dirn.flip); gl.uniform1f(U.uSwell, dirn.swell);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    var EMPTY = 'polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)';
    // the overlay's visible region = everything left of the crest: three points per glitch row, so torn rows step
    function clipTo(el, pos, t) {
        var pts = ['0% 0%'];
        for (var j = 0; j < ROWS; j++) {                    // j counts rows from the top; the shader's rows count from the bottom
            var tear = rows[ROWS - 1 - j], yTop = j / ROWS, yBot = (j + 1) / ROWS;
            [yTop, (yTop + yBot) / 2, yBot].forEach(function (y) {
                var c = 1 - y, x = pos + wave(c, t) + bulge(c, t) + tear;
                pts.push((x * 100).toFixed(2) + '% ' + (y * 100).toFixed(3) + '%');
            });
        }
        pts.push('0% 100%');
        el.style.clipPath = 'polygon(' + pts.join(',') + ')';
    }

    function finish(x) {
        if (!x || x.done) return;
        x.done = true; cancelAnimationFrame(x.raf);
        if (x.el) x.el.style.clipPath = x.mode === 'open' ? 'none' : EMPTY;
        if (!x.el && !x.swept && x.onSwept) { x.swept = true; x.onSwept(); }   // a sweep cut short still lands
        if (gl) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
        if (canvas) canvas.style.display = 'none';
        if (run === x) run = null;
        if (x.onDone) x.onDone();
    }

    // when the opening crest reaches x (0..1 of the width), in ms from the start of the sweep
    function crestAt(x, ms, ease) {
        ease = ease || easeInOutCubic;
        var lo = 0, hi = 1;
        for (var i = 0; i < 18; i++) { var m = (lo + hi) / 2; if (START + (END - START) * ease(m) < x) lo = m; else hi = m; }
        return lo * (ms || SWEEP_MS);
    }

    // the canvas over the box (or the whole window)
    function place() {
        var st = canvas.style;
        if (!box) { st.left = '0px'; st.top = '0px'; st.width = '100%'; st.height = '100%'; return; }
        st.left = box.left + 'px'; st.top = box.top + 'px'; st.width = box.width + 'px'; st.height = box.height + 'px';
    }

    function sweep(opts) {
        opts = opts || {};
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        if (typeof opts.rect !== 'function' || !init()) return false;
        if (run) finish(run);
        var ms = opts.ms || 1150, outroMs = opts.outro || 650;
        var ease = opts.ease === 'cubic' ? easeInOutCubic : easeInOutSine;
        var x = { el: null, mode: 'sweep', onDone: opts.onDone, onSwept: opts.onSwept, swept: false, done: false, raf: 0 };
        run = x;
        rows.fill(0); stepN = -1;
        dirn = { axis: opts.axis === 'y' ? 1 : 0, flip: opts.flip ? 1 : 0, swell: opts.swell == null ? 1 : opts.swell };
        pace = { step: 110, tear: opts.glitch == null ? 0.5 : opts.glitch, dpr: 1.5 };
        box = opts.rect(); place();
        canvas.style.display = 'block';
        var a0 = performance.now();
        var frame = function (now) {
            if (x.done) return;
            box = opts.rect(); place();
            var k = Math.min(1, (now - a0) / ms), pos = START + (END - START) * ease(k), t = (now - t0) / 1000;
            var g = Math.sin(Math.PI * k), n = tearRows(now, g);
            draw(pos, 1, t, g, n);
            if (opts.onFrame) opts.onFrame(pos, t, rows);
            if (k < 1) { x.raf = requestAnimationFrame(frame); return; }
            rows.fill(0);
            if (opts.onFrame) opts.onFrame(END, t, rows);
            if (!x.swept) { x.swept = true; if (x.onSwept) x.onSwept(); }
            var b0 = performance.now();
            var outro = function (m) {
                if (x.done) return;
                box = opts.rect(); place();
                var q = Math.min(1, (m - b0) / outroMs);
                draw(END, 1 - easeInOutCubic(q), (m - t0) / 1000, 0, stepN);
                if (opts.onFade) opts.onFade(1 - easeInOutCubic(q), (m - t0) / 1000);
                if (q < 1) x.raf = requestAnimationFrame(outro); else finish(x);
            };
            x.raf = requestAnimationFrame(outro);
        };
        x.raf = requestAnimationFrame(frame);
        return { crestAt: function (cx) { return crestAt(cx, ms, ease); } };
    }

    function reveal(el, mode, opts) {
        opts = opts || {};
        if (!el || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return false;
        if (!init()) return false;
        if (run) finish(run);
        if (window.gsap) window.gsap.killTweensOf(el);   // the old circle tween must not fight the polygon
        var open = mode !== 'close';
        var x = { el: el, mode: open ? 'open' : 'close', onDone: opts.onDone, done: false, raf: 0 };
        run = x;
        box = null; place(); dirn = { axis: 0, flip: 0, swell: 0 }; pace = { step: STEP_MS, tear: 1, dpr: 2 };
        var from = open ? START : END, to = open ? END : START;
        rows.fill(0); stepN = -1;
        canvas.style.display = 'block';
        clipTo(el, from, (performance.now() - t0) / 1000);
        // the About type rises from its masks (letters for "about me", lines for the rest) once the band has passed the left column
        // (since 2026-11-30) the About type decodes behind the crest (js/decode.js): each letter scrambles until the band
        // has passed it, then locks in. LineMask's rise stays as the fallback when decode.js isn't on the page.
        if (window.Decode) window.Decode.finish();
        var type = opts.rise || el.querySelectorAll('.about-back, .about-hello h2, .about-skills, .about-block > *');
        if (open && window.Decode) window.Decode.play(type, { at: crestAt });
        else if (open && window.LineMask) window.LineMask.play(type, { delay: 380, chars: '.about-hello h2' });
        var a0 = performance.now();
        var sweep = function (now) {
            if (x.done) return;
            var k = Math.min(1, (now - a0) / SWEEP_MS), pos = from + (to - from) * easeInOutCubic(k), t = (now - t0) / 1000;
            var g = Math.sin(Math.PI * k), n = tearRows(now, g);
            draw(pos, 1, t, g, n); clipTo(el, pos, t);
            if (k < 1) { x.raf = requestAnimationFrame(sweep); return; }
            rows.fill(0);
            el.style.clipPath = open ? 'none' : EMPTY;
            var b0 = performance.now();
            var outro = function (m) {
                if (x.done) return;
                var q = Math.min(1, (m - b0) / OUTRO_MS);
                draw(to, 1 - easeInOutCubic(q), (m - t0) / 1000, 0, stepN);
                if (q < 1) x.raf = requestAnimationFrame(outro); else finish(x);
            };
            x.raf = requestAnimationFrame(outro);
        };
        x.raf = requestAnimationFrame(sweep);
        return true;
    }

    window.Glimm = { reveal: reveal, sweep: sweep, supported: function () { return init(); } };
})();
