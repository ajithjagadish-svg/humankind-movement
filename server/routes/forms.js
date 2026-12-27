const express = require('express');
const crypto = require('crypto');
const ContactSubmission = require('../models/ContactSubmission');
const IntakeSubmission = require('../models/IntakeSubmission');
const EbookLead = require('../models/EbookLead');
const Subscriber = require('../models/Subscriber');
const CATEGORIES = require('../config/categories');
const { sendResourceEmail, sendSubscriptionConfirmEmail } = require('../services/mailer');
const EventBooking = require('../models/EventBooking');
const { EVENT, upcomingSlots, label } = require('../config/event-slots');
const { sendBookingInvite } = require('../services/bookingInvite');
const { spamGuard, cleanShape, safe, turnstileSiteKey } = require('../middleware/spamGuard');

const router = express.Router();

const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xvzezebd';

// Fire-and-forget: the contact form's "email me on submit" behaviour stays
// working through Formspree, but the client never talks to Formspree
// directly anymore and the response to the visitor never waits on it.
function forwardToFormspree(body) {
  fetch(FORMSPREE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  }).catch((err) => {
    console.error('Formspree forwarding failed:', err.message);
  });
}

const CONTACT_LOCALES = ['en', 'es', 'fr'];

// The form script asks this to know whether to show the robot check.
router.get('/form-config', (req, res) => {
  res.json({ turnstileSiteKey: turnstileSiteKey() });
});

router.post('/contact', spamGuard, safe(async (req, res) => {
  const { name, email, phone, topic, location, message, locale, _gotcha } = req.body;

  // Honeypot: a bot fills every field, a human never sees this one. Pretend
  // success either way so bots don't learn to avoid it.
  if (_gotcha) return res.json({ ok: true });

  if (!name || !email || !phone || !topic || !message) {
    return res.status(400).json({ error: 'Please fill in all required fields.' });
  }

  const submissionLocale = CONTACT_LOCALES.includes(locale) ? locale : 'en';

  await ContactSubmission.create({
    name: name.trim(),
    email: email.trim(),
    phone: phone.trim(),
    topic,
    location: (location || '').trim(),
    message: message.trim(),
    locale: submissionLocale,
  });

  const localeSuffix = submissionLocale === 'en' ? '' : ` (${submissionLocale.toUpperCase()})`;
  forwardToFormspree({ name, email, phone, topic, location, message, _subject: `New contact form message from Humankind Movement${localeSuffix}` });

  res.json({ ok: true });
}));

const REQUIRED_INTAKE_FIELDS = [
  'fullName',
  'email',
  'mobileNumber',
  'dateOfBirth',
  'height',
  'bodyWeight',
  'location',
  'emergencyContact',
  'healthHistory',
  'currentPainOrDiscomfort',
  'sleepHours',
  'typicalDay',
  'activityLevel',
  'fitnessEquipment',
  'goal',
  'dietaryPreference',
  'sessionPreference',
];

router.post('/intake', spamGuard, safe(async (req, res) => {
  const body = req.body;

  if (body._gotcha) return res.json({ ok: true });

  const missing = REQUIRED_INTAKE_FIELDS.some((field) => !body[field]);
  if (missing || !body.agreesToReschedulingPolicy) {
    return res.status(400).json({ error: 'Please fill in all required fields and agree to the rescheduling policy.' });
  }

  await IntakeSubmission.create({
    ...body,
    lifestyleHabits: [].concat(body.lifestyleHabits || []),
    agreesToReschedulingPolicy: Boolean(body.agreesToReschedulingPolicy),
  });

  res.json({ ok: true });
}));

// Short sign-up behind the QR code at stalls and events (hello.html). Stored as a
// contact submission so it shows in the admin's existing list.
const EVENT_INTERESTS = [
  'Breathing and movement assessment',
  'One-to-one coaching for aches and pains',
  'Postpartum movement coaching',
  'Movement coaching for neurodivergent people',
  'Corporate or community workshop',
  'Not sure yet',
];

// Free places per upcoming time slot at the event.
router.get('/event-slots', safe(async (req, res) => {
  const taken = await EventBooking.aggregate([{ $match: { date: EVENT.date } }, { $group: { _id: '$time', n: { $sum: 1 } } }]);
  const used = Object.fromEntries(taken.map((t) => [t._id, t.n]));
  res.set('Cache-Control', 'no-store');
  res.json({
    date: EVENT.date,
    stall: EVENT.stall,
    slots: upcomingSlots().map((time) => ({ time, label: label(time), left: Math.max(0, EVENT.capacity - (used[time] || 0)) })),
  });
}));

