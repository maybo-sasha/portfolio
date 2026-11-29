import { defineConfig, minify } from 'vite';
import { resolve, join } from 'path';
import { cpSync, existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'fs';
import { publishedPages, runtimeAssets } from './portfolio.config.mjs';

// Relative asset URLs work at the domain root and under renamed GitHub Pages repositories.
const base = './';

// Discover the classic scripts actually used by published pages. Module scripts
// are bundled by Vite; archived pages do not add scripts or assets to the build.
// The path stops at "?" or "#": a cache stamp (projectNav.js?v=…) is not part of the file name. Keeping it made
// the copy look for a file that does not exist, so projectNav.js, loader.js and checksRun.js 404'd live (fixed 2026-11-29).
const runtimeScripts = [...new Set(publishedPages.flatMap(page =>
  [...readFileSync(resolve(__dirname, page), 'utf8').matchAll(/<script\s+src=["']\.\/(js\/[^"'?#]+)[^"']*["']/g)]
    .map(match => match[1])
))];

// Vite bundles CSS and module scripts but leaves classic <script src="./js/...">
// tags and runtime asset paths (inline scripts, workMenu.js) untouched — copy them into dist.
// Never ship raw source drops: the AI-skill folder holds a nested git repo and
// zip archives (~4.7MB) that the site never references — it uses the curated
// copies in assets/ai-champion/ instead.
const COPY_EXCLUDE = [/[\\/]assets[\\/]skills([\\/]|$)/, /[\\/]\.git([\\/]|$)/, /\.zip$/i,
  // nothing that isn't for visitors: notes, scripts, tool reports (Sasha 2026-11-29: no personal leftovers, no md)
  /\.(md|py|mjs|cjs|sh|log|map)$/i, /\.DS_Store$/, /[\\/]wall-report\.json$/];

// Performance pass (Sasha 2026-11-09): browsers fetch every <video poster> at parse and every preload="metadata" video at
// once, even off screen. Only the page's first film (the hero, or the home page's first slide) keeps its poster and preload;
// every other video gets preload="none" and data-poster, which js/lazyVideo.js turns back into a poster one screen ahead.
function lazyMedia() {
  return {
    name: 'lazy-media',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        let first = true;
        return html.replace(/<video\b[^>]*>/g, tag => {
          if (/class="about-video"/.test(tag)) return tag;
          if (first) { first = false; return tag; }
          // autoplay would start the download at parse whatever preload says; js/lazyVideo.js plays it once it shows
          let t = tag.replace(/\sautoplay(?=[\s>])/, '').replace(/\spreload="[a-z]*"/, '').replace(/<video\b/, '<video preload="none"');
          return t.replace(/\sposter="/, ' data-poster="');
        });
      },
    },
  };
}

// ── Clean output (Sasha 2026-11-29: "if some agent goes over our website … no personal leftovers") ──
// The source keeps its working notes; the published site carries none. Comments come out of every HTML page (and its
// inline <style>/<script>), every copied classic script and every SVG. Code is otherwise untouched: Oxc runs with
// no compression and no renaming, CSS comments are cut by a string-aware scan, and GLSL in <script type="x-shader">
// is left alone. Anything that fails to parse ships as it was.
function stripCssComments(css) {
  let out = '', i = 0, q = null;
  while (i < css.length) {
    const c = css[i];
    if (q) { out += c; if (c === '\\') { out += css[i + 1] || ''; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === '"' || c === "'") { q = c; out += c; i++; continue; }
    if (c === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 2; continue; }
    out += c; i++;
  }
  return out;
}
async function stripJsComments(code, name) {
  try { return (await minify(name, code, { compress: false, mangle: false, codegen: { removeWhitespace: false } })).code; }
  catch { return code; }
}
const stripSvg = svg => svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<metadata\b[^>]*\/>|<metadata\b[^>]*>[\s\S]*?<\/metadata>/g, '');
async function cleanHtml(html) {
  const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/i);
  for (let k = 0; k < parts.length; k++) {
    const part = parts[k];
    if (k % 2 === 0) { parts[k] = part.replace(/<!--(?!\[if)[\s\S]*?-->/g, ''); continue; }
    if (/^<style/i.test(part)) { parts[k] = part.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/i, (m, a, b, c) => a + stripCssComments(b) + c); continue; }
    const m = /^(<script\b([^>]*)>)([\s\S]*?)(<\/script>)$/i.exec(part);
    if (!m || /\bsrc=/.test(m[2]) || !m[3].trim()) continue;
    const type = (/\btype=["']?([^"'\s>]+)/i.exec(m[2]) || [])[1];
    if (type && !/^(text\/javascript|module|application\/javascript)$/i.test(type)) continue;   // shaders, JSON, data
    parts[k] = m[1] + await stripJsComments(m[3], 'inline.js') + m[4];
  }
  return parts.join('');
}
function cleanOutput() {
  return {
    name: 'clean-output',
    transformIndexHtml: { order: 'post', handler: html => cleanHtml(html) },
  };
}
async function cleanCopied(outDir) {
  const walk = dir => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const f of walk(outDir)) {
    if (/[\\/]js[\\/][^\\/]+\.js$/.test(f) && !/[\\/]assets[\\/]/.test(f)) writeFileSync(f, await stripJsComments(readFileSync(f, 'utf8'), f));
    else if (f.endsWith('.svg')) writeFileSync(f, stripSvg(readFileSync(f, 'utf8')));
  }
}

function copyStaticToDist(...paths) {
  return {
    name: 'copy-static-to-dist',
    async closeBundle() {
      const outDir = resolve(__dirname, 'dist');
      for (const rel of paths) {
        const src = resolve(__dirname, rel);
        if (!existsSync(src)) continue;
        cpSync(src, join(outDir, rel), {
          recursive: true,
          filter: (from) => !COPY_EXCLUDE.some((re) => re.test(from)),
        });
      }
      await cleanCopied(resolve(__dirname, 'dist'));
    },
  };
}

export default defineConfig({
  base,
  resolve: { dedupe: ['three'] },
  plugins: [lazyMedia(), cleanOutput(), copyStaticToDist(...runtimeScripts, ...runtimeAssets)],
  build: {
    rollupOptions: {
      input: Object.fromEntries(publishedPages.map(page => [page.replace(/\.html$/, ''), resolve(__dirname, page)])),
    },
  },
});
