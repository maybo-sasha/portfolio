// CurveWipe: how a page appears (Sasha 2026-11-29): after the loader, and on every reload. After the Codrops "Page
// Transitions in Astro with Barba.js & GSAP" demo, /works (example 3, credited to GreenSock's EaKpEpJ pen), in greys.
// (It briefly drove the About transition too; Sasha moved it here and put Glimm back on About.)
//
// The cover leaves through the top with a curved edge, the demo's two 0.5s phases: anchored to the top, its bottom edge
// bows up (sine.in), then flattens away (sine.out). The page's type rises from its masks (js/lineMask.js) as the second
// phase starts, exactly where the demo starts its text: the home intro, or a case page's hero title.
//   after the loader  the loader element itself is clipped by the curve, its counter still on it
//   on reload         the page's own black curtain (html::before, normally slid away by page-reveal) is held over the
//                     page from the first paint and clipped away by the curve instead, so nothing flashes
// Skipped with reduced motion, on a card-zoom arrival (html.instant), or when the loader runs (it calls exitLoader).
// Every shape is the same "M V Q V z" path, so tweening its two numbers replaces MorphSVG.
//
//   CurveWipe.exitLoader(loaderEl, { onHalf, onDone }) → true if it ran
(function () {
    'use strict';
    if (window.CurveWipe) return;
    var PHASE = 500;
    var root = document.documentElement;
    var reduce = function () { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; };
    var canClip = function () { return !!(window.CSS && CSS.supports && CSS.supports('clip-path', 'path("M 0 0 H 1 V 1 Z")')); };
    var sineIn = function (t) { return 1 - Math.cos(t * Math.PI / 2); };
    var sineOut = function (t) { return Math.sin(t * Math.PI / 2); };

    // the cover, in pixels: anchored to the top, bottom edge at E% with the curve's control point at C%
    function shape(E, C) {
        var w = innerWidth, h = innerHeight, e = (E / 100 * h).toFixed(1), c = (C / 100 * h).toFixed(1);
        return 'path("M 0 0 V ' + e + ' Q ' + (w / 2) + ' ' + c + ' ' + w + ' ' + e + ' V 0 Z")';
    }
    // full (100,100) → bowed (50,0) → gone (0,0); onHalf fires as the second phase starts
    function uncover(apply, onHalf) {
        return new Promise(function (done) {
            var t0 = performance.now(), half = false;
            apply(shape(100, 100));
            (function frame(now) {
                var k = (now - t0) / PHASE, E, C;
                if (k < 1) { var s = sineIn(Math.max(0, k)); E = 100 - 50 * s; C = 100 - 100 * s; }
                else { if (!half) { half = true; if (onHalf) onHalf(); } var u = sineOut(Math.min(1, k - 1)); E = 50 - 50 * u; C = 0; }
                apply(shape(E, C));
                if (k < 2) requestAnimationFrame(frame); else done();
            })(t0);
        });
    }

    // the page's type: the home intro listens for intro:go; a case page's hero title rises by letters
    var heroJobs = null;
    function prepareHero() {
        if (!window.LineMask) return;
        var h = document.querySelector('.ads-hero-tag h1, .ac-hero-tag h1');
        if (h) heroJobs = window.LineMask.prepare([h], { chars: 'h1' });
    }
    function typeIn() {
        window.dispatchEvent(new Event('intro:go'));
        if (heroJobs && window.LineMask) { window.LineMask.run(heroJobs, {}); heroJobs = null; }
    }

    function exitLoader(el, opts) {
        opts = opts || {};
        if (!el || reduce() || !canClip()) return false;
        el.style.transition = 'none';
        uncover(function (p) { el.style.clipPath = p; }, opts.onHalf).then(function () { if (opts.onDone) opts.onDone(); });
        return true;
    }

    // ── on reload: hold the curtain from the first paint, then curve it away ──
    var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    var reloaded = nav ? nav.type === 'reload' : !!(performance.navigation && performance.navigation.type === 1);
    if (reloaded && !reduce() && canClip() && !root.classList.contains('loading') && !root.classList.contains('instant')) {
        root.classList.add('curve-enter', 'curve-exit');          // curve-exit: the home intro waits for intro:go
        var started = false;
        var start = function () {
            if (started) return; started = true;
            prepareHero();
            uncover(function (p) { root.style.setProperty('--curve', p); }, typeIn).then(function () {
                root.classList.add('curve-done'); root.style.removeProperty('--curve');
            });
        };
        var ready = function () {
            var cap = new Promise(function (ok) { setTimeout(ok, 1200); });   // the type is measured in its real font
            (document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, cap]) : cap)
                .then(function () { setTimeout(start, 80); });
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
        else ready();
        setTimeout(function () { if (!started) { root.classList.add('curve-done'); } }, 4000);   // never leave the page covered
    }

    window.CurveWipe = { exitLoader: exitLoader };
})();
