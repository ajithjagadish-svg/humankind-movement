// Spam filter for the public forms. Same layers as the one built for drakshayortho.in:
// a hidden trap field, a "sent too fast" check, shape and size checks, a limit on how
// often one visitor can post, and Cloudflare Turnstile (the robot check).
//
// Turnstile only switches on when BOTH TURNSTILE_SITEKEY and TURNSTILE_SECRET are set,
// so the forms keep working before the keys are added.

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const OWN_HOSTS = ['humankindmovement.in', 'www.humankindmovement.in'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FIELD = 5000;
const MIN_SECONDS = 2;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_POSTS = 10;

const hits = new Map();

function turnstileSiteKey() {
  return process.env.TURNSTILE_SECRET ? process.env.TURNSTILE_SITEKEY || null : null;
}

// Every value must be text, or a list of text (checkbox groups). Without this, a
// number or object reaching `.trim()` throws and takes the whole server down.
function cleanShape(req, res, next) {
  const body = req.body || {};
  const isText = (v) => typeof v === 'string' && v.length <= MAX_FIELD;
  const ok = !Array.isArray(body) && Object.values(body).every((v) => (Array.isArray(v) ? v.length <= 30 && v.every(isText) : isText(v)));
  if (!ok) return res.status(400).json({ error: 'Something in the form did not look right. Please check and try again.' });
  if (body.email !== undefined && body.email !== '' && !EMAIL.test(String(body.email).trim())) {
    return res.status(400).json({ error: 'Please check your email address.' });
  }
  req.body = body;
  next();
}

function visitorAddress(req) {
  return req.get('do-connecting-ip') || req.get('cf-connecting-ip') || req.ip;
}

function rateLimit(req, res, next) {
  const now = Date.now();
  const key = `${req.path}|${visitorAddress(req)}`;
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_POSTS) {
    return res.status(429).json({ error: 'Too many tries. Please wait 10 minutes and try again.' });
  }
  recent.push(now);
  hits.set(key, recent);
  next();
}

function sameSite(req, res, next) {
  const origin = req.get('origin');
  if (!origin || origin === 'null') return next();
  let host = '';
  try {
    host = new URL(origin).hostname;
  } catch (err) {
    host = '';
  }
  if (host === req.hostname || OWN_HOSTS.includes(host)) return next();
  return res.status(403).json({ error: 'Not allowed.' });
}

async function robotCheck(req, res, next) {
  if (!turnstileSiteKey()) return next();
  const token = req.body['cf-turnstile-response'];
  const fail = () => res.status(400).json({
    error: 'Please complete the check above the button. If you cannot see it, message us on WhatsApp.',
  });
  if (!token || typeof token !== 'string') return fail();

  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: token });
  const ip = visitorAddress(req);
  if (ip) form.set('remoteip', ip);

  let result;
  try {
    const reply = await fetch(VERIFY_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(5000) });
    result = await reply.json();
  } catch (err) {
    // Cloudflare unreachable: keep the enquiry rather than lose a real person.
    console.error('Turnstile check could not run:', err.message);
    return next();
  }
  if (result.success) return next();
  const codes = result['error-codes'] || [];
  if (codes.some((c) => ['invalid-input-secret', 'missing-input-secret', 'internal-error'].includes(c))) {
    // Our own setup is wrong, not the visitor. Say so loudly and keep the enquiry.
    console.error('Turnstile is misconfigured or down:', codes.join(', '));
    return next();
  }
  return fail();
}

function traps(req, res, next) {
  // A person never sees the trap field. Pretend it worked so bots learn nothing.
  if (req.body._gotcha) return res.json({ ok: true });
  // Nobody fills a form this fast. Ask again instead of silently dropping it.
  const { elapsed } = req.body;
  if (elapsed !== undefined && Number(elapsed) < MIN_SECONDS) {
    return res.status(400).json({ error: 'That was very fast. Please press the button once more.' });
  }
  next();
}

function tidy(req, res, next) {
  delete req.body.elapsed;
  delete req.body['cf-turnstile-response'];
  next();
}

// Express 4 does not catch errors from async handlers; an uncaught one stops the server.
const safe = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const spamGuard = [sameSite, rateLimit, cleanShape, traps, robotCheck, tidy];

module.exports = { spamGuard, cleanShape, safe, turnstileSiteKey };
