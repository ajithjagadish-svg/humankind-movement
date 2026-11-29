// Emails a calendar invite (.ics) for a stall booking to the owner, through the same Brevo account used for guide emails.
const { EVENT, startsAt, label } = require('../config/event-slots');
const AdminUser = require('../models/AdminUser');

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const fold = (line) => {
  const out = []; let cur = '';
  for (const ch of line) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = ' '; } cur += ch; }
  out.push(cur); return out.join('\r\n');
};
const html = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function buildInvite({ id, time, name, details }, owner, sender) {
  const start = startsAt(time);
  const end = new Date(start.getTime() + EVENT.minutes * 60000);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Humankind Movement//Stall booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:REQUEST',
    'BEGIN:VEVENT', `UID:stall-${id}@humankindmovement.in`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`${EVENT.stall}: ${name} (${label(time)})`)}`, `LOCATION:${esc(EVENT.place)}`, `DESCRIPTION:${esc(details)}`,
    `ORGANIZER;CN=Humankind Movement:mailto:${sender}`,
    `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${owner}`,
    'STATUS:CONFIRMED', 'SEQUENCE:0',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Stall booking', 'TRIGGER:-PT5M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

async function ownerAddress() {
  if (process.env.BOOKING_CALENDAR_EMAIL) return process.env.BOOKING_CALENDAR_EMAIL;
  const admin = await AdminUser.findOne().sort({ createdAt: 1 }).select('email').lean();
  return admin && admin.email;
}

async function sendBookingInvite(booking) {
  if (!process.env.BREVO_API_KEY) { console.warn('sendBookingInvite: BREVO_API_KEY not configured'); return false; }
  const owner = await ownerAddress();
  if (!owner) { console.error('sendBookingInvite: no owner address'); return false; }
  const sender = process.env.BREVO_SENDER_EMAIL || 'hello@humankindmovement.in';
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: sender, name: 'Humankind Movement' },
      to: [{ email: owner }],
      subject: `${label(booking.time)} at ${EVENT.stall}: ${booking.name}`,
      htmlContent: `<p><b>${html(booking.name)}</b> booked <b>${label(booking.time)}</b> on ${EVENT.date}.</p><p>${html(booking.details).replace(/\n/g, '<br>')}</p>`,
      attachment: [{ name: 'invite.ics', content: Buffer.from(buildInvite(booking, owner, sender)).toString('base64') }],
    }),
  });
  if (!res.ok) { console.error('sendBookingInvite failed:', res.status, (await res.text()).slice(0, 200)); return false; }
  return true;
}

module.exports = { sendBookingInvite, buildInvite };
