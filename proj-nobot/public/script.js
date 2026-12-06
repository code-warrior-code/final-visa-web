/* ==========================================================
   Safar Visa Consultancy - script.js
   - Page navigation (hash based)
   - Mobile menu
   - Inquiry form + appointment booking (talk to the server API)
   ========================================================== */

// ----- Change your details here -----
const CONFIG = {
  // WhatsApp number with country code, without "+" or spaces
  whatsappNumber: "923001234567",
};

const PAGES = ["home", "services", "about", "contact", "book"];

const menuToggle = document.getElementById("menuToggle");
const mainNav = document.getElementById("mainNav");

/* ---------- Page navigation ---------- */
function showPage(name) {
  if (!PAGES.includes(name)) name = "home";

  document.querySelectorAll(".page").forEach((section) => {
    section.hidden = section.id !== name;
  });

  document.querySelectorAll("[data-page]").forEach((link) => {
    const isActive = link.dataset.page === name && link.closest(".nav");
    link.classList.toggle("active", Boolean(isActive));
    if (isActive) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  closeMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });

  const titles = {
    home: "Safar Visa Consultancy | Visa Guidance in Pakistan",
    services: "Services | Safar Visa Consultancy",
    about: "About | Safar Visa Consultancy",
    contact: "Contact | Safar Visa Consultancy",
    book: "Book Appointment | Safar Visa Consultancy",
  };
  document.title = titles[name];

  // Tell the server a page was viewed (the admin panel sees this live)
  fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: name }) }).catch(() => {});
}

function currentPageFromHash() {
  return window.location.hash.replace("#", "") || "home";
}

window.addEventListener("hashchange", () => showPage(currentPageFromHash()));

/* Service card "Apply" buttons: pre-select the visa type in the form */
document.querySelectorAll("[data-visa]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("visaType").value = btn.dataset.visa;
    document.getElementById("bVisa").value = btn.dataset.visa;
  });
});

/* ---------- Mobile menu ---------- */
function closeMenu() {
  mainNav.classList.remove("open");
  menuToggle.setAttribute("aria-expanded", "false");
}

menuToggle.addEventListener("click", () => {
  const open = mainNav.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(open));
});

/* ---------- Form validation ---------- */
const form = document.getElementById("inquiryForm");
const successBox = document.getElementById("formSuccess");
const whatsappLink = document.getElementById("whatsappLink");

const validators = {
  fullName: (v) => {
    if (!v.trim()) return "Please enter your full name.";
    if (v.trim().length < 3) return "Name must be at least 3 characters.";
    return "";
  },
  phone: (v) => {
    const cleaned = v.replace(/[\s-]/g, "");
    if (!cleaned) return "Please enter your phone number.";
    if (!/^(\+92|0092|0)?3\d{9}$/.test(cleaned) && !/^\+?\d{10,14}$/.test(cleaned)) {
      return "Please enter a valid phone number (e.g. 0300 1234567).";
    }
    return "";
  },
  email: (v) => {
    if (!v.trim()) return "Please enter your email address.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())) return "Please enter a valid email address.";
    return "";
  },
  visaType: (v) => (v ? "" : "Please select a visa type."),
  message: (v) => {
    if (!v.trim()) return "Please enter your message.";
    if (v.trim().length < 10) return "Please write a little more detail (at least 10 characters).";
    return "";
  },
};

function validateField(name) {
  const input = form.elements[name];
  const message = validators[name](input.value);
  const wrapper = input.closest(".field");
  wrapper.classList.toggle("invalid", Boolean(message));
  wrapper.querySelector(".error").textContent = message;
  return !message;
}

Object.keys(validators).forEach((name) => {
  const input = form.elements[name];
  input.addEventListener("blur", () => validateField(name));
  input.addEventListener("input", () => {
    if (input.closest(".field").classList.contains("invalid")) validateField(name);
  });
});

