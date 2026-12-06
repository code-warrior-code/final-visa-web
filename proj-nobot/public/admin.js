/* Admin panel: talks to the server API and listens to live events (Socket.io). */
const TOKEN_KEY = "safarAdminToken";
const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem(TOKEN_KEY);
let tab = "appointments";
let data = { appointments: [], inquiries: [], events: [] };
let socket = null;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtTime = (t) => { const h = Number(t.slice(0, 2)); return `${h % 12 || 12}:${t.slice(3)} ${h >= 12 ? "PM" : "AM"}`; };
const waNumber = (p) => { let n = String(p).replace(/[^\d+]/g, ""); if (n.startsWith("+")) return n.slice(1); if (n.startsWith("0")) return "92" + n.slice(1); return n; };

async function api(path, opts = {}) {
  const res = await fetch("/api/admin" + path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) { logout(); throw new Error("Session expired"); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

/* ---------- Auth ---------- */
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginError").textContent = "";
  try {
    const res = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: $("adminUser").value.trim(), password: $("adminPass").value }) });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Login failed");
    token = json.token; sessionStorage.setItem(TOKEN_KEY, token); $("adminPass").value = "";
    start();
  } catch (err) { $("loginError").textContent = err.message; }
});
$("logoutBtn").addEventListener("click", logout);
function logout() {
  sessionStorage.removeItem(TOKEN_KEY); token = null;
  if (socket) { socket.disconnect(); socket = null; }
  $("dashView").hidden = true; $("loginView").hidden = false;
}

/* ---------- Loading ---------- */
async function refresh() {
  const [stats, appts, inqs, evs] = await Promise.all([api("/stats"), api("/appointments"), api("/inquiries"), api("/events")]);
  $("statCustomers").textContent = stats.customers;
  $("statInq").textContent = stats.inquiriesNew;
  $("statPending").textContent = stats.appointmentsPending;
  $("statToday").textContent = stats.appointmentsToday;
  data = { appointments: appts, inquiries: inqs, events: evs };
  render();
}

function connectSocket() {
  if (socket) socket.disconnect();
  socket = io();
  socket.on("connect", () => socket.emit("admin:join", token, (ok) => { $("liveDot").classList.toggle("on", !!ok); if (!ok) logout(); }));
  socket.on("disconnect", () => $("liveDot").classList.remove("on"));
  socket.on("event", (ev) => {
    data.events.unshift(ev);
    data.events = data.events.slice(0, 100);
    if (tab === "events") renderEvents(ev.id);
    // refresh numbers + tables when something real changed
    if (["form_submitted", "appointment_booked", "appointment_cancelled", "appointment_confirmed"].includes(ev.type)) refresh().catch(() => {});
  });
}

function start() {
  $("loginView").hidden = true; $("dashView").hidden = false;
  refresh().catch(() => {}); connectSocket();
}

/* ---------- Rendering ---------- */
function matches(q, ...fields) { return !q || fields.join(" ").toLowerCase().includes(q); }

function renderAppointments() {
  const q = $("searchBox").value.trim().toLowerCase(), v = $("visaFilter").value, s = $("statusFilter").value;
  const rows = data.appointments.filter((a) => (!v || a.visaType === v) && (!s || a.status === s) && matches(q, a.Customer?.name, a.Customer?.phone, a.notes, a.visaType));
  $("apptEmpty").hidden = rows.length > 0;
  $("apptBody").innerHTML = rows.map((a) => `
    <tr>
      <td><strong>${esc(a.date)}</strong><small>${esc(fmtTime(a.time))}</small></td>
      <td><strong>${esc(a.Customer?.name)}</strong><small>${esc(a.Customer?.phone)}</small></td>
      <td>${esc(a.visaType)}</td>
      <td class="msg">${esc(a.notes)}</td>
      <td>${esc(a.source)}</td>
      <td><span class="tag ${esc(a.status)}">${esc(a.status)}</span></td>
      <td><div class="row-actions">
        ${a.status === "pending" ? `<button data-a="appt" data-st="confirmed" data-id="${a.id}">Confirm</button>` : ""}
        ${["pending", "confirmed"].includes(a.status) ? `<button data-a="appt" data-st="completed" data-id="${a.id}">Mark Done</button><button class="del" data-a="appt" data-st="cancelled" data-id="${a.id}">Cancel</button>` : ""}
        <a href="https://wa.me/${waNumber(a.Customer?.phone || "")}" target="_blank" rel="noopener">WhatsApp</a>
        <button class="del" data-a="appt-del" data-id="${a.id}">Delete</button>
      </div></td>
    </tr>`).join("");
}

