// workIndex.js: the home's work index (branch feat/projects-showcase, 2026-12-02).
//
// On a desktop with a mouse the four project slides become one screen. The project names are the index, on the left;
// one stage on the right shows the active project's film, and under it that project's line and role. Hovering a name
// (or Tab onto it) makes that project active; a click on a name, on the film or on "View case study" opens it with the
// same zoom the deck uses. Scrolling only moves between the intro and the index (cinema.js).
//
// It is built out of the deck, not beside it: the four .project-card links are moved into the stage and their slides
// taken out, before the deck's own scripts run. So the deck sees two slides (intro, work), and the card effect
// (hoverEffect.js), the zoom into a project and the shrink back into its card (transition.js) work on the same cards.
// Everywhere else (phones, tablets, touch, ?home=deck) the work section is taken out instead and the deck is as it was.
//
// Loaded after gsap and before the deck's scripts, which have to see the two slides it leaves.
(function () {
    const section = document.getElementById('work');
    const root    = document.documentElement;

    // ── Review switch, on localhost only ───────────────────────────────
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
        const on  = root.classList.contains('home-index') ? 'index' : 'deck';
        const bar = document.createElement('div');
        bar.className = 'home-switch';
        bar.innerHTML = '<span>Home</span>' + ['index', 'deck'].map(m =>
            '<a href="?home=' + m + '" data-no-transition' + (m === on ? ' aria-current="true"' : '') + '>' + m + '</a>').join('');
        document.body.appendChild(bar);
    }

    if (!section) return;
    const rows  = Array.from(section.querySelectorAll('.wi-row'));
    const cards = rows.map(row => document.querySelector('main .project-card[href="' + row.getAttribute('href') + '"]'));
    if (!root.classList.contains('home-index') || !rows.length || cards.some(card => !card)) {
        root.classList.remove('home-index');
        section.remove();
        return;
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stage  = section.querySelector('.wi-stage');
    const caps   = rows.map(row => section.querySelector('.wi-cap[data-for="' + row.getAttribute('href') + '"]'));
    const wraps  = cards.map(card => card.querySelector('.project-img-wrap'));
    const videos = cards.map(card => card.querySelector('video'));

    // ── The deck becomes two slides ────────────────────────────────────
    const oldSlides = cards.map(card => card.closest('.slide'));
    cards.forEach((card, i) => {
        if (wraps[i]) wraps[i].dataset.staged = '1';          // hoverEffect.js: these cards share one place
        const v = videos[i];
        // the build keeps every poster but the first in data-poster until its slide nears; here they are all near
        if (v && v.dataset.poster && !v.getAttribute('poster')) v.setAttribute('poster', v.dataset.poster);
        card.setAttribute('aria-label', rows[i].querySelector('.wi-name').textContent.trim());
        stage.appendChild(card);
    });
    oldSlides.forEach(slide => { if (slide) slide.remove(); });
    section.hidden = false;
    section.dataset.animated = '1';                           // appearOnScroll.js: its card entrance is the deck's

    rows.forEach(row => {
        const name = row.querySelector('.wi-name');
        const fill = document.createElement('span');
        fill.className = 'wi-fill';
        fill.setAttribute('aria-hidden', 'true');
        fill.textContent = name.textContent.trim();
        name.appendChild(fill);
    });

    // ── Which project is on ────────────────────────────────────────────
    // Coming back from a project, that project (the head script in index.html leaves its name in __returnTo).
    const back = window.__returnTo;
    let active = Math.max(0, cards.findIndex(card => back && card.getAttribute('href') === back.href));

    function mark() {
        rows.forEach((row, i) => {
            row.classList.toggle('is-on', i === active);
            if (i === active) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
        });
        caps.forEach((cap, i) => {
            if (!cap) return;
            cap.classList.toggle('is-on', i === active);
            cap.inert = i !== active;
        });
        cards.forEach((card, i) => {
            card.classList.toggle('is-on', i === active);
            card.tabIndex = i === active ? 0 : -1;
            if (i === active) { card.removeAttribute('aria-hidden'); if (wraps[i]) wraps[i].dataset.on = '1'; }
            else { card.setAttribute('aria-hidden', 'true'); if (wraps[i]) delete wraps[i].dataset.on; }
        });
    }

    // The name's fill wipes in the way the page is travelling and out by the other edge, as the deck's titles do.
    function wipe(row, lit, dir, instant) {
        const fill = row.querySelector('.wi-fill');
        if (!fill) return;
        const clip  = fill._clip || (fill._clip = { t: 0, b: 100 });
        const apply = () => { fill.style.clipPath = 'inset(' + clip.t + '% 0% ' + clip.b + '% 0%)'; };
        const down  = dir >= 0;
        if (window.gsap) gsap.killTweensOf(clip);
        if (instant || reduce || !window.gsap) { clip.t = 0; clip.b = lit ? 0 : 100; apply(); return; }
        if (lit) {
            clip.t = down ? 0 : 100; clip.b = down ? 100 : 0; apply();
            gsap.to(clip, { t: 0, b: 0, duration: 0.55, ease: 'power3.inOut', onUpdate: apply });
        } else {
            gsap.to(clip, { t: down ? 100 : 0, b: down ? 0 : 100, duration: 0.4, ease: 'power3.inOut', onUpdate: apply });
        }
    }

    const play = v => { if (!v) return; v.muted = true; const p = v.play(); if (p && p.catch) p.catch(() => {}); };

    // One film plays: the active one. The deck's players (appearOnScroll.js, lazyVideo.js) start every video that is
    // in view, and here all four are, so a film that starts while it is not on, and not on its way out, stops again.
    let leaving = null;
    videos.forEach((v, i) => {
        if (v) v.addEventListener('play', () => { if (i !== active && v !== leaving) v.pause(); });
    });

    // the band switches the caption itself (decode); a fade under it would only blur the letters
    if (window.Glimm && window.Glimm.sweep && !reduce) section.querySelector('.wi-caps').classList.add('decodes');
    // glimm.js loads after this file: once it has, the band's shader is compiled ahead of time, so the first switch does
    // not stall a frame building it
    window.addEventListener('load', () => {
        if (reduce || !window.Glimm || !window.Glimm.supported) return;
        section.querySelector('.wi-caps').classList.add('decodes');
        (window.requestIdleCallback || setTimeout)(() => window.Glimm.supported());
    }, { once: true });

    let restTimer;
    function go(i, dir) {
        if (i === active || i < 0 || i >= cards.length) return false;
        const from = active;
        active = i;
        dir = dir || (i > from ? 1 : -1);
        wipe(rows[from], false, dir);
        wipe(rows[i], true, dir);
        mark();
        // the film that leaves keeps moving until the next one has wiped over it
        leaving = videos[from];
        play(videos[i]);
        const band = window.__stageFx ? window.__stageFx.show(wraps[i], dir) : null;
        // with the band, the caption decodes as About's type does: each letter scrambles, then locks left to right
        // (js/decode.js). The caption sits under the film, so it locks as the crest passes the film's bottom edge: early
        // when the band rises from the bottom, late when it comes down from the top.
        if (band && window.Decode && caps[i]) {
            const when = band.crestAt(dir < 0 ? 1 : 0);
            window.Decode.play(caps[i].querySelectorAll('.wi-line, .wi-fact, .wi-open'), { at: () => when });
        }
        clearTimeout(restTimer);
        restTimer = setTimeout(() => {
            leaving = null;
            videos.forEach((v, k) => { if (v && k !== active) v.pause(); });
        }, 1000);
        return true;
    }

    // Open a project: the film zooms to fill the screen (transition.js listens on the card).
    function open(i) {
        go(i);
        cards[i].click();
    }

    mark();
    rows.forEach((row, i) => wipe(row, i === active, 1, true));

    rows.forEach((row, i) => {
        let intent;
        // a short wait, so a pointer crossing the list on its way somewhere else does not flip through the films
        row.addEventListener('mouseenter', () => { clearTimeout(intent); intent = setTimeout(() => go(i), 110); });
        row.addEventListener('mouseleave', () => clearTimeout(intent));
        row.addEventListener('focus', () => go(i));
        row.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;   // a new tab or window is the browser's
            e.preventDefault();
            clearTimeout(intent);
            open(i);
        });
    });
    caps.forEach((cap, i) => {
        const link = cap && cap.querySelector('.wi-open');
        if (link) link.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
            e.preventDefault();
            open(i);
        });
    });

    // ── Arriving ───────────────────────────────────────────────────────
    // The names rise in once, the first time the index comes into frame (style.css, .slide--work.is-in). Coming back
    // from a project the picture is shrinking into the stage, so everything is already in place.
    let onWork = false;
    if (back && back.zoom) section.classList.add('is-in', 'is-still');
    window.addEventListener('slidechange', e => {
        onWork = !!e.detail && e.detail.slide === section;
        if (onWork) section.classList.add('is-in');
    });

    // The wheel and the keys are the deck's (cinema.js): they move between the intro and the work index, never between
    // projects (Sasha 12-02: "on scroll we need to switch between home page and work"). A project comes on by hovering
    // its name, by Tab, or by a click, which also opens it.

    // A window dragged across the breakpoint, or onto a touch screen: the other layout needs the other slides
    const fits = window.matchMedia('(min-width: 901px) and (hover: hover) and (pointer: fine)');
    const refit = () => { if (!fits.matches) location.reload(); };
    if (fits.addEventListener) fits.addEventListener('change', refit); else if (fits.addListener) fits.addListener(refit);

    window.__workIndex = { go: go, open: open, active: () => active };
})();
