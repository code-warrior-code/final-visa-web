/* Central event bus. Anything that happens on the site goes through emit():
   1. saved to the database
   2. pushed live to every logged-in admin (Socket.io)
   3. sent as an alert to Telegram (if configured)
   4. handed to any handler added with on() (useful for future features) */
const { Event } = require("./db");
const { notify } = require("./notify");

let io = null;
const handlers = [];

function attach(socketServer) { io = socketServer; }
function on(fn) { handlers.push(fn); }

const ALERT_TYPES = new Set([
  "form_submitted", "appointment_booked", "appointment_cancelled", "appointment_confirmed",
]);

async function emit(type, summary, data = {}) {
  let row = null;
  try {
    row = await Event.create({ type, summary, data: JSON.stringify(data) });
  } catch (e) { console.error("Event save failed:", e.message); }

  const payload = { id: row ? row.id : Date.now(), type, summary, data, createdAt: row ? row.createdAt : new Date() };
  if (io) io.to("admins").emit("event", payload);
  if (ALERT_TYPES.has(type)) notify(`🔔 ${summary}`).catch(() => {});

  for (const h of handlers) {
    try { await h(payload); } catch (e) { console.error("Handler error:", e.message); }
  }
  return payload;
}

module.exports = { emit, on, attach };
