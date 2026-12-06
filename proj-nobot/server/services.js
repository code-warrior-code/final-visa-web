const { UniqueConstraintError } = require("sequelize");
const { sequelize, Customer, Inquiry, Appointment } = require("./db");
const cfg = require("./config");
const slots = require("./slots");
const { emit } = require("./events");

// Runs write transactions one at a time inside this process: no "database is locked", no booking races.
let writeChain = Promise.resolve();
function serialized(fn) {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

class ValidationFail extends Error {
  constructor(fields) { super("Validation failed"); this.fields = fields; }
}

const clean = (v, max = 2000) => String(v ?? "").trim().slice(0, max);

function normalizePhone(raw) {
  let p = String(raw || "").replace(/[\s\-()]/g, "");
  if (p.startsWith("+92")) p = "0" + p.slice(3);
  else if (p.startsWith("0092")) p = "0" + p.slice(4);
  else if (/^92\d{10}$/.test(p)) p = "0" + p.slice(2);
  return p;
}

function validateContact({ name, phone, email }, { emailRequired = false } = {}) {
  const errors = {};
  name = clean(name, 100);
  phone = normalizePhone(clean(phone, 30));
  email = clean(email, 150);
  if (name.length < 3) errors.name = "Please enter your full name.";
  if (!/^03\d{9}$/.test(phone) && !/^\+?\d{10,14}$/.test(phone)) errors.phone = "Please enter a valid phone number (e.g. 0300 1234567).";
  if (emailRequired && !email) errors.email = "Please enter your email address.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = "Please enter a valid email address.";
  return { errors, value: { name, phone, email } };
}

async function upsertCustomer({ name, phone, email }, t) {
  const [c] = await Customer.findOrCreate({ where: { phone }, defaults: { name, email: email || null }, transaction: t });
  const patch = {};
  if (name && c.name !== name) patch.name = name;
  if (email && c.email !== email) patch.email = email;
  if (Object.keys(patch).length) await c.update(patch, { transaction: t });
  return c;
}

async function createInquiry(input, source = "form") {
  const { errors, value } = validateContact(input, { emailRequired: source === "form" });
  const visaType = clean(input.visaType, 50);
  const message = clean(input.message, 2000);
  if (!cfg.visaTypes.includes(visaType)) errors.visaType = "Please select a visa type.";
  if (message.length < 10) errors.message = "Please write a little more detail (at least 10 characters).";
  if (Object.keys(errors).length) throw new ValidationFail(errors);

  const inquiry = await serialized(() => sequelize.transaction(async (t) => {
    const customer = await upsertCustomer(value, t);
    return Inquiry.create({ visaType, message, source, CustomerId: customer.id }, { transaction: t });
  }));
  await emit("form_submitted", `New inquiry from ${value.name} (${visaType}) - ${value.phone}`, {
    inquiryId: inquiry.id, ...value, visaType, message, source,
  });
  return inquiry;
}

async function bookAppointment(input, source = "form") {
  const { errors, value } = validateContact(input);
  const visaType = clean(input.visaType, 50);
  const date = clean(input.date, 10);
  const time = clean(input.time, 5);
  const notes = clean(input.notes, 1000);
  if (!cfg.visaTypes.includes(visaType)) errors.visaType = "Please select a visa type.";
  const de = slots.dateError(date);
  if (de) errors.date = de;
  if (!de && !slots.allSlots().includes(time)) errors.time = "Please select a valid time slot.";
  if (Object.keys(errors).length) throw new ValidationFail(errors);

  const free = await slots.freeSlots(date);
  if (!free.includes(time)) throw new ValidationFail({ time: "Sorry, this slot is no longer available. Please pick another." });

  try {
    const appt = await serialized(() => sequelize.transaction(async (t) => {
      const customer = await upsertCustomer(value, t);
      return Appointment.create({ visaType, date, time, notes, source, CustomerId: customer.id }, { transaction: t });
    }));
    await emit("appointment_booked", `Appointment: ${value.name} - ${visaType} on ${date} at ${slots.label(time)} (${value.phone})`, {
      appointmentId: appt.id, ...value, visaType, date, time, notes, source,
    });
    return appt;
  } catch (e) {
    if (e instanceof UniqueConstraintError) throw new ValidationFail({ time: "Sorry, this slot was just taken. Please pick another." });
    throw e;
  }
}

module.exports = { createInquiry, bookAppointment, ValidationFail, validateContact, normalizePhone };