function renderInquiries() {
  const q = $("searchBox").value.trim().toLowerCase(), v = $("visaFilter").value, s = $("statusFilter").value;
  const rows = data.inquiries.filter((i) => (!v || i.visaType === v) && (!s || i.status === s) && matches(q, i.Customer?.name, i.Customer?.phone, i.Customer?.email, i.message));
  $("inqEmpty").hidden = rows.length > 0;
  $("inqBody").innerHTML = rows.map((i) => `
    <tr>
      <td>${esc(new Date(i.createdAt).toLocaleString())}</td>
      <td><strong>${esc(i.Customer?.name)}</strong></td>
      <td>${esc(i.Customer?.phone)}<small>${esc(i.Customer?.email)}</small></td>
      <td>${esc(i.visaType)}</td>
      <td class="msg">${esc(i.message)}</td>
      <td><span class="tag ${i.status === "contacted" ? "contacted" : "new"}">${i.status === "contacted" ? "Contacted" : "New"}</span></td>
      <td><div class="row-actions">
        <button data-a="inq" data-st="${i.status === "contacted" ? "new" : "contacted"}" data-id="${i.id}">${i.status === "contacted" ? "Mark New" : "Mark Contacted"}</button>
        <a href="https://wa.me/${waNumber(i.Customer?.phone || "")}" target="_blank" rel="noopener">WhatsApp</a>
        <button class="del" data-a="inq-del" data-id="${i.id}">Delete</button>
      </div></td>
    </tr>`).join("");
}

function renderEvents(freshId) {
  $("eventEmpty").hidden = data.events.length > 0;
  $("eventFeed").innerHTML = data.events.map((e) => `
    <li class="${e.id === freshId ? "fresh" : ""}">
      <time>${esc(new Date(e.createdAt).toLocaleTimeString())}</time>
      <span class="ev-type ${esc(e.type)}">${esc(e.type.replace(/_/g, " "))}</span>
      <span>${esc(e.summary)}</span>
    </li>`).join("");
}

function setStatusOptions() {
  const opts = tab === "appointments"
    ? [["", "All status"], ["pending", "Pending"], ["confirmed", "Confirmed"], ["completed", "Completed"], ["cancelled", "Cancelled"]]
    : [["", "All status"], ["new", "New"], ["contacted", "Contacted"]];
  $("statusFilter").innerHTML = opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
}

function render() {
  $("tabAppointments").hidden = tab !== "appointments";
  $("tabInquiries").hidden = tab !== "inquiries";
  $("tabEvents").hidden = tab !== "events";
  document.querySelector(".toolbar").hidden = tab === "events";
  if (tab === "appointments") renderAppointments();
  else if (tab === "inquiries") renderInquiries();
  else renderEvents();
}

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
  tab = b.dataset.tab;
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
  $("searchBox").value = ""; $("visaFilter").value = "";
  setStatusOptions(); render();
}));
["searchBox", "visaFilter", "statusFilter"].forEach((id) => $(id).addEventListener("input", render));

/* ---------- Row actions ---------- */
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-a]");
  if (!b) return;
  const { a, id, st } = b.dataset;
  try {
    if (a === "appt") await api(`/appointments/${id}`, { method: "PATCH", body: { status: st } });
    else if (a === "inq") await api(`/inquiries/${id}`, { method: "PATCH", body: { status: st } });
    else if (a === "appt-del") { if (!confirm("Delete this appointment permanently?")) return; await api(`/appointments/${id}`, { method: "DELETE" }); }
    else if (a === "inq-del") { if (!confirm("Delete this inquiry permanently?")) return; await api(`/inquiries/${id}`, { method: "DELETE" }); }
    await refresh();
  } catch (err) { alert(err.message); }
});

/* ---------- CSV export ---------- */
$("exportBtn").addEventListener("click", () => {
  const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  let header, rows, name;
  if (tab === "appointments") {
    header = ["Date", "Time", "Name", "Phone", "Visa Type", "Notes", "Source", "Status"];
    rows = data.appointments.map((a) => [a.date, a.time, a.Customer?.name, a.Customer?.phone, a.visaType, a.notes, a.source, a.status]); name = "appointments.csv";
  } else {
    header = ["Date", "Name", "Phone", "Email", "Visa Type", "Message", "Source", "Status"];
    rows = data.inquiries.map((i) => [i.createdAt, i.Customer?.name, i.Customer?.phone, i.Customer?.email, i.visaType, i.message, i.source, i.status]); name = "inquiries.csv";
  }
  if (!rows.length) { alert("Nothing to export."); return; }
  const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
});

/* ---------- Init ---------- */
setStatusOptions();
if (token) start();