/* Shared helper: POST JSON to the server and return { ok, body } */
async function postJSON(url, payload) {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    return { ok: false, status: 0, body: { error: "Could not reach the server. Please check your connection and try again." } };
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const allValid = Object.keys(validators).map(validateField).every(Boolean);
  if (!allValid) {
    const firstInvalid = form.querySelector(".invalid input, .invalid select, .invalid textarea");
    if (firstInvalid) firstInvalid.focus();
    return;
  }

  const data = {
    name: form.elements.fullName.value.trim(),
    phone: form.elements.phone.value.trim(),
    email: form.elements.email.value.trim(),
    visaType: form.elements.visaType.value,
    message: form.elements.message.value.trim(),
  };

  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true; btn.textContent = "Sending...";
  const r = await postJSON("/api/inquiries", data);
  btn.disabled = false; btn.textContent = "Send Inquiry";

  if (!r.ok) {
    const f = r.body.fields || {};
    const map = { name: "fullName", phone: "phone", email: "email", visaType: "visaType", message: "message" };
    let shown = false;
    Object.keys(f).forEach((k) => {
      const el = form.querySelector(`.error[data-for="${map[k]}"]`);
      if (el) { el.textContent = f[k]; el.closest(".field").classList.add("invalid"); shown = true; }
    });
    if (!shown) alert(r.body.error || "Something went wrong. Please try again.");
    return;
  }

  const text =
    `Hello, my name is ${data.name}.\n` +
    `Visa Type: ${data.visaType}\n` +
    `Phone: ${data.phone}\n` +
    `Email: ${data.email}\n` +
    `Message: ${data.message}`;
  whatsappLink.href = `https://wa.me/${CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`;

  successBox.hidden = false;
  successBox.scrollIntoView({ behavior: "smooth", block: "center" });
  form.reset();
});

/* ---------- Appointment booking ---------- */
const bookForm = document.getElementById("bookForm");
const bDate = document.getElementById("bDate");
const slotList = document.getElementById("slotList");
let selectedTime = "";

const pad2 = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
(function setDateLimits() {
  const t = new Date();
  const max = new Date(); max.setDate(max.getDate() + 30);
  bDate.min = toISO(t); bDate.max = toISO(max);
})();

function setBookError(name, msg) {
  const el = bookForm.querySelector(`.error[data-for="${name}"]`);
  if (!el) return;
  el.textContent = msg || "";
  el.closest(".field").classList.toggle("invalid", Boolean(msg));
}

async function loadSlots() {
  selectedTime = ""; setBookError("time", ""); setBookError("date", "");
  if (!bDate.value) { slotList.innerHTML = '<span class="slot-hint">Select a date to see available times.</span>'; return; }
  slotList.innerHTML = '<span class="slot-hint">Loading...</span>';
  try {
    const res = await fetch("/api/slots?date=" + encodeURIComponent(bDate.value));
    const body = await res.json();
    if (!res.ok) { slotList.innerHTML = ""; setBookError("date", body.error); return; }
    if (!body.slots.length) { slotList.innerHTML = '<span class="slot-hint">No slots available on this day. Please choose another date.</span>'; return; }
    slotList.innerHTML = "";
    body.slots.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "slot-btn"; b.textContent = s.label; b.dataset.time = s.time;
      b.addEventListener("click", () => {
        slotList.querySelectorAll(".slot-btn").forEach((x) => x.classList.remove("selected"));
        b.classList.add("selected"); selectedTime = s.time; setBookError("time", "");
      });
      slotList.appendChild(b);
    });
  } catch (e) {
    slotList.innerHTML = '<span class="slot-hint">Could not load slots. Please try again.</span>';
  }
}
bDate.addEventListener("change", loadSlots);

bookForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const v = {
    name: bookForm.elements.name.value.trim(),
    phone: bookForm.elements.phone.value.trim(),
    visaType: bookForm.elements.visaType.value,
    date: bDate.value,
    time: selectedTime,
    notes: bookForm.elements.notes.value.trim(),
  };
  ["name", "phone", "visaType", "date", "time"].forEach((k) => setBookError(k, ""));
  let bad = false;
  if (v.name.length < 3) { setBookError("name", "Please enter your full name."); bad = true; }
  if (!v.phone) { setBookError("phone", "Please enter your phone number."); bad = true; }
  if (!v.visaType) { setBookError("visaType", "Please select a visa type."); bad = true; }
  if (!v.date) { setBookError("date", "Please choose a date."); bad = true; }
  else if (!v.time) { setBookError("time", "Please choose a time slot."); bad = true; }
  if (bad) return;

  const btn = document.getElementById("bookBtn");
  btn.disabled = true; btn.textContent = "Booking...";
  const r = await postJSON("/api/appointments", v);
  btn.disabled = false; btn.textContent = "Book Appointment";

  if (!r.ok) {
    const f = r.body.fields || {};
    const keys = Object.keys(f);
    keys.forEach((k) => setBookError(k, f[k]));
    if (!keys.length) alert(r.body.error || "Something went wrong. Please try again.");
    if (f.time) loadSlots();
    return;
  }
  document.getElementById("bookSuccessText").textContent =
    `${v.visaType} consultation on ${v.date} at ${r.body.label}. We will confirm shortly on ${v.phone}. Reference #${r.body.id}.`;
  const box = document.getElementById("bookSuccess");
  box.hidden = false; box.scrollIntoView({ behavior: "smooth", block: "center" });
  bookForm.reset(); selectedTime = ""; loadSlots();
});

/* ---------- Init ---------- */
document.getElementById("year").textContent = new Date().getFullYear();
showPage(currentPageFromHash());
