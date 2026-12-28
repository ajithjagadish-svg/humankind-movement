// Torn paper background (picked 2026-12-28). Original art, drawn in the page: a kraft sheet and a cream sheet
// whose torn edge carries on from one slide to the next. The edge is routed through the gaps between words,
// so it works for any slide text. Turn off for one carousel with background: 'plain'.

// Designs that get it. Dark or colour slides and photo slides inside these are skipped in the page itself.
// Neurodivergent stays calm and plain; breath and nervous already draw their own line backgrounds.
const PAPER_DESIGNS = ['corporate', 'postpartum', 'movement'];

const wantsPaper = (carousel) => PAPER_DESIGNS.includes(carousel.design) && carousel.background !== 'plain';

// Runs inside the slide page. Must stay self-contained: it is turned into text with toString().
function drawPaper(i) {
  const s = document.querySelector('.s');
  if (!s || s.querySelector('.paper-bg')) return;
  if (/\b(white|red|dark)\b/.test(s.className)) return;
  const bg = (getComputedStyle(s).backgroundColor.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
  if ((0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) < 150) return;

  const W = 540, H = 675, base = s.getBoundingClientRect(), k = base.width / W || 1;
  const boxes = [];
  const add = (r) => { if (r.width > 1 && r.height > 1) boxes.push({ l: (r.left - base.left) / k, r: (r.right - base.left) / k, t: (r.top - base.top) / k, b: (r.bottom - base.top) / k }); };
  let photo = false;
  s.querySelectorAll('*').forEach((el) => {
    const r = el.getBoundingClientRect(), c = getComputedStyle(el);
    const big = r.width * r.height > base.width * base.height * 0.22;
    if (big && (el.tagName === 'IMG' || /url\(/.test(c.backgroundImage))) photo = true;
    if (big) return; // wrappers and backdrops are not obstacles; their words are picked up below
    const painted = c.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(c.borderTopWidth) > 0 || parseFloat(c.borderLeftWidth) > 0 || parseFloat(c.borderBottomWidth) > 0 || c.backgroundImage !== 'none';
    if (painted || el.tagName === 'IMG' || el.tagName === 'svg') add(r);
  });
  if (photo) return;
  const walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (!node.textContent.trim() || node.parentElement.closest('style,script')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    Array.from(range.getClientRects()).forEach(add);
  }

  for (let again = true; again;) {
    again = false;
    for (let a = 0; a < boxes.length; a++) for (let b = boxes.length - 1; b > a; b--) {
      const p = boxes[a], q = boxes[b];
      // Same column of text, little or no vertical space between: merge. Widths must be similar, so a short
      // last line does not get the full width of the block above it.
      if (Math.abs(p.l - q.l) < 40 && Math.max(p.t, q.t) - Math.min(p.b, q.b) < 14) {
        boxes[a] = { l: Math.min(p.l, q.l), r: Math.max(p.r, q.r), t: Math.min(p.t, q.t), b: Math.max(p.b, q.b) };
        boxes.splice(b, 1); again = true;
      }
    }
  }

  // Find the edge: cheapest path left to right that stays near the low, empty part and never crosses words.
  const STEP = 6, ROW = 4, TOP = 62, BOTTOM = 610, PREF = 515;
  const cols = W / STEP + 1, rows = Math.floor((BOTTOM - TOP) / ROW) + 1;
  const yOf = (r) => TOP + r * ROW;
  // Where one slide hands over to the next. Both slides use the same number, so the edge joins up.
  const HAND = [540, 500, 525, 470, 510, 488, 532];
  const rowOf = (y) => Math.round((y - TOP) / ROW);
  const cost = (c, r) => {
    const x = c * STEP, y = yOf(r);
    // Worst: the edge on top of words. Less bad: close enough that the kraft sheet (13px above) or shadow touches.
    let worst = 0;
    for (const b of boxes) {
      if (x <= b.l - 10 || x >= b.r + 10) continue;
      if (y > b.t - 4 && y < b.b + 6) return 1000 + Math.abs(y - PREF) * 0.03;
      if (y > b.t - 12 && y <= b.t - 4) worst = Math.max(worst, (y - (b.t - 12)) * 6);
      if (y >= b.b + 6 && y < b.b + 24) worst = Math.max(worst, (b.b + 24 - y) * 6);
    }
    return worst + Math.abs(y - PREF) * 0.03;
  };
  let prev = new Array(rows).fill(Infinity);
  prev[rowOf(HAND[i % 7])] = 0;
  const from = [];
  for (let c = 1; c < cols; c++) {
    const next = new Array(rows).fill(Infinity), back = new Array(rows).fill(0);
    for (let r = 0; r < rows; r++) {
      const here = cost(c, r);
      const max = c <= 7 || c >= cols - 8 ? 20 : 7;
      for (let d = -max; d <= max; d++) {
        const p = r + d;
        if (p < 0 || p >= rows) continue;
        const v = prev[p] + Math.min(d * d * 0.12, 6 + Math.abs(d) * 0.5) + here;
        if (v < next[r]) { next[r] = v; back[r] = p; }
      }
    }
    prev = next; from[c] = back;
  }
  const path = new Array(cols);
  let r = rowOf(HAND[(i + 1) % 7]);
  for (let c = cols - 1; c >= 0; c--) { path[c] = yOf(r); if (c) r = from[c][r]; }
  const soft = path.map((y, c) => (c === 0 || c === cols - 1 ? y : (path[c - 1] + 2 * y + path[c + 1]) / 4));

  const noise = (x) => 4 * Math.sin(x / 23) + 3 * Math.sin(x / 7.3 + 1) + 2 * Math.sin(x / 3.1 + 2);
  const sheet = (lift) => soft.map((y, c) => {
    const x = c * STEP, at = i * W + x;
    return (c ? 'L' : 'M') + x + ' ' + (y - lift + noise(at) + (lift ? 2.5 * Math.sin(at / 11) : 0)).toFixed(1);
  }).join(' ') + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';

  const svg = `<svg class="paper-bg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 675" style="position:absolute;left:0;top:0;width:540px;height:675px;z-index:-1;pointer-events:none">
<defs><filter id="pp-s" x="-10%" y="-20%" width="120%" height="140%"><feDropShadow dx="0" dy="-4" stdDeviation="5" flood-color="#3b2a1a" flood-opacity=".22"/></filter>
<filter id="pp-g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .35  0 0 0 0 .27  0 0 0 0 .18  0 0 0 .20 0"/></filter></defs>
<rect width="540" height="675" filter="url(#pp-g)"/>
<path d="${sheet(13)}" fill="#dcc4a4" filter="url(#pp-s)"/>
<path d="${sheet(0)}" fill="#fffaf1" filter="url(#pp-s)"/>
<g transform="translate(270 14) rotate(${i % 2 ? 3 : -3})"><rect x="-52" y="-12" width="104" height="26" fill="#d8b98c" opacity=".62"/></g></svg>`;
  s.style.isolation = 'isolate';
  s.insertAdjacentHTML('afterbegin', svg);
}

// Adds the drawing script to a finished slide page.
function addPaper(html, i) {
  const script = `<script>(function(){var draw=${drawPaper.toString()};function go(){document.body.offsetHeight;document.fonts.ready.then(function(){draw(${Number(i) || 0});});}
if(document.readyState==='complete')go();else window.addEventListener('load',go);})();</script>`;
  const at = html.lastIndexOf('</body>');
  return at < 0 ? html + script : html.slice(0, at) + script + html.slice(at);
}

module.exports = { PAPER_DESIGNS, wantsPaper, addPaper };
