// Count the About panel as an About visit (Sasha 2026-12-02). About opens as a panel over the home page and nothing
// links to about.html, so GoatCounter, which only counts page loads, never saw anyone read it. The first time the
// panel opens on a page load, this sends one pageview for about.html, so it lands on the About row; closing and
// reopening sends nothing more. count.js keeps its own skips (localhost, browsers set with #toggle-goatcounter).
// Home only (Sasha: "we need the about only from the home page"); the case pages have no way to open About.
(function () {
    var panel = document.querySelector('.about-overlay');
    if (!panel || !window.MutationObserver) return;
    var sent = false;
    function send(tries) {
        var gc = window.goatcounter;
        if (gc && typeof gc.count === 'function') {
            // the title is about.html's own, so the row keeps one name however it was reached
            gc.count({ path: new URL('about.html', location.href).pathname, title: 'About — Portfolio', event: false });
        } else if (tries < 20) {
            setTimeout(function () { send(tries + 1); }, 500);   // count.js loads async; give it up to 10s
        }
    }
    new MutationObserver(function () {
        if (sent || !panel.classList.contains('is-open')) return;
        sent = true;
        send(0);
    }).observe(panel, { attributes: true, attributeFilter: ['class'] });
}());
