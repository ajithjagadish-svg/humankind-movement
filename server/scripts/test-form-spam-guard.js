// Checks the spam filter on the public forms against a throwaway database.
// Sends nothing outside this computer. Run: node server/scripts/test-form-spam-guard.js
const assert = require('assert');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const realFetch = global.fetch;
let verdict = 'pass';
global.fetch = async (url, opts) => {
  const to = String(url);
  if (to.includes('formspree.io')) return new Response('{}');
  if (to.includes('turnstile')) {
    if (verdict === 'down') throw new Error('offline');
    if (verdict === 'badsecret') return Response.json({ success: false, 'error-codes': ['invalid-input-secret'] });
    return Response.json({ success: opts.body.get('response') === 'good' });
  }
  return realFetch(url, opts);
};
delete process.env.BREVO_API_KEY;
delete process.env.TURNSTILE_SITEKEY;
delete process.env.TURNSTILE_SECRET;
console.error = () => {};

(async () => {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const ContactSubmission = require('../models/ContactSubmission');

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use('/api', require('../routes/forms'));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;

  let visitor = 0;
  const post = async (path, body, headers = {}) => {
    visitor += 1;
    const res = await realFetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'do-connecting-ip': `10.0.0.${visitor}`, ...headers },
      body: JSON.stringify(body),
    });
    return res.status;
  };
  const good = { name: 'Test Person', email: 'test@example.com', phone: '9999999999', topic: 'Something else', message: 'Hello', elapsed: '20' };
  const saved = () => ContactSubmission.countDocuments();
  const check = async (label, fn) => {
    await fn();
    console.log('ok -', label);
  };

  await check('a normal enquiry is saved', async () => {
    assert.strictEqual(await post('/contact', good), 200);
    assert.strictEqual(await saved(), 1);
  });
  await check('numbers in place of text are refused and the server stays up', async () => {
    assert.strictEqual(await post('/contact', { name: 1, email: 2, phone: 3, topic: 'x', message: 4 }), 400);
    assert.strictEqual(await post('/ebook-signup', { email: { a: 1 } }), 400);
    assert.strictEqual(await post('/blog-subscribe', { email: 5, category: 'x' }), 400);
    assert.strictEqual(await post('/intake', { fullName: 1 }), 400);
    assert.strictEqual(await post('/event-enquiry', { name: { a: 1 } }), 400);
  });
  await check('a bad email address is refused', async () => {
    assert.strictEqual(await post('/contact', { ...good, email: 'not-an-email' }), 400);
  });
  await check('the trap field saves nothing', async () => {
    assert.strictEqual(await post('/contact', { ...good, _gotcha: 'bot' }), 200);
    assert.strictEqual(await saved(), 1);
  });
  await check('a form sent too fast is asked to try again', async () => {
    assert.strictEqual(await post('/contact', { ...good, elapsed: '0' }), 400);
  });
  await check('a post from another website is refused', async () => {
    assert.strictEqual(await post('/contact', good, { Origin: 'https://example.com' }), 403);
    assert.strictEqual(await saved(), 1);
  });
  await check('the eleventh post from one visitor is held back', async () => {
    const same = { 'do-connecting-ip': '10.9.9.9' };
    for (let i = 0; i < 10; i += 1) assert.strictEqual(await post('/contact', good, same), 200);
    assert.strictEqual(await post('/contact', good, same), 429);
  });
  await check('the robot check is off until both keys are set', async () => {
    assert.strictEqual((await (await realFetch(`${base}/form-config`)).json()).turnstileSiteKey, null);
  });

  process.env.TURNSTILE_SITEKEY = 'site';
  process.env.TURNSTILE_SECRET = 'secret';
  await check('with keys set, a post without a good pass is refused', async () => {
    assert.strictEqual((await (await realFetch(`${base}/form-config`)).json()).turnstileSiteKey, 'site');
    assert.strictEqual(await post('/contact', good), 400);
    assert.strictEqual(await post('/contact', { ...good, 'cf-turnstile-response': 'bad' }), 400);
    assert.strictEqual(await post('/contact', { ...good, 'cf-turnstile-response': 'good' }), 200);
  });
  await check('if Cloudflare is down or our key is wrong, real people still get through', async () => {
    verdict = 'down';
    assert.strictEqual(await post('/contact', { ...good, 'cf-turnstile-response': 'any' }), 200);
    verdict = 'badsecret';
    assert.strictEqual(await post('/contact', { ...good, 'cf-turnstile-response': 'any' }), 200);
  });

  server.close();
  await mongoose.disconnect();
  await mongo.stop();
  console.log('All spam filter checks passed.');
  process.exit(0);
})().catch((err) => {
  console.log('FAILED:', err.message);
  process.exit(1);
});
