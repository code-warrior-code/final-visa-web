const { Appointment } = require("./db");
const cfg = require("./config");

const pad = (n) => String(n).padStart(2, "0");

function todayStr() {
  // Office is in Pakistan (UTC+5), so "today" must follow that, not the server's timezone
  const now = new Date(Date.now() + 5 * 3600 * 1000);
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
}
function nowHourPK() {
  return new Date(Date.now() + 5 * 3600 * 1000).getUTCHours();
}

function isValidDateStr(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const dt = new Date(d + "T00:00:00Z");
  return !isNaN(dt) && dt.toISOString().slice(0, 10) === d;
}

function dateError(d) {
  if (!isValidDateStr(d)) return "Invalid date.";
  const today = todayStr();
  if (d < today) return "Date is in the past.";
  const max = new Date(new Date(today + "T00:00:00Z").getTime() + cfg.maxDaysAhead * 86400000)
    .toISOString().slice(0, 10);
  if (d > max) return `Bookings are open only for the next ${cfg.maxDaysAhead} days.`;
  const dow = new Date(d + "T00:00:00Z").getUTCDay();
  if (!cfg.openDays.includes(dow)) return "Office is closed on this day (Sunday).";
  return null;
}

function allSlots() {
  const out = [];
  for (let h = cfg.firstSlotHour; h <= cfg.lastSlotHour; h++) out.push(`${pad(h)}:00`);
  return out;
}

function label(t) {
  const [h] = t.split(":").map(Number);
  return `${h % 12 || 12}:00 ${h >= 12 ? "PM" : "AM"}`;
}

async function freeSlots(date) {
  if (dateError(date)) return [];
  const taken = await Appointment.findAll({ where: { date }, attributes: ["time", "status"] });
  const busy = new Set(taken.filter((a) => a.status !== "cancelled").map((a) => a.time));
  const today = date === todayStr();
  return allSlots().filter((t) => !busy.has(t) && !(today && Number(t.slice(0, 2)) <= nowHourPK()));
}

module.exports = { freeSlots, dateError, allSlots, label, todayStr, isValidDateStr };
