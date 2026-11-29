const mongoose = require('mongoose');

// One row per person per time slot. The unique index on (date, time, seat) is what stops overbooking,
// even when two people press the button at the same moment.
const EventBookingSchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    time: { type: String, required: true },
    seat: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    interests: { type: [String], default: [] },
    inviteSent: { type: Boolean, default: false },
  },
  { timestamps: true }
);
EventBookingSchema.index({ date: 1, time: 1, seat: 1 }, { unique: true });

module.exports = mongoose.model('EventBooking', EventBookingSchema);
