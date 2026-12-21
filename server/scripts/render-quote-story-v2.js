// Quote-card Stories in the category designs (v2, 2026-10-25). Replaces the old look of render-quote-story.js for every card from post 19 onward
// (Ajith: "Relook at the quote-card design for stories and update them if needed. Do it only for the upcoming ones."; the weekly refill task now uses THIS script).
// Words are never changed here: each text is an exact line Ajith has already published. Only the look changed: bigger type for a phone, no blurred orbs,
// a category palette with one emphasised phrase, text kept clear of Instagram's top and bottom UI strips. Canvas 540x960 CSS px at 2x = 1080x1920.
// Designs: postpartum (blush, serif + handwriting), movement (red slab, condensed emphasis), breath (paper + red-to-teal wave), nervous (dark + trace).
//   node server/scripts/render-quote-story-v2.js                 # render only cards whose PNG is missing (the weekly refill run); copies to the repo and the Desktop folder
//   node server/scripts/render-quote-story-v2.js --force         # re-render every card, backing up any existing PNG first (backup folder is dated)
//   node server/scripts/render-quote-story-v2.js --out=<folder>  # preview all cards into a folder, touches nothing else
// APPEND-ONLY: add new cards at the END of CARDS. Never edit or delete an existing entry. Fields: slug, design, eye (1 to 3 word label), em (an EXACT substring of
// text, 2 to 6 words, the phrase to emphasise), text (exact published line). Pick the design by topic: after birth, pregnancy, pelvic floor = postpartum; training,
// injury, strength, jumping = movement; sleep, stress, nervous system, food = nervous; breath, self-awareness, habits = breath. Do not use the same design for more
// than 3 cards in a row if the topics allow it.
require('dotenv').config();
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..', '..');
const REPO_DIR = path.join(ROOT, 'assets', 'img', 'stories');
const DESKTOP_DIR = path.join(os.homedir(), 'Desktop', 'Mind, Body and Soul Work', 'Social Media', 'stories-quote-cards');
const stamp = new Date().toISOString().slice(0, 10);
const BACKUP_DIR = path.join(os.homedir(), 'Desktop', 'carousel-test', 'claude', stamp + '-quote-cards-BACKUP');
const FONT = path.join(ROOT, 'server', 'assets', 'fonts', 'Caveat.ttf');
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FORCE = process.argv.includes('--force') || process.argv.includes('--apply');
const outArg = process.argv.find((a) => a.startsWith('--out='));

