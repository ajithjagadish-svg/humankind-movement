// Run: node --test server/lib/shareCard.test.js
// Guards the rule that no blog post is ever blocked from publishing, or shows a blank link preview,
// because a share card file is missing.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const express = require('express');
const BlogPost = require('../models/BlogPost');
const { renderShareCard } = require('./shareCard');
const { shareImageExists } = require('./blogStandards');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test('draws a 1200x630 PNG from a title and category', async () => {
  const png = await renderShareCard({ slug: 't1', title: 'A short title', categoryLabel: 'Movement' });
  assert.deepStrictEqual(png.subarray(0, 4), PNG);
  assert.strictEqual(png.readUInt32BE(16), 1200);
  assert.strictEqual(png.readUInt32BE(20), 630);
});

test('copes with a very long title and awkward characters', async () => {
  const title = 'Does a Walk After Dinner & a "Cold" Shower <Really> Change Sleep? '.repeat(3);
  const png = await renderShareCard({ slug: 't2', title, categoryLabel: 'Time Alone & Nervous System' });
  assert.deepStrictEqual(png.subarray(0, 4), PNG);
});

test('a post without a committed card still counts as having a share image', () => {
  assert.strictEqual(shareImageExists({ slug: 'brand-new-post-no-file', title: 'Brand new post' }), true);
  assert.strictEqual(shareImageExists({ slug: 'x', title: '' }), false);
});

test('GET /og/<slug>.png serves a card for a published post and 404s otherwise', async () => {
  const original = BlogPost.findOne;
  BlogPost.findOne = (q) => ({ select: () => ({ lean: async () => (q.slug === 'real-post' && q.status === 'published' ? { slug: 'real-post', title: 'Real post', categoryLabel: 'Movement' } : null) }) });
  const app = express();
  app.use('/og', require('../routes/shareCards'));
  const server = http.createServer(app).listen(0);
  const get = (p) => new Promise((resolve, reject) => http.get({ port: server.address().port, path: p }, (r) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => resolve({ status: r.statusCode, type: r.headers['content-type'], body: Buffer.concat(c) })); }).on('error', reject));
  try {
    const ok = await get('/og/real-post.png');
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.type, 'image/png');
    assert.deepStrictEqual(ok.body.subarray(0, 4), PNG);
    assert.strictEqual((await get('/og/no-such-post.png')).status, 404);
  } finally {
    BlogPost.findOne = original;
    server.close();
  }
});

test('GET /og/<slug>.png also serves translated posts (no English-only filter)', async () => {
  const original = BlogPost.findOne;
  let asked;
  BlogPost.findOne = (q) => { asked = q; return { select: () => ({ lean: async () => ({ slug: q.slug, title: 'Por qu\u00e9 duelen las rodillas', categoryLabel: 'Movimiento' }) }) }; };
  const app = express();
  app.use('/og', require('../routes/shareCards'));
  const server = http.createServer(app).listen(0);
  try {
    const status = await new Promise((resolve, reject) => http.get({ port: server.address().port, path: '/og/por-que.png' }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
    assert.strictEqual(status, 200);
    assert.strictEqual(asked.locale, undefined);
  } finally {
    BlogPost.findOne = original;
    server.close();
  }
});