// Takes the first free seat in a slot; returns null when the slot is full.
async function reserveSlot(data) {
  await EventBooking.init();
  const same = await EventBooking.findOne({ date: data.date, time: data.time, phone: data.phone });
  if (same) return { booking: same, repeat: true };
  for (let seat = 1; seat <= EVENT.capacity; seat += 1) {
    try {
      return { booking: await EventBooking.create({ ...data, seat }), repeat: false };
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }
  return null;
}

router.post('/event-enquiry', cleanShape, safe(async (req, res) => {
  const body = req.body || {};

  if (body._gotcha) return res.json({ ok: true });

  const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const name = text(body.name, 80);
  const phone = text(body.phone, 20);
  const digits = phone.replace(/\D/g, '');
  const interests = [].concat(body.interests || []).filter((i) => EVENT_INTERESTS.includes(i));

  if (!name || digits.length < 10 || digits.length > 15) {
    return res.status(400).json({ error: 'Please add your name and a WhatsApp number with at least 10 digits.' });
  }
  if (!interests.length) {
    return res.status(400).json({ error: 'Please pick at least one thing you are interested in.' });
  }
  if (body.consent !== 'yes') {
    return res.status(400).json({ error: 'Please tick the box so we may contact you.' });
  }

  const slot = text(body.slot, 5);
  let reservation = null;
  if (slot) {
    if (!upcomingSlots().includes(slot)) {
      return res.status(409).json({ error: 'That time has passed. Please pick another time.' });
    }
    reservation = await reserveSlot({ date: EVENT.date, time: slot, name, phone: digits, interests });
    if (!reservation) {
      return res.status(409).json({ error: `${label(slot)} just filled up. Please pick another time.` });
    }
    if (reservation.repeat) return res.json({ ok: true, slot: label(slot), stall: EVENT.stall });
  }

  const topic = slot ? `Stall booking ${label(slot)}: ${interests.join(', ')}` : `Stall sign-up: ${interests.join(', ')}`;
  const message = [
    `Time slot: ${slot ? `${label(slot)} on ${EVENT.date}` : 'none, message me'}`,
    `Interested in: ${interests.join(', ')}`,
    `Best time: ${text(body.bestTime, 20) || 'Any time'}`,
    `Note: ${text(body.note, 500) || 'None'}`,
    'Consent to contact on WhatsApp or phone: yes',
  ].join('\n');

  try {
    await ContactSubmission.create({ name, email: 'Not given', phone, topic, location: 'QR sign-up page (/hello)', message });
  } catch (err) {
    if (reservation) await EventBooking.deleteOne({ _id: reservation.booking._id });
    throw err;
  }

  if (reservation) {
    const { booking } = reservation;
    const details = `Looking for: ${interests.join(', ')}\nName: ${name}\nWhatsApp: ${phone}\nNote: ${text(body.note, 500) || 'None'}`;
    sendBookingInvite({ id: booking._id.toString(), time: slot, name, details })
      .then((sent) => sent && EventBooking.updateOne({ _id: booking._id }, { inviteSent: true }))
      .catch((err) => console.error('sendBookingInvite failed:', err.message));
  }

  forwardToFormspree({ name, phone, message, _subject: 'New stall sign-up from Humankind Movement' });

  res.json({ ok: true, ...(slot ? { slot: label(slot), stall: EVENT.stall } : {}) });
}));

router.post('/ebook-signup', spamGuard, safe(async (req, res) => {
  const { name, email, mobileNumber, resource, _gotcha } = req.body;

  if (_gotcha) return res.json({ ok: true });

  if (!email) {
    return res.status(400).json({ error: 'Please share your email.' });
  }

  const resourceSlug = (resource || '').trim() || undefined;

  await EbookLead.create({
    name: (name || '').trim(),
    email: email.trim(),
    mobileNumber: (mobileNumber || '').trim(),
    resource: resourceSlug,
  });

  forwardToFormspree({ name, email, mobileNumber, resource, _subject: 'New free guide signup from Humankind Movement' });

  if (resourceSlug) {
    sendResourceEmail({ to: email.trim(), resourceSlug }).catch((err) => {
      console.error('sendResourceEmail failed:', err.message);
    });
  }

  res.json({ ok: true });
}));

router.post('/blog-subscribe', spamGuard, safe(async (req, res) => {
  const { email, category, _gotcha } = req.body;

  if (_gotcha) return res.json({ ok: true });

  const cat = CATEGORIES.find((c) => c.key === category);
  if (!email || !cat) {
    return res.status(400).json({ error: 'Please share your email and pick a topic.' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  let subscriber = await Subscriber.findOne({ email: normalizedEmail });

  if (!subscriber) {
    subscriber = await Subscriber.create({
      email: normalizedEmail,
      categories: [cat.key],
      status: 'pending',
      confirmToken: crypto.randomBytes(24).toString('hex'),
      unsubscribeToken: crypto.randomBytes(24).toString('hex'),
    });
  } else {
    if (!subscriber.categories.includes(cat.key)) subscriber.categories.push(cat.key);
    if (subscriber.status === 'unsubscribed') {
      subscriber.status = 'pending';
      subscriber.confirmToken = crypto.randomBytes(24).toString('hex');
    }
    await subscriber.save();
  }

  if (subscriber.status === 'pending') {
    const confirmUrl = `https://humankindmovement.in/blog/subscribe/confirm/${subscriber.confirmToken}`;
    sendSubscriptionConfirmEmail({ to: normalizedEmail, categoryLabel: cat.label, confirmUrl }).catch((err) => {
      console.error('sendSubscriptionConfirmEmail failed:', err.message);
    });
  }

  res.json({ ok: true });
}));

module.exports = router;