const MARK = (ink, acc) => `<svg class="mark" viewBox="328 294 152 153" xmlns="http://www.w3.org/2000/svg"><rect x="398.7" y="294.3" width="11.7" height="59.4" fill="${ink}"/><rect x="398.7" y="387" width="11.7" height="59.4" fill="${ink}"/><rect x="328.5" y="364.5" width="59.4" height="11.7" fill="${acc}"/><rect x="420.3" y="364.5" width="59.4" height="11.7" fill="${acc}"/></svg>`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// text = the exact existing line; em = the phrase to emphasise (must appear inside text); eye = small label.
const CARDS = [
  { slug: 'relationship-built-through-repetition', design: 'breath', eye: 'Self-awareness', em: 'repetition, not revelation',
    text: 'A relationship with yourself, like any relationship, is built through repetition, not revelation.' },
  { slug: 'goal-not-to-forget-injury', design: 'movement', eye: 'Injury and training', em: 'stop letting it write the whole program',
    text: 'The goal is not to forget the injury happened. It is to stop letting it write the whole program.' },
  { slug: 'doing-less-more-slowly', design: 'movement', eye: 'Slow reps', em: 'not a lesser version of training',
    text: 'Doing less, more slowly, is not a lesser version of training. For a lot of people, it is the first version that actually asks anything of them.' },
  { slug: 'food-awareness-paying-attention', design: 'nervous', eye: 'Food awareness', em: 'paying attention before you decide',
    text: 'Food awareness means paying attention before you decide, not obeying a decision someone else already made for you.' },
  { slug: 'recovery-not-a-deadline', design: 'postpartum', eye: 'After birth', em: 'not a deadline',
    text: 'Recovery here is not a deadline, it is several different processes moving at different speeds in the same body.' },
  { slug: 'gap-doesnt-mean-nothing-improving', design: 'postpartum', eye: 'After birth', em: 'nothing is improving',
    text: "A gap that doesn't change doesn't mean nothing is improving." },
  { slug: 'building-environment-before-born', design: 'postpartum', eye: 'Pregnancy', em: "before they're even born",
    text: "It's part of the environment you're building for someone else before they're even born." },
  { slug: 'body-mind-same-timeline', design: 'postpartum', eye: 'After birth', em: 'the same timeline',
    text: 'The body and the mind are not on separate timelines here. They are the same timeline.' },
  { slug: 'strength-is-body-mind-soul-awareness', design: 'breath', eye: 'Strength', em: 'body, mind, and soul',
    text: 'Strength is body, mind, and soul awareness' },
  { slug: 'mobility-can-you-be-trusted', design: 'movement', eye: 'Mobility', em: 'whether you can be trusted',
    text: 'Flexibility asks how far you can go. Mobility asks whether you can be trusted once you get there.' },
  { slug: 'plan-built-around-real-life', design: 'nervous', eye: 'Food', em: 'the life someone actually has',
    text: 'The plan, if one comes at all, has to be built around the life someone actually has, not the life a template assumes they have.' },
  { slug: 'pelvic-floor-system-to-reintegrate', design: 'postpartum', eye: 'Pelvic floor', em: 'system to reintegrate',
    text: 'The pelvic floor is not a muscle to isolate, it is a system to reintegrate' },
  { slug: 'your-best-breathing-pace', design: 'breath', eye: 'Breathing', em: 'may be yours',
    text: 'Your best breathing pace may be yours, not a number from an app.' },
  { slug: 'better-posture-range-of-positions', design: 'movement', eye: 'Posture', em: 'the range of positions',
    text: 'Better posture is not a position you achieve and hold. It is the range of positions your body can move through without bracing against itself.' },
  { slug: 'settled-through-movement-first', design: 'nervous', eye: 'Nervous system', em: 'through movement before',
    text: 'The nervous system gets settled through movement before it gets settled through conversation' },
  { slug: 'understanding-the-person-is-the-work', design: 'movement', eye: 'Programming', em: 'Understanding the person',
    text: 'The exercise is the easy part. Understanding the person it is going to for the next twelve weeks is the actual work.' },
  { slug: 'noticing-accurately-is-the-hard-part', design: 'breath', eye: 'Awareness', em: 'Noticing accurately',
    text: 'The correction is not the hard part. Noticing accurately, without immediately trying to fix what you notice, is the hard part.' },
  { slug: 'moral-story-around-the-food', design: 'nervous', eye: 'Food', em: 'moral story wrapped around the food',
    text: 'The food itself was rarely the actual problem. The moral story wrapped around the food was.' },
  { slug: 'functional-is-the-fit', design: 'movement', eye: 'Functional training', em: 'the fit between the exercise',
    text: 'Functional was never a description of the exercise. It was always a description of the fit between the exercise and the person doing it.' },
  { slug: 'full-calendar-hiding-place', design: 'breath', eye: 'Time alone', em: 'its own kind of hiding place',
    text: 'A full calendar can be its own kind of hiding place.' },
];

function withEm(text, em, cls) {
  const i = text.indexOf(em);
  if (i < 0) throw new Error('emphasis not in text: ' + em);
  return esc(text.slice(0, i)) + `<span class="${cls}">${esc(em)}</span>` + esc(text.slice(i + em.length));
}
function sizeFor(len, big) {
  const s = len <= 62 ? big : len <= 100 ? big - 6 : len <= 125 ? big - 10 : big - 13;
  return s;
}
function ecg(n, y0) {
  // spiky trace that flattens to the right (illustrative, like the nervous carousel)
  let d = `M0 ${y0}`;
  let x = 0;
  const peaks = n;
  for (let k = 0; k < peaks; k++) {
    const a = 70 * Math.pow(1 - k / peaks, 1.3) + 4;
    d += ` L${x + 34} ${y0} L${x + 44} ${y0 - a * 0.35} L${x + 54} ${y0 + a * 0.5} L${x + 66} ${y0 - a} L${x + 78} ${y0 + a * 0.6} L${x + 88} ${y0}`;
    x += 98;
  }
  return d + ` L540 ${y0}`;
}

