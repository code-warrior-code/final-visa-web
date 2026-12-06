require("dotenv").config();
const path = require("path");
const http = require("http");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { Server } = require("socket.io");
const { UniqueConstraintError } = require("sequelize");

const { sequelize, Customer, Inquiry, Appointment, Event } = require("./db");
const cfg = require("./config");
const slots = require("./slots");
const events = require("./events");
const auth = require("./auth");
const { createInquiry, bookAppointment, ValidationFail } = require("./services");

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
const io = new Server(server);
events.attach(io);

app.use(helmet());
app.use(express.json({ limit: "20kb" }));

const publicLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests, please try later." } });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: "Too many login attempts. Try again later." } });

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ---------------- Public API ---------------- */
app.get("/api/config", (req, res) => res.json({ visaTypes: cfg.visaTypes, whatsappNumber: cfg.whatsappNumber, maxDaysAhead: cfg.maxDaysAhead, today: slots.todayStr() }));

app.get("/api/slots", wrap(async (req, res) => {
  const date = String(req.query.date || "");
  const err = slots.dateError(date);
  if (err) return res.status(400).json({ error: err });
  const free = await slots.freeSlots(date);
  res.json({ date, slots: free.map((t) => ({ time: t, label: slots.label(t) })) });
}));

app.post("/api/inquiries", publicLimiter, wrap(async (req, res) => {
  const inq = await createInquiry(req.body, "form");
  res.status(201).json({ ok: true, id: inq.id });
}));

app.post("/api/appointments", publicLimiter, wrap(async (req, res) => {
  const a = await bookAppointment(req.body, "form");
  res.status(201).json({ ok: true, id: a.id, date: a.date, time: a.time, label: slots.label(a.time) });
}));

const PAGES = new Set(["home", "services", "about", "contact", "book"]);
app.post("/api/track", rateLimit({ windowMs: 60 * 1000, limit: 30 }), wrap(async (req, res) => {
  const page = String(req.body.page || "");
  if (PAGES.has(page)) await events.emit("page_visit", `Visitor viewed "${page}" page`, { page });
  res.json({ ok: true });
}));

/* ---------------- Admin API ---------------- */
app.post("/api/admin/login", loginLimiter, (req, res) => {
  if (!auth.checkLogin(req.body.username, req.body.password)) return res.status(401).json({ error: "Incorrect username or password." });
  res.json({ token: auth.issueToken() });
});

const admin = express.Router();
admin.use(auth.requireAdmin);

admin.get("/stats", wrap(async (req, res) => {
  const [inq, inqNew, appt, apptPending, today] = await Promise.all([
    Inquiry.count(), Inquiry.count({ where: { status: "new" } }),
    Appointment.count(), Appointment.count({ where: { status: "pending" } }),
    Appointment.count({ where: { date: slots.todayStr() } }),
  ]);
  res.json({ customers: await Customer.count(), inquiries: inq, inquiriesNew: inqNew, appointments: appt, appointmentsPending: apptPending, appointmentsToday: today });
}));

admin.get("/inquiries", wrap(async (req, res) => {
  res.json(await Inquiry.findAll({ include: Customer, order: [["createdAt", "DESC"]], limit: 500 }));
}));
admin.patch("/inquiries/:id", wrap(async (req, res) => {
  const row = await Inquiry.findByPk(req.params.id);
  if (!row) return res.status(404).json({ error: "Not found" });
  if (!["new", "contacted"].includes(req.body.status)) return res.status(400).json({ error: "Invalid status" });
  await row.update({ status: req.body.status });
  res.json(row);
}));
admin.delete("/inquiries/:id", wrap(async (req, res) => {
  await Inquiry.destroy({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

admin.get("/appointments", wrap(async (req, res) => {
  res.json(await Appointment.findAll({ include: Customer, order: [["date", "DESC"], ["time", "DESC"]], limit: 500 }));
}));
admin.patch("/appointments/:id", wrap(async (req, res) => {
  const row = await Appointment.findByPk(req.params.id, { include: Customer });
  if (!row) return res.status(404).json({ error: "Not found" });
  const status = req.body.status;
  if (!["pending", "confirmed", "cancelled", "completed"].includes(status)) return res.status(400).json({ error: "Invalid status" });
  await row.update({ status });
  const who = row.Customer ? row.Customer.name : "customer";
  const info = `${who} - ${row.date} ${slots.label(row.time)}`;
  if (status === "cancelled") await events.emit("appointment_cancelled", `Appointment cancelled: ${info}`, { appointmentId: row.id });
  if (status === "confirmed") await events.emit("appointment_confirmed", `Appointment confirmed: ${info}`, { appointmentId: row.id });
  res.json(row);
}));
admin.delete("/appointments/:id", wrap(async (req, res) => {
  await Appointment.destroy({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

admin.get("/events", wrap(async (req, res) => {
  const rows = await Event.findAll({ order: [["createdAt", "DESC"]], limit: 100 });
  res.json(rows.map((e) => ({ id: e.id, type: e.type, summary: e.summary, data: safeJSON(e.data), createdAt: e.createdAt })));
}));
const safeJSON = (s) => { try { return JSON.parse(s); } catch { return {}; } };

app.use("/api/admin", admin);
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

/* ---------------- Static website ---------------- */
app.use(express.static(path.join(__dirname, "..", "public"), { extensions: ["html"] }));

/* ---------------- Errors ---------------- */
app.use((err, req, res, next) => {
  if (err instanceof ValidationFail) return res.status(400).json({ error: "Validation failed", fields: err.fields });
  if (err instanceof UniqueConstraintError) return res.status(409).json({ error: "This slot is already taken." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

/* ---------------- Socket: admin live feed ---------------- */
io.on("connection", (socket) => {
  socket.on("admin:join", (token, ack) => {
    if (!auth.verifyToken(token)) return typeof ack === "function" && ack(false);
    socket.join("admins");
    if (typeof ack === "function") ack(true);
  });
});

/* ---------------- Start ---------------- */
const PORT = process.env.PORT || 3000;
sequelize.sync().then(() => {
  server.listen(PORT, () => console.log(`Safar Visa server running on port ${PORT}`));
}).catch((e) => { console.error("DB connection failed:", e.message); process.exit(1); });
