// LineMask: text rises line by line from behind a mask (Sasha 2026-11-29: "stagger animation from bottom like a mask
// effect"). Used by the home intro (auto, below) and by the About reveal (glimm.js).
//
//   LineMask.play(elements, { delay, stagger, lineStagger, duration, cap, delays, onDone })
//
// Each text element is split into its real rendered lines (words measured where they wrap); every line gets a clip
// with its words sitting just below it, and the words slide up on the M3 emphasized-decelerate curve. Original nodes are
// moved, never re-created, so links keep their listeners; when the motion ends everything is moved back and the element
// is exactly as it was (resize reflows normally). Words inside inline hosts (a muted <p> flowing in a sentence) keep
// their host's look through shallow clones. A container of inline <p>s joined by ::after spacing (the About quote) is
// grouped into its sentences first. Elements that aren't text (a flex row of links) rise as a whole. Reduced motion:
// nothing moves, nothing is hidden.
(function () {
    'use strict';
    if (window.LineMask) return;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var EASE = 'cubic-bezier(.455,.03,.515,.955)';   // GSAP power2.inOut, the demo's motion-text ease
    var OFF = 'translateY(120%)';                         // the demo's yPercent: 120
    var ATOM = /^(A|ABBR|CODE|IMG|SVG|BUTTON)$/;                 // kept whole: links keep listeners, and wrap as one
    var HOST = /^(P|SPAN|EM|STRONG|B|I|SMALL|MARK|SUP|SUB)$/;   // inline hosts the words are split out of
    var disp = function (el) { return getComputedStyle(el).display; };

    function isHost(n) { return n.nodeType === 1 && HOST.test(n.tagName) && disp(n) === 'inline'; }
    function isText(el) {
        var d = disp(el);
        if (d !== 'block' && d !== 'list-item' && d !== 'inline-block') return false;
        var ok = true;
        (function walk(e) {
            for (var c = e.firstElementChild; c && ok; c = c.nextElementSibling) {
                if (c.tagName === 'BR' || ATOM.test(c.tagName)) continue;
                if (isHost(c)) walk(c); else ok = false;
            }
        })(el);
        return ok && !!el.textContent.trim();
    }

    // words → lines; returns { inners, restore }
    function split(el) {
        var tokens = [], order = [];
        function words(textNode, host, into) {
            textNode.nodeValue.split(/([ \t\n\r]+)/).forEach(function (part) {
                if (!part) return;
                if (/^[ \t\n\r]+$/.test(part)) { var last = tokens[tokens.length - 1]; if (last && !last.br) last.tail += ' '; return; }
                var t = { node: document.createTextNode(part), tail: '', host: host }; tokens.push(t); into.push(t);
            });
        }
        function take(parent, host, into) {
            Array.prototype.slice.call(parent.childNodes).forEach(function (n) {
                parent.removeChild(n);
                if (n.nodeType === 3) words(n, host, into);
                else if (n.nodeType === 1 && n.tagName === 'BR') { var b = { br: true, node: n, host: host }; tokens.push(b); into.push(b); }
                else if (hostsInline.indexOf(n) >= 0) { var kids = []; take(n, n, kids); into.push({ hostEl: n, kids: kids }); }
                else if (n.nodeType === 1) { var a = { node: n, tail: '', host: host }; tokens.push(a); into.push(a); }
            });
        }
        // measure display state must be read before nodes leave the document
        var hostsInline = [];
        (function mark(e) { for (var c = e.firstElementChild; c; c = c.nextElementSibling) if (isHost(c)) { hostsInline.push(c); mark(c); } })(el);
        take(el, null, order);
        // probes, in order, to read where each word lands
        tokens.forEach(function (t) {
            if (t.br) { el.appendChild(t.node); return; }
            t.probe = document.createElement('span'); t.probe.appendChild(t.node);
            if (t.tail) t.probe.appendChild(document.createTextNode(t.tail));
            el.appendChild(t.probe);
        });
        var lines = [], cur = null, lastTop = null;
        tokens.forEach(function (t) {
            if (t.br) { cur = null; lastTop = null; return; }
            var top = t.probe.offsetTop;
            if (!cur || (lastTop !== null && Math.abs(top - lastTop) > 2)) { cur = []; lines.push(cur); }
            cur.push(t); lastTop = top;
        });
        while (el.firstChild) el.removeChild(el.firstChild);
        var inners = lines.map(function (line) {
            var l = document.createElement('span'); l.className = 'lm-l';
            var i = document.createElement('span'); i.className = 'lm-i';
            var box = null, boxHost = undefined;
            line.forEach(function (t) {
                if (t.host !== boxHost) {
                    boxHost = t.host;
                    if (t.host) { box = t.host.cloneNode(false); box.classList.remove('brk'); box.removeAttribute('id'); i.appendChild(box); }
                    else box = i;
                }
                while (t.probe.firstChild) box.appendChild(t.probe.firstChild);
            });
            l.appendChild(i); el.appendChild(l);
            return i;
        });
        return {
            inners: inners,
            restore: function () {
                while (el.firstChild) el.removeChild(el.firstChild);
                (function put(parent, items) {
                    items.forEach(function (it) {
                        if (it.hostEl) { put(it.hostEl, it.kids); parent.appendChild(it.hostEl); return; }
                        parent.appendChild(it.node);
                        if (it.tail) parent.appendChild(document.createTextNode(it.tail));
                    });
                })(el, order);
                el.normalize();
            }
        };
    }

    // A container of inline <p>s that flow as sentences, spaced by ::after (" " joins, "\A" breaks): group each sentence
    // into a temporary block and make the spacing real text, so it splits like a paragraph. Returns undo().
    function groupFlow(el) {
        var kids = Array.prototype.slice.call(el.children);
        if (!kids.some(function (k) { return k.tagName === 'P' && disp(k) === 'inline'; })) return null;
        var made = [], run = null;
        kids.forEach(function (k) {
            var inline = k.tagName === 'P' && disp(k) === 'inline';
            if (!inline) { run = null; return; }
            var after = getComputedStyle(k, '::after').content || '';
            if (!run) { run = document.createElement('div'); run.className = 'lm-run'; el.insertBefore(run, k); made.push({ run: run, items: [] }); }
            var rec = made[made.length - 1];
            run.appendChild(k); rec.items.push(k);
            k.classList.add('lm-noafter');
            if (/\\a|\n/i.test(after)) run = null;   // Chrome serialises "\A" as "\a "                                 // the sentence ends here
            else if (/^["'] ["']$/.test(after)) { var sp = document.createTextNode(' '); run.appendChild(sp); rec.items.push(sp); }
        });
        return {
            runs: made.map(function (m) { return m.run; }),
            undo: function () {
                made.forEach(function (m) {
                    m.items.forEach(function (it) { if (it.nodeType === 3) it.parentNode && it.parentNode.removeChild(it); else { it.classList.remove('lm-noafter'); m.run.parentNode.insertBefore(it, m.run); } });
                    m.run.parentNode.removeChild(m.run);
                });
            }
        };
    }

    // letters, for headings (the demo's split: "chars"): each word stays whole, each letter rises from its own mask.
    // Only for plain text (+ <br>); the original nodes go back afterwards.
    function splitChars(el) {
        var orig = Array.prototype.slice.call(el.childNodes), inners = [], frag = document.createDocumentFragment();
        orig.forEach(function (n) {
            if (n.nodeType === 3) n.nodeValue.split(/([ \t\n\r]+)/).forEach(function (part) {
                if (!part) return;
                if (/^[ \t\n\r]+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
                var w = document.createElement('span'); w.className = 'lm-w';
                Array.from(part).forEach(function (ch) {
                    var c = document.createElement('span'); c.className = 'lm-c';
                    var i = document.createElement('span'); i.className = 'lm-ci'; i.textContent = ch; i.style.transform = OFF;
                    c.appendChild(i); w.appendChild(c); inners.push(i);
                });
                frag.appendChild(w);
            });
            else if (n.nodeType === 1 && n.tagName === 'BR') frag.appendChild(document.createElement('br'));
        });
        orig.forEach(function (n) { el.removeChild(n); });
        el.appendChild(frag);
        return { inners: inners, restore: function () { while (el.firstChild) el.removeChild(el.firstChild); orig.forEach(function (n) { el.appendChild(n); }); } };
    }
    var plainText = function (el) { for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName !== 'BR') return false; return !!el.textContent.trim(); };

    function prepare(els, opts) {
        var jobs = [], chars = opts && opts.chars;
        els = Array.prototype.slice.call(els || []).filter(Boolean);
        els.forEach(function (el) {
            if (!el || el.__lm) return;
            if (chars && el.matches(chars) && plainText(el)) { var cs = splitChars(el); el.__lm = { el: el, kind: 'chars', s: cs, inners: cs.inners }; jobs.push(el.__lm); return; }
            var flow = groupFlow(el);
            if (flow) {                                   // each sentence splits on its own, the rest of the container too
                var parts = [];
                Array.prototype.slice.call(el.children).forEach(function (c) {
                    if (!isText(c)) return;
                    var s = split(c); s.inners.forEach(function (i) { i.style.transform = OFF; }); parts.push(s);
                });
                el.__lm = { el: el, kind: 'flow', parts: parts, flow: flow, inners: [].concat.apply([], parts.map(function (p) { return p.inners; })) };
            } else if (isText(el)) {
                var s = split(el); s.inners.forEach(function (i) { i.style.transform = OFF; });
                el.__lm = { el: el, kind: 'lines', s: s, inners: s.inners };
            } else { el.style.opacity = '0'; el.style.transform = 'translateY(18px)'; el.__lm = { el: el, kind: 'rise', inners: [] }; }
            jobs.push(el.__lm);
        });
        return jobs;
    }

    function run(jobs, o) {
        // demo defaults: lines 0.6s, letters 0.5s, 0.05s apart; elements start almost together (30ms, reading order)
        var delay = o.delay || 0, st = o.stagger == null ? 30 : o.stagger, ls = o.lineStagger == null ? 50 : o.lineStagger,
            dur = o.duration || 600, cdur = o.charDuration || 500, cap = o.cap == null ? 16 : o.cap, end = 0;
        requestAnimationFrame(function () { requestAnimationFrame(function () {
            jobs.forEach(function (j, k) {
                var base = delay + Math.min(k, cap) * st + (o.delays && o.delays[k] != null ? o.delays[k] : 0);
                if (j.kind === 'rise') {
                    end = Math.max(end, base);
                    j.el.style.transition = 'opacity ' + Math.round(dur * 0.8) + 'ms ' + EASE + ' ' + base + 'ms, transform ' + dur + 'ms ' + EASE + ' ' + base + 'ms';
                    j.el.style.opacity = ''; j.el.style.transform = '';
                    return;
                }
                var isC = j.kind === 'chars', gap = isC ? Math.min(50, 900 / Math.max(1, j.inners.length)) : ls, len = isC ? cdur : dur;
                j.inners.forEach(function (i, n) {
                    var d = base + n * gap; end = Math.max(end, d + len - dur);
                    i.style.transition = 'transform ' + len + 'ms ' + EASE + ' ' + d + 'ms';
                    i.style.transform = 'none';
                });
            });
            setTimeout(function () { jobs.forEach(finish); if (o.onDone) o.onDone(); }, end + dur + 60);
        }); });
    }

    function finish(j) {
        if (!j || j.el.__lm !== j) return;
        if (j.kind === 'lines' || j.kind === 'chars') j.s.restore();
        else if (j.kind === 'flow') { j.parts.forEach(function (p) { p.restore(); }); j.flow.undo(); }
        else { j.el.style.transition = ''; j.el.style.opacity = ''; j.el.style.transform = ''; }
        j.el.__lm = null;
    }

    function play(els, o) {
        o = o || {};
        els = Array.prototype.slice.call(els || []).filter(Boolean);
        if (reduce || !els.length) { if (o.onDone) o.onDone(); return; }
        els.forEach(function (el) { if (el.__lm) finish(el.__lm); });
        run(prepare(els, o), o);
    }

    window.LineMask = { play: play, prepare: prepare, run: run, finish: finish };

    // ── Home intro: each line rises from its mask once the loader has gone ──
    // lm-intro stays on for the visit: it switches off the old whole-block rise, which the loader's intro-enter class
    // would otherwise replay the moment it came off (seen 11-29 as the text dimming after the masks finished).
    var root = document.documentElement;
    if (reduce || !/(^|\/)(index\.html)?$/.test(location.pathname)) return;
    root.classList.add('lm-intro');
    function startIntro() {
        var intro = document.querySelector('.slide--intro .intro');
        if (!intro) { root.classList.remove('lm-intro'); return; }
        var q = function (s) { return intro.querySelector(s); };
        // reading order; the columns start a beat after the headline, the second a beat after the first
        var els = [q('.intro-edition'), q('.intro-hi'), q('.intro-title'), q('.intro-col--1 .intro-label'), q('.intro-col--1 p:not(.intro-label)'), q('.intro-col--2 .intro-label'), q('.intro-col--2 p:not(.intro-label)')].filter(Boolean);
        var jobs = prepare(els, { chars: '.intro-hi, .intro-title' });
        root.classList.add('lm-ready');
        var started = false;
        var play = function () { run(jobs, { delay: 40, stagger: 40, delays: [0, 0, 60, 220, 220, 260, 260] }); };
        // the loader leaves through the curve (js/curveWipe.js); like the demo, the type starts as its second half starts
        var go = function () {
            if (started) return; started = true;
            if (!root.classList.contains('curve-exit')) { play(); return; }
            var fired = false, fire = function () { if (!fired) { fired = true; play(); } };
            window.addEventListener('intro:go', fire, { once: true }); setTimeout(fire, 2600);
        };
        var clear = function () { return !root.classList.contains('intro-pending') && !root.classList.contains('loading'); };
        if (clear()) { go(); return; }
        var mo = new MutationObserver(function () { if (clear()) { mo.disconnect(); go(); } });
        mo.observe(root, { attributes: true, attributeFilter: ['class'] });
        setTimeout(function () { mo.disconnect(); go(); }, 4500);   // the loader's own safety is 4s
    }
    // lines are measured where they wrap, so wait for the real font (Plus Jakarta Sans), at most 1.2s
    var whenFonts = function () {
        var cap = new Promise(function (ok) { setTimeout(ok, 1200); });
        (document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, cap]) : cap).then(startIntro);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenFonts, { once: true });
    else whenFonts();
    setTimeout(function () { if (!root.classList.contains('lm-ready')) root.classList.remove('lm-intro'); }, 3000);   // never leave it hidden
})();