const BASE = `*{box-sizing:border-box;margin:0;padding:0}body{width:540px;height:960px;overflow:hidden;font-family:"Avenir Next","Avenir",-apple-system,"Helvetica Neue",Arial,sans-serif}
@font-face{font-family:"Caveat";src:url("file://${FONT}")}
.s{width:540px;height:960px;position:relative;overflow:hidden}
.hand{font-family:"Caveat","Bradley Hand",cursive}
.eye{position:absolute;left:46px;top:150px;font-size:15px;font-weight:800;letter-spacing:.16em;text-transform:uppercase}
.q{position:absolute;left:46px;right:46px;top:210px;bottom:230px;display:flex;align-items:center}
.q p{width:100%}
.foot{position:absolute;left:46px;right:46px;bottom:142px;display:flex;justify-content:space-between;align-items:center;padding-top:16px}
.brand{display:flex;align-items:center;gap:10px}.mark{width:26px;height:26px}
.wm{font-size:14px;font-weight:800;letter-spacing:.05em;text-transform:uppercase}
.hd{font-size:14px;font-weight:500}`;

function html(c) {
  const len = c.text.length;
  if (c.design === 'postpartum') {
    const ink = '#3b2723', acc = '#c4584a', muted = '#7a5f58';
    return `<style>${BASE}
.s{background:#f8ebe3;color:${ink}}
.eye{color:${acc}}
.q p{font-family:"Didot","Bodoni 72","Baskerville",Georgia,serif;font-size:${sizeFor(len, 52)}px;line-height:1.22}
.em{font-family:"Caveat","Bradley Hand",cursive;font-size:1.2em;line-height:1;color:${acc};text-decoration:underline wavy ${acc};text-decoration-thickness:2px;text-underline-offset:7px}
.foot{border-top:1px solid rgba(59,39,35,.16)}.wm{color:${ink}}.hd{color:${muted}}
.blob{position:absolute;width:300px;height:300px;border-radius:50%;background:#f0b9a8;opacity:.5;right:-100px;top:-70px}
.pl{position:absolute;color:${acc};font-size:26px;opacity:.7}
</style><div class="s"><div class="blob"></div><div class="pl" style="right:150px;top:176px">+</div>
<svg style="position:absolute;inset:0;opacity:.06;mix-blend-mode:multiply" width="540" height="960"><filter id="n"><feTurbulence baseFrequency=".85" numOctaves="2"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>
<div class="eye">${esc(c.eye)}</div><div class="q"><p>${withEm(c.text, c.em, 'em')}</p></div>
<div class="foot"><div class="brand">${MARK(ink, acc)}<span class="wm">Humankind Movement</span></div><span class="hd">@humankind_movement</span></div></div>`;
  }
  if (c.design === 'movement') {
    const ink = '#1a1a1a', acc = '#d63a2a', muted = '#5c5b55';
    return `<style>${BASE}
.s{background:#f1ede7;color:${ink}}
.slab{position:absolute;left:0;top:0;bottom:0;width:20px;background:${acc}}
.eye{color:${acc};left:50px}
.q{left:50px}
.q p{font-size:${sizeFor(len, 44) - 4}px;line-height:1.2;font-weight:700;letter-spacing:-.005em}
.em{font-family:"Avenir Next Condensed","Avenir Next",Arial Narrow,sans-serif;font-weight:800;text-transform:uppercase;color:${acc};font-size:1.36em;line-height:1.04;letter-spacing:.005em}
.foot{left:50px;border-top:3px solid ${ink}}.wm{color:${ink}}.hd{color:${muted}}
</style><div class="s"><div class="slab"></div>
<div class="eye">${esc(c.eye)}</div><div class="q"><p>${withEm(c.text, c.em, 'em')}</p></div>
<div class="foot"><div class="brand">${MARK(ink, acc)}<span class="wm">Humankind Movement</span></div><span class="hd">@humankind_movement</span></div></div>`;
  }
  if (c.design === 'breath') {
    const ink = '#1a1a1a', acc = '#3d7a70', muted = '#5c5b55';
    // wave that settles: busy at left, calm at right, drawn across the lower third
    let d = '';
    const W = 540, Y0 = 705, a0 = 38;
    for (let x = 0; x <= W; x += 4) {
      const t = x / W, wl = 40 + 140 * t, amp = a0 * Math.pow(1 - t, 1.1) + 4;
      const ph = (2 * Math.PI * (x / (40 + 70 * t)));
      d += (x ? 'L' : 'M') + x + ' ' + (Y0 - amp * Math.sin(ph)).toFixed(1) + ' ';
    }
    return `<style>${BASE}
.s{background:linear-gradient(to bottom,#f7f3ec,#ebf0e8);color:${ink}}
.eye{color:${acc}}
.q p{font-size:${sizeFor(len, 46)}px;line-height:1.14;font-weight:800;letter-spacing:-.01em}
.em{color:${acc}}
.foot{border-top:1px solid rgba(26,26,26,.16)}.wm{color:${ink}}.hd{color:${muted}}
</style><div class="s"><svg style="position:absolute;left:0;top:0" width="540" height="960"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="540" y2="0"><stop offset="0" stop-color="#c0392b"/><stop offset=".6" stop-color="#3d7a70"/><stop offset="1" stop-color="#3d7a70"/></linearGradient></defs><path d="${d}" fill="none" stroke="url(#g)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
<div class="eye">${esc(c.eye)}</div><div class="q" style="bottom:340px"><p>${withEm(c.text, c.em, 'em')}</p></div>
<div class="foot"><div class="brand">${MARK(ink, '#c0392b')}<span class="wm">Humankind Movement</span></div><span class="hd">@humankind_movement</span></div></div>`;
  }
  // nervous: dark card with a trace that flattens
  const ink = '#f6eee6', acc = '#ff6a4d', muted = 'rgba(246,238,230,.62)';
  return `<style>${BASE}
.s{background:linear-gradient(to bottom,#14100d,#2a1c18);color:${ink}}
.eye{color:${acc}}
.q p{font-size:${sizeFor(len, 46)}px;line-height:1.16;font-weight:800;letter-spacing:-.01em}
.em{color:${acc}}
.foot{border-top:1px solid rgba(246,238,230,.2)}.wm{color:${ink}}.hd{color:${muted}}
</style><div class="s"><svg style="position:absolute;left:0;top:0" width="540" height="960"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="540" y2="0"><stop offset="0" stop-color="#ff6a4d"/><stop offset=".55" stop-color="#e8b4a0"/><stop offset="1" stop-color="#3d7a70"/></linearGradient></defs><path d="${ecg(5, 700)}" fill="none" stroke="url(#g)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
<div class="eye">${esc(c.eye)}</div><div class="q" style="bottom:340px"><p>${withEm(c.text, c.em, 'em')}</p></div>
<div class="foot"><div class="brand">${MARK(ink, '#c0392b')}<span class="wm">Humankind Movement</span></div><span class="hd">@humankind_movement</span></div></div>`;
}

