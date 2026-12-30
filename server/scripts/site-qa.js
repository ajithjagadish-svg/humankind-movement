#!/usr/bin/env node
/*
 * Whole-site QA for the live public website. Read-only.
 *
 *   node server/scripts/site-qa.js [--base https://humankindmovement.in] [--out DIR] [--limit N]
 *
 * Opens every page in the sitemap (plus any internal page they link to) in headless Chrome at
 * phone width, then reports what is broken, what is worth a look, and notes.
 *
 * Safe on the live site: it never submits a form (every non-GET request is blocked), it blocks
 * Google Analytics and PostHog so visitor numbers stay clean, and its user agent contains "bot"
 * so the server's own page-view counter skips it.
 * The admin panel has its own check: server/scripts/admin-smoke-test.js
 * Exit code: 0 nothing broken, 1 something broken, 2 the check itself failed.
 */
const fs = require('fs');
const path = require('path');
const tls = require('tls');
const puppeteer = require('puppeteer-core');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const BASE = arg('--base', 'https://humankindmovement.in').replace(/\/$/, '');
const OUT = path.resolve(arg('--out', path.join(__dirname, '../../drafts/site-qa')));
const LIMIT = Number(arg('--limit', 0));
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 hkm-qa-bot/1.0';
const BLOCK = /googletagmanager|google-analytics|analytics\.google|doubleclick|posthog|ipapi\.co/i;
const WHATSAPP = '919844059292';

const found = { broken: new Map(), look: new Map(), note: new Map() };
function report(level, problem, where) {
  if (!found[level].has(problem)) found[level].set(problem, new Set());
  if (where) found[level].get(problem).add(where);
}

const short = (u) => (u.startsWith(BASE) ? u.slice(BASE.length) || '/' : u);
const noHash = (u) => u.split('#')[0];

async function get(url, { read, ...opts } = {}) {
  try {
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(25000), ...opts });
    return { status: res.status, location: res.headers.get('location'), headers: res.headers, text: read ? await res.text() : '' };
  } catch (e) {
    return { status: 0, error: (e.cause && e.cause.code) || e.name, headers: new Headers(), text: '' };
  }
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

function certDaysLeft(host) {
  return new Promise((resolve) => {
    const socket = tls.connect(443, host, { servername: host, timeout: 10000 }, () => {
      const { valid_to: validTo } = socket.getPeerCertificate();
      socket.end();
      resolve(Math.floor((new Date(validTo) - Date.now()) / 86400000));
    });
    socket.on('error', () => resolve(null));
    socket.on('timeout', () => { socket.destroy(); resolve(null); });
  });
}

/* Runs inside the page. */
function readPage() {
  const all = (s) => [...document.querySelectorAll(s)];
  const meta = (s) => (document.querySelector(s) || {}).content || '';
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const jsonld = all('script[type="application/ld+json"]').map((s) => s.textContent);
  const labelled = (el) => el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.placeholder;
  return {
    title: document.title.trim(),
    description: meta('meta[name="description"]').trim(),
    ogImage: meta('meta[property="og:image"]'),
    canonical: (document.querySelector('link[rel="canonical"]') || {}).href || '',
    noindex: /noindex/i.test(meta('meta[name="robots"]')),
    viewport: meta('meta[name="viewport"]'),
    lang: document.documentElement.lang,
    h1: all('h1').map((h) => h.innerText.trim()),
    hreflang: all('link[rel="alternate"][hreflang]').map((l) => ({ lang: l.hreflang, href: l.href })),
    jsonld,
    switcher: all('a[data-lang]').map((a) => ({ lang: a.dataset.lang, path: a.pathname })),
    detectsCountry: all('script[src*="lang-detect"]').length > 0,
    ids: all('[id]').map((e) => e.id).concat(all('a[name]').map((e) => e.name)),
    links: all('a[href]').map((a) => ({ href: a.href, raw: a.getAttribute('href'), text: (a.textContent.trim() || a.getAttribute('aria-label') || a.querySelector('img')?.alt || '').trim(), event: a.dataset.gaEvent || '', shown: visible(a) })),
    assets: all('img[src], script[src], link[rel="stylesheet"], link[rel~="icon"], source[src], video[poster]').map((e) => e.currentSrc || e.src || e.href || e.poster).filter(Boolean),
    noAlt: all('img:not([alt])').map((i) => i.getAttribute('src')),
    unlabelled: all('form input:not([type=hidden]):not([type=submit]), form textarea, form select').filter((el) => !el.closest('[aria-hidden=true]') && visible(el) && !labelled(el)).map((el) => el.name || el.type),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    text: document.body ? document.body.innerText : '',
  };
}

