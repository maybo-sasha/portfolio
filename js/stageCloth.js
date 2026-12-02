// stageCloth.js: the About page's cloth, on the work index's film (Sasha 2026-12-02: "cool effect like we have on the
// about page when we hovering on the different proj on the image").
//
// The same grid as js/aboutTexture.js (springs to rest, ties to its neighbours, damping), laid over the stage. The
// pointer pushes it aside like a lens and its movement leaves a wake that travels through the grid as a wave. The grid
// moves the picture: hoverEffect.js reads the offsets as a small texture and shifts the film by them, so the lens
// magnifies what is under the hand. The grid's dots show only where the cloth is stirred, so the film is clean at rest.
// A new project coming on sends one ripple across the film from the side the names are on (workIndex.js calls pulse).
//
// Runs only while the cloth is moving; reduced motion gets no cloth. Only on the index (html.home-index).
(function () {
    'use strict';
    const root  = document.documentElement;
    const stage = document.querySelector('.slide--work .wi-stage');
    if (!stage || !root.classList.contains('home-index')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // aboutTexture.js's grid and forces, tuned lighter (Sasha 12-02: the pointer felt "a bit heavy"). About's slow spring
    // (K .055, damping .88) took about 0.7s to settle; on a picture that reads as dragging thick cloth. A stiffer spring and
    // more damping keep the lens close to the hand and settle in about 0.2s; the wake still sends a short wave.
    const K = 0.12, C = 0.12, DAMP = 0.8, PUSH = 2.6, WAKE = 0.12;
    const MAX = 48;                                   // px of offset the texture can carry each way
    const PULSE = 13;                                // the ripple a new project sends

    const canvas = document.createElement('canvas');
    canvas.className = 'stage-cloth';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.visibility = 'hidden';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    let W = 0, H = 0, cols = 0, rows = 0, R = 0, gap = 0, dpr = 1;
    let px, py, dx, dy, vx, vy;
    const cloth = window.__stageCloth = { cols: 0, rows: 0, data: null, version: 0, max: MAX, w: 1, h: 1, pulse };

    function build() {
        const r = stage.getBoundingClientRect();
        if (!r.width) return;
        W = r.width; H = r.height;
        cols = Math.max(12, Math.round(W / 40)) + 1;
        rows = Math.max(7, Math.round((cols - 1) * H / W)) + 1;
        gap = W / (cols - 1);
        R = W * 0.24;                                  // the pointer's reach: about the share of the screen it has on About
        const n = cols * rows;
        px = new Float32Array(n); py = new Float32Array(n);
        dx = new Float32Array(n); dy = new Float32Array(n); vx = new Float32Array(n); vy = new Float32Array(n);
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = j * cols + i; px[k] = i * W / (cols - 1); py[k] = j * H / (rows - 1); }
        cloth.cols = cols; cloth.rows = rows; cloth.w = W; cloth.h = H;
        cloth.data = new Uint8Array(n * 4);
        encode();
    }

    // The offsets as a texture, one texel per dot: red = across, green = down, 128 = at rest. Rows bottom up, the way
    // WebGL reads a texture.
    function encode() {
        const d = cloth.data;
        for (let j = 0; j < rows; j++) {
            const o = (rows - 1 - j) * cols;
            for (let i = 0; i < cols; i++) {
                const k = j * cols + i, t = (o + i) * 4;
                d[t]     = Math.max(0, Math.min(255, Math.round(128 + dx[k] / MAX * 127)));
                d[t + 1] = Math.max(0, Math.min(255, Math.round(128 + dy[k] / MAX * 127)));
                d[t + 2] = 128; d[t + 3] = 255;
            }
        }
        cloth.version++;
    }

    let mx = -9999, my = -9999, mvx = 0, mvy = 0, near = false, lastMove = 0;
    function step() {
        const n = cols * rows, R2 = R * R;
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const k = j * cols + i;
                let ax = 0, ay = 0;
                if (i > 0 && i < cols - 1 && j > 0 && j < rows - 1) {
                    ax = (dx[k - 1] + dx[k + 1] + dx[k - cols] + dx[k + cols]) * 0.25 - dx[k];
                    ay = (dy[k - 1] + dy[k + 1] + dy[k - cols] + dy[k + cols]) * 0.25 - dy[k];
                }
                let fx = -K * dx[k] + C * ax, fy = -K * dy[k] + C * ay;
                if (near) {
                    const rx = px[k] + dx[k] - mx, ry = py[k] + dy[k] - my, d2 = rx * rx + ry * ry;
                    if (d2 < R2) {
                        const d = Math.sqrt(d2) || 1, f = 1 - d / R, f2 = f * f;
                        fx += (rx / d) * f2 * PUSH + mvx * f2 * WAKE;
                        fy += (ry / d) * f2 * PUSH + mvy * f2 * WAKE;
                    }
                }
                vx[k] = (vx[k] + fx) * DAMP; vy[k] = (vy[k] + fy) * DAMP;
            }
        }
        let energy = 0;
        for (let q = 0; q < n; q++) { dx[q] += vx[q]; dy[q] += vy[q]; energy += Math.abs(vx[q]) + Math.abs(vy[q]); }
        mvx *= 0.6; mvy *= 0.6;
        return energy / n;
    }

    // Dots only where the cloth is stirred or under the hand; at rest the film is clean.
    function draw(rect) {
        const w = Math.round(rect.width + 2 * gap), h = Math.round(rect.height + 2 * gap);
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
            canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
        }
        canvas.style.transform = 'translate(' + (rect.left - gap) + 'px,' + (rect.top - gap) + 'px)';
        canvas.style.visibility = 'visible';
        ctx.setTransform(dpr, 0, 0, dpr, gap * dpr, gap * dpr);
        ctx.clearRect(-gap, -gap, w, h);
        const R2 = R * R;
        for (let q = 0; q < cols * rows; q++) {
            const x = px[q] + dx[q], y = py[q] + dy[q];
            const stir = Math.min(1, (Math.abs(dx[q]) + Math.abs(dy[q])) / 14);
            let a = 0.34 * stir;
            if (near) { const rx = x - mx, ry = y - my, d2 = rx * rx + ry * ry; if (d2 < R2) a += 0.14 * (1 - Math.sqrt(d2) / R); }
            if (a < 0.015) continue;
            ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.42, a).toFixed(3) + ')';
            const s = 1.5 + 0.8 * stir;
            ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
    }

    // At rest the dot layer is switched off, not only emptied: a blended layer over the film costs the compositor a pass
    // every frame the film plays.
    function clear() {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.style.visibility = 'hidden';
    }

    const blocked = () => !!document.querySelector('.about-overlay.is-open, .zoom-overlay') || root.classList.contains('deck-held');

    let running = false;
    function frame(now) {
        const rect = stage.getBoundingClientRect();
        if (blocked() || rect.bottom < 0 || rect.top > window.innerHeight) {
            // out of sight or under a transition: let it go at rest
            dx.fill(0); dy.fill(0); vx.fill(0); vy.fill(0); near = false;
            encode(); clear(); running = false; return;
        }
        if (Math.abs(rect.width - W) > 1 || Math.abs(rect.height - H) > 1) build();
        if (near && now - lastMove > 120) { mvx = 0; mvy = 0; }
        const e = step();
        encode(); draw(rect);
        if (!near && e < 0.002) {
            dx.fill(0); dy.fill(0); vx.fill(0); vy.fill(0);
            encode(); clear(); running = false; return;
        }
        requestAnimationFrame(frame);
    }
    function wake() { if (!running && W) { running = true; requestAnimationFrame(frame); } }

    // A ripple from a point on the stage (stage px), outward: the push of one strong frame of the lens.
    function pulse(x, y) {
        if (!W || blocked()) return;
        const reach = R * 2.4, R2 = reach * reach;
        for (let k = 0; k < cols * rows; k++) {
            const rx = px[k] - x, ry = py[k] - y, d2 = rx * rx + ry * ry;
            if (d2 >= R2) continue;
            const d = Math.sqrt(d2) || 1, f = 1 - d / reach;
            vx[k] += (rx / d) * f * f * PULSE;
            vy[k] += (ry / d) * f * f * PULSE;
        }
        wake();
    }

    build();
    if (window.ResizeObserver) new ResizeObserver(() => { build(); }).observe(stage);

    window.addEventListener('pointermove', e => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        const r = stage.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top, m = R * 0.15;
        const inside = x > -m && y > -m && x < r.width + m && y < r.height + m && !blocked();
        if (inside) { if (near) { mvx = x - mx; mvy = y - my; } mx = x; my = y; lastMove = performance.now(); near = true; wake(); }
        else if (near) { near = false; wake(); }
    }, { passive: true });
    document.addEventListener('mouseleave', () => { near = false; });
})();
