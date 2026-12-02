// Branded 1200x630 share card, drawn on the server with no browser: satori turns a layout into SVG and
// resvg turns the SVG into a PNG. This replaces the old "render locally with Chrome, commit, deploy"
// chore, which blocked every new blog post from publishing until someone did it by hand.
//
// A card committed in assets/img/og/<slug>.jpg (made by render-og-images.js) still wins, so older
// posts keep their existing cards. Anything without one gets this card, made once and then cached.
const fs = require('fs');
const os = require('os');
const path = require('path');

const FONT_DIR = path.join(path.dirname(require.resolve('@fontsource/inter/package.json')), 'files');
const CACHE_DIR = path.join(os.tmpdir(), 'hkm-share-cards');
const memory = new Map();
let fontsPromise;

const MARK = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="328 294 152 153"><rect x="398.7" y="294.3" width="11.7" height="59.4" fill="#1a1a1a"/><rect x="398.7" y="387" width="11.7" height="59.4" fill="#1a1a1a"/><rect x="328.5" y="364.5" width="59.4" height="11.7" fill="#c0392b"/><rect x="420.3" y="364.5" width="59.4" height="11.7" fill="#c0392b"/></svg>'
);

function loadFonts() {
  if (!fontsPromise) {
    fontsPromise = Promise.resolve([
      { name: 'Inter', data: fs.readFileSync(path.join(FONT_DIR, 'inter-latin-500-normal.woff')), weight: 500, style: 'normal' },
      { name: 'Inter', data: fs.readFileSync(path.join(FONT_DIR, 'inter-latin-800-normal.woff')), weight: 800, style: 'normal' },
    ]);
  }
  return fontsPromise;
}

const el = (type, style, children) => ({ type, props: { style, children } });

function layout({ title, categoryLabel }) {
  const len = title.length;
  const size = len > 100 ? 46 : len > 70 ? 54 : 64;
  return el('div', { width: 1200, height: 630, display: 'flex', position: 'relative', background: '#f5ebe1', fontFamily: 'Inter', color: '#1a1a1a' }, [
    el('div', { position: 'absolute', display: 'flex', width: 760, height: 760, right: -240, bottom: -330, borderRadius: 380, opacity: 0.5, backgroundImage: 'radial-gradient(circle at 35% 35%, #c0392b 0%, rgba(192,57,43,0.32) 42%, rgba(192,57,43,0) 72%)' }),
    el('div', { position: 'absolute', display: 'flex', left: 0, top: 0, bottom: 0, width: 14, background: '#c0392b' }),
    el('div', { position: 'absolute', display: 'flex', flexDirection: 'column', top: 0, left: 0, right: 0, bottom: 0, padding: '64px 80px 56px 92px' }, [
      el('div', { display: 'flex', fontSize: 22, fontWeight: 800, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#c0392b' }, categoryLabel || 'Humankind Movement'),
      el('div', { display: 'flex', flex: 1, alignItems: 'center', marginTop: 26, maxWidth: 940, fontSize: size, lineHeight: 1.12, fontWeight: 800, letterSpacing: '-0.01em' }, title),
      el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '2px solid rgba(26,26,26,0.14)', paddingTop: 24 }, [
        el('div', { display: 'flex', alignItems: 'center', fontSize: 20, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }, [
          { type: 'img', props: { src: MARK, width: 38, height: 38, style: { marginRight: 14 } } },
          el('div', { display: 'flex' }, 'Humankind Movement'),
        ]),
        el('div', { display: 'flex', fontSize: 20, fontWeight: 500, color: '#58524a' }, 'humankindmovement.in'),
      ]),
    ]),
  ]);
}

// Returns a PNG buffer for a post. Cached in memory and on disk, keyed by title + category so an
// edited title gets a fresh card.
async function renderShareCard({ slug, title, categoryLabel }) {
  const key = `${slug}-${Buffer.from(`${title}|${categoryLabel}`).toString('base64url').slice(0, 40)}`;
  if (memory.has(key)) return memory.get(key);
  const file = path.join(CACHE_DIR, key + '.png');
  try { const hit = fs.readFileSync(file); memory.set(key, hit); return hit; } catch { /* not cached yet */ }

  const satori = (await import('satori')).default;
  const { Resvg } = require('@resvg/resvg-js');
  const svg = await satori(layout({ title: title || 'Humankind Movement', categoryLabel }), { width: 1200, height: 630, fonts: await loadFonts() });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  memory.set(key, png);
  try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(file, png); } catch { /* disk cache is optional */ }
  return png;
}

module.exports = { renderShareCard };
