// The phone app bar (Sasha 2026-12-01, style/app.css draws it). html.is-scrolled once the page has moved under the bar,
// so the home bar fills in; on a project page, body.bar-titled once the big title has gone under the bar, so the
// project's name shows in the bar's middle. Harmless on a wide screen: app.css only styles phones.
(function () {
    var root = document.documentElement;
    var bar = document.querySelector('.nav-header');
    var title = document.querySelector('.inner-back') && document.querySelector('main h1');
    if (bar && title) {
        var name = document.createElement('span');
        name.className = 'bar-title';
        name.setAttribute('aria-hidden', 'true');   // the h1 already says it
        name.textContent = title.textContent.replace(/\s+/g, ' ').trim();
        bar.appendChild(name);
    }
    var queued = false;
    function update() {
        queued = false;
        root.classList.toggle('is-scrolled', window.scrollY > 4);
        if (bar && title) document.body.classList.toggle('bar-titled', title.getBoundingClientRect().bottom < bar.offsetHeight);
    }
    window.addEventListener('scroll', function () {
        if (!queued) { queued = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
}());