(async () => {
  const outDir = outArg ? outArg.slice(6) : null;
  for (const c of CARDS) if (c.text.includes('—')) throw new Error('em dash in ' + c.slug);
  for (const c of CARDS) if (!c.text.includes(c.em)) throw new Error('em not in text: ' + c.slug);
  const todo = outDir || FORCE ? CARDS : CARDS.filter((c) => !fs.existsSync(path.join(REPO_DIR, c.slug + '.png')));
  console.log(`${CARDS.length} cards, rendering ${todo.length}`);
  if (!todo.length) return process.exit(0);
  const target = outDir || path.join(os.tmpdir(), 'quote-story-v2');
  fs.mkdirSync(target, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 540, height: 960, deviceScaleFactor: 2 });
  for (const c of todo) {
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>${html(c)}</body></html>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(target, c.slug + '.png');
    await page.screenshot({ path: out });
    if (!outDir) {
      for (const dir of [REPO_DIR, DESKTOP_DIR]) {
        try {
          fs.mkdirSync(dir, { recursive: true });
          const dest = path.join(dir, c.slug + '.png');
          if (fs.existsSync(dest)) {
            fs.mkdirSync(BACKUP_DIR, { recursive: true });
            const bk = path.join(BACKUP_DIR, (dir === REPO_DIR ? 'repo-' : 'desktop-') + c.slug + '.png');
            if (!fs.existsSync(bk)) fs.copyFileSync(dest, bk);
          }
          fs.copyFileSync(out, dest);
        } catch (e) { console.warn(`  (could not write ${c.slug} to ${dir}: ${e.message})`); }
      }
    }
    console.log('rendered', c.slug, c.design);
  }
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