function checkText(p, where) {
  const everything = [p.title, p.description, p.text, p.jsonld.join(' ')].join('\n');
  const snippet = (re, text = everything) => {
    const m = text.match(re);
    return m ? text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ').trim() : '';
  };
  const garbled = snippet(/â€|Ã[©¨±¼³]|Â[ ·°]|\uFFFD|%20[A-Za-z]|%E2%8/);
  if (garbled) report('broken', 'Garbled characters on the page', `${where}  "${garbled}"`);
  const filler = snippet(/lorem ipsum|\[object Object\]|\bundefined\b|\bNaN\b|\{\{|\bTODO\b/);
  if (filler) report('look', 'Looks like leftover code or filler text', `${where}  "${filler}"`);
  for (const [label, re] of [
    ['Says "certified", "specialist" or "NSCA"', /\bcertified\b|\bspecialist\b|\bNSCA\b/i],
    ['Says "weak core" or "weak back"', /\bweak (core|back)\b/i],
    ['Says "rehabilitation"', /\brehabilitat/i],
    ['Old in-person price (3,250)', /3[,. ]?250\b/],
  ]) {
    const s = snippet(re);
    if (s) report('look', label, `${where}  "${s}"`);
  }
  const phone = snippet(/\+91[\s-]?\d{5}[\s-]?\d{5}/, p.text);
  if (phone) report('look', 'Phone number shown in the page text', `${where}  "${phone}"`);
  const dashes = (p.text.match(/\u2014/g) || []).length;
  if (dashes) report('note', 'Pages with long dashes (needs your yes to change)', `${where} (${dashes})`);
}

(async () => {
  const started = Date.now();
  const sm = await get(BASE + '/sitemap.xml', { read: true });
  const inSitemap = [...sm.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace('https://humankindmovement.in', BASE));
  if (!inSitemap.length) throw new Error('sitemap.xml returned no pages (status ' + sm.status + ')');

  const extras = ['/', '/contact', '/intake', '/hello', '/postpartum-recovery-guide', '/es/', '/fr/'].map((p) => BASE + p);
  const queue = [...new Set([...inSitemap, ...extras])];
  const seen = new Set(queue);
  if (LIMIT) queue.splice(LIMIT);
  const pages = new Map();
  const linked = new Map(); // url -> pages that use it

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
  async function worker() {
    const tab = await browser.newPage();
    await tab.setUserAgent(UA);
    await tab.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
    await tab.setRequestInterception(true);
    let errors = [];
    tab.on('request', (r) => (r.method() !== 'GET' || BLOCK.test(r.url()) ? r.abort() : r.continue()));
    tab.on('pageerror', (e) => errors.push(e.message));
    tab.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|posthog|PostHog|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
    // Failed requests are recorded with their address, which the console message leaves out.
    tab.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() !== 'document') errors.push(`${r.status()} on ${r.url()}`); });
    tab.on('dialog', (d) => d.dismiss());
    while (queue.length) {
      const url = queue.shift();
      errors = [];
      try {
        const res = await tab.goto(url, { waitUntil: 'load', timeout: 45000 });
        await new Promise((r) => setTimeout(r, 700));
        const status = res ? res.status() : 0;
        if (status >= 400 || !status) { report('broken', 'Page does not open', `${short(url)} (${status})`); continue; }
        const p = await tab.evaluate(readPage);
        p.url = url;
        p.finalUrl = tab.url();
        p.errors = errors.slice();
        pages.set(url, p);
        for (const l of p.links) {
          if (!l.href.startsWith(BASE + '/')) continue;
          const target = noHash(l.href);
          if (!seen.has(target) && !LIMIT && !/\/(admin|api|assets)\b|\.(pdf|jpg|png|svg|zip)($|\?)/i.test(target)) {
            seen.add(target);
            queue.push(target);
          }
        }
      } catch (e) {
        report('broken', 'Page does not open', `${short(url)} (${e.message.split('\n')[0].slice(0, 80)})`);
      }
      if ((pages.size % 25) === 0) process.stderr.write(`  ${pages.size} pages read\n`);
    }
    await tab.close();
  }
  await Promise.all([worker(), worker(), worker(), worker()]);

  // A first visit from Spain or France gets forwarded by the page itself. Follow it and see where it lands.
  const forwarding = [...pages.values()].filter((p) => p.detectsCountry);
  await pool(forwarding.flatMap((p) => [['ES', 'Spain', p], ['FR', 'France', p]]), 4, async ([code, country, p]) => {
    const context = await browser.createBrowserContext();
    const tab = await context.newPage();
    await tab.setUserAgent(UA);
    await tab.setRequestInterception(true);
    let status = 0;
    tab.on('request', (r) => {
      if (/ipapi\.co/.test(r.url())) return r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ country_code: code }) });
      return r.method() !== 'GET' || BLOCK.test(r.url()) ? r.abort() : r.continue();
    });
    tab.on('response', (r) => { if (r.request().resourceType() === 'document') status = r.status(); });
    try {
      await tab.goto(p.url, { waitUntil: 'load', timeout: 45000 });
      await new Promise((r) => setTimeout(r, 2000));
      if (status >= 400) report('broken', `First-time visitor from ${country} is sent to a page that does not exist`, `${short(p.url)} -> ${short(tab.url())} (${status})`);
    } catch (e) {
      report('look', 'Could not test the Spain and France forwarding', `${short(p.url)} (${code})`);
    }
    await context.close();
  });
  await browser.close();

  const titles = new Map();
  const descriptions = new Map();
  for (const [url, p] of pages) {
    const where = short(url);
    const listed = inSitemap.includes(url);
    const use = (u) => { if (!linked.has(u)) linked.set(u, new Set()); linked.get(u).add(where); };

    if (noHash(p.finalUrl) !== url && listed) report('look', 'Sitemap address forwards somewhere else', `${where} -> ${short(p.finalUrl)}`);
    if (p.errors.length) report('broken', 'Script error on the page', `${where}  "${p.errors[0].slice(0, 120)}"`);
    if (p.overflow > 2) report('broken', 'Page is wider than a phone screen (sideways scroll)', `${where} (+${p.overflow}px)`);
    if (!p.viewport) report('broken', 'No phone screen setting (viewport)', where);
    if (!p.title) report('broken', 'No page title', where);
    else if (p.title.length > 70) report('look', 'Title too long for Google (over 70 letters)', `${where} (${p.title.length})`);
    if (!p.description && !p.noindex) report('look', 'No description for Google', where);
    else if (p.description.length > 170) report('look', 'Description too long for Google (over 170 letters)', `${where} (${p.description.length})`);
    if (!p.noindex && listed) {
      titles.set(p.title, [...(titles.get(p.title) || []), where]);
      if (p.description) descriptions.set(p.description, [...(descriptions.get(p.description) || []), where]);
    }
    if (p.h1.length !== 1) report('look', 'Page should have exactly one main heading', `${where} (has ${p.h1.length})`);
    if (!p.canonical && !p.noindex) report('look', 'No main address tag (canonical)', where);
    else if (p.canonical && listed && p.canonical.replace('https://humankindmovement.in', BASE) !== url) report('look', 'Main address tag points to a different page', `${where} -> ${short(p.canonical)}`);
    if (p.noindex && listed) report('broken', 'Page is in the sitemap but tells Google to skip it', where);
    if (!listed && !p.noindex && noHash(p.finalUrl) === url) report('note', 'Pages Google can index that are not in the sitemap', where);
    if (!p.ogImage && !p.noindex) report('look', 'No picture for link previews', where);
    const langWant = (where.match(/^\/(es|fr)(\/|$)/) || [])[1] || 'en';
    if (!p.lang.startsWith(langWant)) report('look', 'Page language tag is wrong', `${where} (says "${p.lang}")`);
    for (const block of p.jsonld) {
      try { JSON.parse(block); } catch (e) { report('broken', 'Google data block is not readable (JSON-LD)', where); }
    }
    if (p.noAlt.length) report('look', 'Picture without a text description', `${where}  ${p.noAlt[0]}`);
    if (p.unlabelled.length) report('look', 'Form box without a label', `${where}  ${p.unlabelled.join(', ')}`);
    checkText(p, where);

    // Outside the blog (where translated posts have their own names), switching language should keep the page.
    const bare = (u) => u.replace(/^\/(es|fr)(?=\/|$)/, '').replace(/\/$/, '') || '/';
    if (!/\/blog\//.test(where)) {
      const here = bare(new URL(url).pathname);
      const wrong = p.switcher.find((s) => bare(s.path) !== here);
      if (wrong) report('look', 'Language switch button goes to a different page', `${where} -> ${wrong.path}`);
    }

    for (const h of p.hreflang) {
      const other = pages.get(h.href.replace('https://humankindmovement.in', BASE));
      if (other && !other.hreflang.some((x) => x.href.replace('https://humankindmovement.in', BASE) === url)) {
        report('look', 'Language versions do not point back to each other', `${where} -> ${short(h.href)}`);
      }
      use(h.href);
    }
    for (const a of p.assets) if (!a.startsWith('data:') && !BLOCK.test(a)) use(a);
    if (p.ogImage) use(p.ogImage.replace('https://humankindmovement.in', BASE));

    for (const l of p.links) {
      if (l.shown && !l.text) report('look', 'Link or button with no words for screen readers', `${where}  ${short(l.href).slice(0, 80)}`);
      if (l.href.startsWith('tel:')) report('look', 'Call link (tel:) on the page', where);
      else if (/^https:\/\/(wa\.me|api\.whatsapp\.com)/.test(l.href)) {
        const u = new URL(l.href);
        const number = u.hostname === 'wa.me' ? u.pathname.slice(1) : u.searchParams.get('phone');
        if (number && number !== WHATSAPP) report('look', 'WhatsApp link to a different number', `${where}  ${number}`);
        const text = u.searchParams.get('text') || '';
        if (/%[0-9A-Fa-f]{2}/.test(text)) report('broken', 'WhatsApp message would arrive garbled', `${where}  "${text.slice(0, 80)}"`);
        if (/₹/.test(text)) report('look', 'WhatsApp message has the rupee sign (can garble when copied)', where);
        if (/intro call/i.test(l.text) && !l.event) report('look', 'Intro call button is not being counted', `${where}  "${l.text}"`);
      } else if (/^https?:/.test(l.href)) {
        use(l.href);
        const hash = l.href.split('#')[1];
        const target = pages.get(noHash(l.href));
        if (hash && target && !target.ids.includes(decodeURIComponent(hash))) report('look', 'Link jumps to a section that is not there', `${where} -> ${short(l.href)}`);
        if (l.href.startsWith('http://')) report('look', 'Link without https', `${where}  ${l.href.slice(0, 80)}`);
      }
      if (/^(#|javascript:void)$/.test(l.raw || '') && l.shown) report('look', 'Link that goes nowhere', `${where}  "${l.text}"`);
    }
  }
  for (const [t, where] of titles) if (where.length > 1) report('look', 'Several pages share one title', `"${t.slice(0, 60)}": ${where.join(', ')}`);
  for (const [d, where] of descriptions) if (where.length > 1) report('look', 'Several pages share one description', `"${d.slice(0, 60)}": ${where.join(', ')}`);

  const urls = [...linked.keys()].filter((u) => !pages.has(noHash(u)));
  process.stderr.write(`  checking ${urls.length} links and files\n`);
  await pool(urls, 8, async (url) => {
    const target = noHash(url).replace('https://humankindmovement.in', BASE);
    const internal = target.startsWith(BASE);
    let r = await get(target, { method: 'HEAD' });
    if (r.status === 0 || r.status >= 400) r = await get(target);
    const users = [...linked.get(url)];
    const where = `${short(target)}  (on ${users.slice(0, 3).join(', ')}${users.length > 3 ? ` and ${users.length - 3} more` : ''})`;
    if (r.status >= 300 && r.status < 400) {
      if (internal) report('look', 'Our own link forwards to another address', `${where} -> ${r.location}`);
    } else if (r.status === 404 || r.status === 410 || (internal && (r.status === 0 || r.status >= 400))) {
      report('broken', internal ? 'Broken link or missing file on our site' : 'Broken link to another site', `${where} (${r.status || r.error})`);
    } else if (r.status === 0 || r.status >= 400) {
      report('note', 'Outside links that block robots (open by hand to check)', `${where} (${r.status || r.error})`);
    }
  });

  if (BASE.startsWith('https://')) {
    const host = new URL(BASE).host;
    const days = await certDaysLeft(host);
    if (days === null) report('broken', 'Could not read the security certificate', host);
    else if (days < 14) report('broken', 'Security certificate ends soon', `${days} days left`);
    else report('note', 'Security certificate days left', String(days));
    for (const from of [`http://${host}/`, `https://www.${host}/`]) {
      const r = await get(from);
      const ok = r.status >= 300 && r.status < 400 && (r.location || '').startsWith(BASE);
      if (!ok) report('look', 'Other forms of the address do not forward to the main one', `${from} (${r.status || r.error}${r.location ? ' -> ' + r.location : ''})`);
    }
    const home = await get(BASE + '/');
    for (const h of ['strict-transport-security', 'x-content-type-options', 'content-security-policy', 'referrer-policy']) {
      if (!home.headers.get(h)) report('note', 'Optional safety header not set', h);
    }
  }
  const missing = await get(BASE + '/this-page-does-not-exist-qa');
  if (missing.status !== 404) report('broken', 'A wrong address does not show "not found"', String(missing.status));
  for (const p of ['/robots.txt', '/llms.txt', '/api/form-config']) {
    const r = await get(BASE + p);
    if (r.status !== 200) report('broken', 'Needed file or service is not answering', `${p} (${r.status || r.error})`);
  }

  const lines = [`# Website check, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '', `${pages.size} pages read, ${urls.length} links and files checked, ${Math.round((Date.now() - started) / 1000)} seconds.`, ''];
  for (const [level, heading] of [['broken', 'Broken'], ['look', 'Worth a look'], ['note', 'Notes']]) {
    lines.push(`## ${heading} (${found[level].size})`, '');
    for (const [problem, where] of found[level]) {
      lines.push(`### ${problem}: ${where.size || 1}`, ...[...where].map((w) => `- ${w}`), '');
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `report-${new Date().toISOString().slice(0, 10)}.md`);
  fs.writeFileSync(file, lines.join('\n'));

  console.log(lines[2]);
  for (const level of ['broken', 'look', 'note']) {
    console.log(`\n${level.toUpperCase()}`);
    for (const [problem, where] of found[level]) console.log(`  ${String(where.size).padStart(3)}  ${problem}   e.g. ${[...where][0] || ''}`);
  }
  console.log('\nFull report:', file);
  process.exit(found.broken.size ? 1 : 0);
})().catch((e) => { console.error('CHECK FAILED TO RUN:', e); process.exit(2); });
