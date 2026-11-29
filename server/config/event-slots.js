// Bookable time slots for one event. Change these for the next event; once the date has passed no slots are offered.
const EVENT = {
  date: '2026-11-29', open: '09:00', close: '21:30', minutes: 15,
  capacity: 1,                       // one assessment bed, so one booking per slot
  place: 'Stall 43, L&T South City', stall: 'Stall 43', utcOffsetMinutes: 330,
};

const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const label = (t) => { const m = toMinutes(t); const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
// start of a slot as a real moment in time
const startsAt = (t, event = EVENT) => new Date(Date.parse(`${event.date}T${t}:00Z`) - event.utcOffsetMinutes * 60000);

// slots that have not finished starting: a slot stays bookable until 5 minutes after it begins
function upcomingSlots(now = new Date(), event = EVENT) {
  const out = [];
  for (let m = toMinutes(event.open); m + event.minutes <= toMinutes(event.close); m += event.minutes) {
    const time = toTime(m);
    if (startsAt(time, event).getTime() + 5 * 60000 >= now.getTime()) out.push(time);
  }
  return out;
}

module.exports = { EVENT, upcomingSlots, startsAt, label };
