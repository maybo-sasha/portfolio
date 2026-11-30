// Decode: the About type decodes while the Glimm band passes (Sasha 2026-11-30, "same effect with the typography as
// the hover on the buttons" of psychoactive.co.nz/contact, "during the transition"). There, each letter of a label
// flickers through random glyphs every 30-60ms and the letters lock in left to right; the width never moves.
//
// Here nothing moves at all. The real text stays exactly as it is and only loses its fill; a layer over it draws every
// letter at its measured position, as a random glyph until it locks, then as itself. Wrapping letters in spans was
// tried first and dropped: even plain spans change the kerning (lines ran up to 0.6px wider), so the text nudged when it
// came back. Each letter locks shortly after the band's crest has passed it (glimm.js says when), left to right across
// its line, each line a beat after the one above. Then the layer goes and the real text shows on the same pixels.
//
//   Decode.play(elements, { at: xFraction => ms, hold }) → true if it ran
//   Decode.finish()   lock everything now and show the real text (called before any new reveal)
(function () {
    'use strict';
    if (window.Decode) return;
    var GLYPHS = '!#$%&*+-/0123456789:;<=>?@[]_{}|~ABCDEFGHKMNRSTUVXYZ';
    var LAG = 170;       // after the crest passes, a letter keeps scrambling this long at least
    var SPREAD = 320;    // first to last letter of a line
    var LINE = 35;       // each line starts a beat after the one above
    var JITTER = 110;    // so letters don't lock in a perfect row
    var FONT = ['fontStyle', 'fontWeight', 'fontSize', 'fontFamily', 'fontStretch', 'fontVariant', 'letterSpacing', 'textTransform', 'color'];
    var pick = function (pool) { return pool[(Math.random() * pool.length) | 0]; };
    var job = null;

    // glyphs no wider than the letter they stand in for, so a scrambling paragraph keeps its texture (the reference
    // gets this free from a monospace font): measured once per font, narrowest first
    var widths = {}, ctx = null;
    function glyphsFor(cs) {
        var font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        if (widths[font]) return widths[font];
        ctx = ctx || document.createElement('canvas').getContext('2d');
        ctx.font = font;
        return (widths[font] = GLYPHS.split('').map(function (g) { return { g: g, w: ctx.measureText(g).width }; })
            .sort(function (a, b) { return a.w - b.w; }));
    }
    function poolFor(list, slot) {
        var out = [];
        for (var i = 0; i < list.length && list[i].w <= slot * 1.15 + 0.5; i++) out.push(list[i].g);
        if (out.length < 6) out = list.slice(0, 6).map(function (x) { return x.g; });
        return out;
    }

    // the nearest box an absolutely placed layer can hang from
    function hostOf(el) {
        for (var h = el; h && h !== document.body; h = h.parentElement) {
            var d = getComputedStyle(h).display;
            if (d !== 'inline' && d !== 'contents') return h;
        }
        return document.body;
    }

    function collect(el, j) {
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
            acceptNode: function (n) {
                if (!/\S/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
                var p = n.parentElement;
                if (!p || p.closest('script, style, svg, .dc-layer')) return NodeFilter.FILTER_REJECT;
                var b = p.getBoundingClientRect();
                return b.width > 2 && b.height > 2 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;   // skips screen-reader-only text
            }
        });
        var host = hostOf(el), hs = getComputedStyle(host);
        if (hs.position === 'static') { host.style.position = 'relative'; j.unpin.push(host); }
        var hr = host.getBoundingClientRect(), ox = hr.left + host.clientLeft, oy = hr.top + host.clientTop;
        var range = document.createRange(), first = null;
        while (walker.nextNode()) {
            var n = walker.currentNode, cs = getComputedStyle(n.parentElement), text = n.nodeValue;
            var list = glyphsFor(cs), ls = parseFloat(cs.letterSpacing) || 0;
            var layer = document.createElement('span');
            layer.className = 'dc-layer'; layer.setAttribute('aria-hidden', 'true');
            FONT.forEach(function (k) { layer.style[k] = cs[k]; });
            for (var i = 0; i < text.length; i++) {
                var ch = text[i];
                if (/\s/.test(ch)) continue;
                var len = (ch.charCodeAt(0) & 0xfc00) === 0xd800 ? 2 : 1;
                range.setStart(n, i); range.setEnd(n, i + len);
                var r = range.getBoundingClientRect();
                if (r.width || r.height) {
                    var g = document.createElement('i'), pool = poolFor(list, r.width - ls);
                    g.textContent = pick(pool);
                    g.style.cssText = 'left:' + (r.left - ox + r.width / 2).toFixed(2) + 'px;top:' + (r.top - oy).toFixed(2) + 'px;line-height:' + r.height.toFixed(2) + 'px';
                    layer.appendChild(g);
                    var c = { g: g, pool: pool, ch: text.substr(i, len), x: r.left, cx: r.left + r.width / 2, top: r.top, h: r.height, left: r.left - ox, owner: el };
                    j.chars.push(c);
                    if (!first) first = c;
                }
                i += len - 1;
            }
            if (layer.firstChild) { host.appendChild(layer); j.layers.push(layer); }
        }
        if (first) { el.classList.add('dc-hide'); j.hidden.push(el); }
    }

    function finish() {
        if (!job) return;
        var j = job; job = null;
        cancelAnimationFrame(j.raf);
        removeEventListener('resize', finish);
        j.hidden.forEach(function (el) { el.classList.remove('dc-hide'); });
        j.layers.forEach(function (l) { if (l.parentNode) l.parentNode.removeChild(l); });
        j.unpin.forEach(function (h) { h.style.position = ''; });
    }

    function play(els, opts) {
        opts = opts || {};
        finish();
        els = Array.prototype.slice.call(els || []).filter(Boolean);
        if (!els.length) return false;
        var j = { chars: [], layers: [], hidden: [], unpin: [], raf: 0 };
        els.forEach(function (el) { collect(el, j); });
        if (!j.chars.length) { job = j; finish(); return false; }
        job = j;
        addEventListener('resize', finish);   // measured positions would drift: show the real text

        // the schedule: when the crest passes the letter, then left to right across its line, lines a beat apart
        var W = innerWidth || 1, at = opts.at || function (x) { return 400 + x * 400; };
        var span = new Map();
        j.chars.forEach(function (c) {
            var s = span.get(c.owner);
            if (!s) span.set(c.owner, s = { l: c.x, r: c.x, top: c.top });
            s.l = Math.min(s.l, c.x); s.r = Math.max(s.r, c.x); s.top = Math.min(s.top, c.top);
        });
        j.chars.forEach(function (c) {
            var s = span.get(c.owner), u = s.r > s.l ? (c.x - s.l) / (s.r - s.l) : 0;
            var line = Math.round((c.top - s.top) / Math.max(1, c.h));
            c.lock = at(Math.max(0, Math.min(1, c.cx / W))) + LAG + u * SPREAD + Math.min(line, 6) * LINE + Math.random() * JITTER;
            c.next = 30 + Math.random() * 40;
        });

        var t0 = performance.now(), live = j.chars.slice();
        var frame = function (now) {
            if (job !== j) return;
            var t = now - t0, keep = [];
            for (var i = 0; i < live.length; i++) {
                var c = live[i];
                if (t >= c.lock) {   // locked: the letter itself, exactly where the real one sits
                    c.g.textContent = c.ch; c.g.className = 'on'; c.g.style.left = c.left.toFixed(2) + 'px';
                    continue;
                }
                if (t >= c.next) { c.g.textContent = pick(c.pool); c.next = t + 30 + Math.random() * 40; }
                keep.push(c);
            }
            live = keep;
            if (live.length) j.raf = requestAnimationFrame(frame);
            else if (!opts.hold) finish();   // hold: keep the drawn layer (tests compare it with the real text)
        };
        j.raf = requestAnimationFrame(frame);
        return true;
    }

    window.Decode = { play: play, finish: finish };
})();
