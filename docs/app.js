const desk = await fetch("data/desk.json").then(r => r.json());
const R = desk.records;
const byId = new Map(R.map(r => [r.id, r]));
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-CA", { day: "numeric", month: "short", year: "numeric" });
const money = n => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const KIND = { foia: "U.S. information request", contract: "U.S. contract", "ab-contract": "Alberta contract", "ab-grant": "Alberta grant" };
const STATUS = { intake: "Not typed in yet", active: "Still in use", retain: "Have to keep", eligible: "Can go", hold: "On hold", destroyed: "Destroyed" };

/* ---------- saved desk state (this browser only) ---------- */
const KEY = "records-retention-desk:v1";
const fresh = () => ({ holds: {}, destroyed: {}, log: [], certs: 0, keyed: {}, filed: {}, istats: null });
let state = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) state = { ...state, ...s }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
const log = text => { state.log.unshift({ at: new Date().toISOString(), text }); save(); };

/* ---------- the room's date ---------- */
const START = new Date(Date.UTC(2024, 0, 18));
const TODAY_IDX = 35; // 18 Dec 2026, the date the data was pulled
const dateAt = i => { const d = new Date(START); d.setUTCMonth(d.getUTCMonth() + Number(i)); return d.toISOString().slice(0, 10); };
let asOf = desk.as_of;

function status(r, on = asOf) {
  if (r.backlog && !state.filed?.[r.id]) return "intake";
  if (state.destroyed[r.id]) return "destroyed";
  if (state.holds[r.id]) return "hold";
  if (r.event_date > on) return "active";
  if (r.eligible_date > on) return "retain";
  return "eligible";
}

/* ---------- shelves ---------- */
const boxes = [...new Set(R.map(r => r.box))].sort();
const inBox = new Map(boxes.map(b => [b, R.filter(r => r.box === b).sort((a, b2) => a.event_date.localeCompare(b2.event_date))]));

function shelfLabel(list) {
  const kind = list[0].startsWith("CON") ? "U.S. contracts ending" : list[0].startsWith("ABC") ? "Alberta contracts expiring" : list[0].startsWith("ABG") ? "Alberta grants, fiscal year ending" : "U.S. requests closed";
  const yrs = list.map(b => b.split("-")[1]);
  const a = yrs[0], z = yrs[yrs.length - 1];
  return `${kind} ${a === z ? a : a + "–" + z}`;
}

function drawShelves() {
  const el = $("#shelves");
  const groupsOf = p => boxes.filter(b => b.startsWith(p));
  const rows = [];
  for (const group of [groupsOf("CON"), groupsOf("FOI"), groupsOf("ABC"), groupsOf("ABG")]) for (let i = 0; i < group.length; i += 10) rows.push(group.slice(i, i + 10));
  el.innerHTML = rows.map((row, si) => `
    <div class="shelf-wrap" role="listitem">
      <p class="shelf-label">Shelf ${String.fromCharCode(65 + si)}: ${shelfLabel(row)}</p>
      <div class="shelf">${row.map(b => {
        const recs = inBox.get(b);
        return `<button class="box lid-${b.slice(0, 3)}" data-box="${b}" type="button" aria-label="Box ${b}, ${recs.length} files">
          <span class="box-tag">${b}</span>
          <svg class="spines" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true">${recs.map((r, i) => `<rect class="spine" data-id="${esc(r.id)}" x="${i + .12}" y="12" width=".76" height="100"/>`).join("")}</svg>
        </button>`;
      }).join("")}${Array.from({ length: 10 - row.length }, () => `<span class="box-empty"></span>`).join("")}</div>
    </div>`).join("");
  el.addEventListener("click", e => { const b = e.target.closest(".box"); if (b) openBox(b.dataset.box); });
}

const spineEls = () => document.querySelectorAll(".spine");
function paint() {
  const counts = { intake: 0, active: 0, retain: 0, eligible: 0, hold: 0, destroyed: 0 };
  spineEls().forEach(s => { const st = status(byId.get(s.dataset.id)); counts[st]++; s.setAttribute("class", "spine " + st); });
  document.querySelectorAll(".box").forEach(b => b.classList.toggle("held", inBox.get(b.dataset.box).some(r => state.holds[r.id])));
  $("#legend").innerHTML = Object.entries(STATUS).map(([k, v]) => `<li><span class="sw ${k}"></span>${v} <b>${counts[k].toLocaleString()}</b></li>`).join("");
  $("#review-count").textContent = counts.eligible.toLocaleString();
  $("#hold-count").textContent = Object.keys(state.holds).length;
  $("#asof-out").textContent = fmt(asOf);
  renderFind(); renderReview(); renderHolds(); renderLog();
}

/* ---------- date dial ---------- */
const dial = $("#asof");
dial.addEventListener("input", () => { asOf = Number(dial.value) === TODAY_IDX ? desk.as_of : dateAt(dial.value); paint(); });
let timer = null;
$("#play").addEventListener("click", e => {
  if (timer) { clearInterval(timer); timer = null; e.target.textContent = "Play the years"; e.target.setAttribute("aria-pressed", "false"); return; }
  e.target.textContent = "Pause"; e.target.setAttribute("aria-pressed", "true");
  if (Number(dial.value) >= Number(dial.max)) dial.value = 0;
  timer = setInterval(() => {
    dial.value = Number(dial.value) + 1; dial.dispatchEvent(new Event("input"));
    if (Number(dial.value) >= Number(dial.max)) $("#play").click();
  }, 180);
});
$("#today").addEventListener("click", () => { dial.value = TODAY_IDX; dial.dispatchEvent(new Event("input")); });

/* ---------- find ---------- */
let shown = 25;
function filtered() {
  const q = $("#q").value.trim().toLowerCase(), se = $("#f-series").value, st = $("#f-status").value;
  return R.filter(r => (!se || r.series === se) && (!st || status(r) === st) &&
    (!q || [r.id, r.title, r.party, r.box, r.outcome].join(" ").toLowerCase().includes(q)));
}
function row(r) {
  const st = status(r);
  const what = `${esc(r.title)}<span class="party">${r.series === "foia" ? esc(r.outcome) : esc(r.party) + ", " + money(r.amount)}</span>`;
  return `<tr data-id="${esc(r.id)}"><td class="mono">${esc(r.id)}</td><td>${what}</td><td>${fmt(r.event_date)}</td><td>${fmt(r.eligible_date)}</td><td class="mono">${r.box}</td><td><span class="status ${st}">${STATUS[st]}</span></td></tr>`;
}
function renderFind() {
  const list = filtered();
  $("#result-line").textContent = `${list.length.toLocaleString()} of ${R.length.toLocaleString()} files`;
  $("#find-table tbody").innerHTML = list.slice(0, shown).map(row).join("");
  $("#more").hidden = list.length <= shown;
}
["#q", "#f-series", "#f-status"].forEach(s => $(s).addEventListener("input", () => { shown = 25; renderFind(); }));
$("#more").addEventListener("click", () => { shown += 120; renderFind(); });
$("#find-table").addEventListener("click", e => { const tr = e.target.closest("tr[data-id]"); if (tr) openFile(tr.dataset.id); });
$("#export").addEventListener("click", () => {
  const cols = ["id", "series", "title", "party", "amount", "outcome", "event_date", "eligible_date", "rule", "box"];
  const csv = [cols.concat("status").join(",")].concat(filtered().map(r =>
    cols.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).concat(status(r)).join(","))).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `records-inventory-${asOf}.csv`; a.click();
});

/* ---------- destruction review ---------- */
const picked = new Set();
function dueList() { return R.filter(r => status(r) === "eligible"); }
function renderReview() {
  const due = dueList();
  for (const id of [...picked]) if (!due.some(r => r.id === id)) picked.delete(id);
  $("#review-table tbody").innerHTML = due.slice(0, 400).map(r => `<tr data-id="${esc(r.id)}">
    <td><input type="checkbox" class="pick" aria-label="Select ${esc(r.id)}" ${picked.has(r.id) ? "checked" : ""}></td>
    <td class="mono">${esc(r.id)}</td><td>${esc(r.title)}<span class="party">${r.series === "foia" ? esc(r.outcome) : esc(r.party)}</span></td>
    <td class="mono">${r.rule}</td><td>${fmt(r.eligible_date)}</td><td class="mono">${r.box}</td></tr>`).join("");
  $("#review-empty").hidden = due.length > 0;
  $("#sel-all").checked = due.length > 0 && due.slice(0, 400).every(r => picked.has(r.id));
  $("#sel-count").textContent = `${picked.size.toLocaleString()} selected` + (due.length > 400 ? ` (first 400 of ${due.length.toLocaleString()} shown)` : "");
  $("#destroy").disabled = picked.size === 0;
}
$("#review-table").addEventListener("click", e => {
  const tr = e.target.closest("tr[data-id]"); if (!tr) return;
  if (e.target.classList.contains("pick")) { e.target.checked ? picked.add(tr.dataset.id) : picked.delete(tr.dataset.id); renderReview(); }
  else openFile(tr.dataset.id);
});
$("#sel-all").addEventListener("change", e => { dueList().slice(0, 400).forEach(r => e.target.checked ? picked.add(r.id) : picked.delete(r.id)); renderReview(); });
$("#destroy").addEventListener("click", () => showCert([...picked].map(id => byId.get(id)), false));

function showCert(recs, done, meta = {}) {
  const who = meta.by || $("#reviewer").value.trim() || "(not signed)";
  const no = meta.no || `CD-${asOf.slice(0, 4)}-${String(state.certs + 1).padStart(3, "0")}`;
  const rules = [...new Set(recs.map(r => r.rule))].map(k => desk.rules[k]);
  const boxesHit = [...new Set(recs.map(r => r.box))].sort();
  $("#cert-body").innerHTML = `
    <p class="d-kind">${done ? "Certificate of records destruction" : "Check before destroying"}</p>
    <h2>${done ? "Certificate " + no : recs.length.toLocaleString() + " files will be destroyed"}</h2>
    <dl class="cert-meta">
      <dt>Date</dt><dd>${fmt(meta.date || asOf)}</dd>
      <dt>Files</dt><dd>${recs.length.toLocaleString()} (${recs.filter(r => r.series === "foia").length} information requests, ${recs.filter(r => r.series === "contract").length} U.S. contracts, ${recs.filter(r => r.series === "ab-contract").length} Alberta contracts, ${recs.filter(r => r.series === "ab-grant").length} Alberta grants)</dd>
      <dt>From boxes</dt><dd class="mono">${boxesHit.join(", ")}</dd>
      ${rules.map(g => `<dt>Under</dt><dd>${g.item}, ${esc(g.title)}. Authority <span class="mono">${esc(g.authority)}</span></dd>`).join("")}
      <dt>Reviewed by</dt><dd>${esc(who)}</dd>
    </dl>
    <p>${done ? "These files reached the end of their retention period, were not on legal hold, and were destroyed." : "Every file below has passed its retention date and has no legal hold. This can't be undone at this desk except by resetting it."}</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th>File</th><th>What it is</th><th>Eligible since</th></tr></thead>
    <tbody>${recs.slice(0, 60).map(r => `<tr><td class="mono">${esc(r.id)}</td><td>${esc(r.title)}</td><td>${fmt(r.eligible_date)}</td></tr>`).join("")}
    ${recs.length > 60 ? `<tr><td colspan="3">…and ${recs.length - 60} more, listed in the downloaded inventory</td></tr>` : ""}</tbody></table></div>
    ${done ? `<div class="cert-sign"><div>Reviewer signature</div><div>Records officer signature</div></div>` : ""}`;
  const go = $("#cert-print");
  go.textContent = done ? "Print certificate" : "Confirm destruction";
  go.className = done ? "btn" : "btn btn-danger";
  go.onclick = () => {
    if (done) { window.print(); return; }
    state.certs++;
    const at = { date: asOf, cert: no, by: who };
    recs.forEach(r => state.destroyed[r.id] = at);
    log(`Destroyed ${recs.length} files under certificate ${no} (reviewed by ${who}).`);
    picked.clear(); save(); paint();
    showCert(recs, true, { no, by: who, date: asOf });
  };
  const dlg = $("#cert"); if (!dlg.open) dlg.showModal();
}
$("#cert-close").addEventListener("click", () => $("#cert").close());

/* ---------- holds ---------- */
function renderHolds() {
  const ids = Object.keys(state.holds);
  $("#holds-empty").hidden = ids.length > 0;
  $("#hold-list").innerHTML = ids.map(id => { const r = byId.get(id), h = state.holds[id];
    return `<li><div><span class="mono">${esc(id)}</span> ${esc(r.title)}<span class="party">Held since ${fmt(h.date)}: ${esc(h.reason)}</span></div>
      <button class="btn btn-quiet" data-open="${esc(id)}" type="button">Open</button></li>`; }).join("");
}
$("#hold-list").addEventListener("click", e => { const b = e.target.closest("[data-open]"); if (b) openFile(b.dataset.open); });

/* ---------- drawer ---------- */
const drawer = $("#drawer"), scrim = $("#scrim");
let lastFocus = null;
function openDrawer(html) {
  lastFocus = document.activeElement;
  $("#d-body").innerHTML = html; drawer.hidden = false; scrim.hidden = false; $("#d-close").focus();
}
function closeDrawer() { drawer.hidden = true; scrim.hidden = true; lastFocus?.focus(); }
$("#d-close").addEventListener("click", closeDrawer); scrim.addEventListener("click", closeDrawer);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !drawer.hidden) closeDrawer(); });

function openFile(id) {
  const r = byId.get(id), st = status(r), rule = desk.rules[r.rule];
  const t0 = Date.parse(r.event_date), t1 = Date.parse(r.eligible_date), now = Date.parse(asOf);
  const pct = Math.max(0, Math.min(100, (now - t0) / (t1 - t0) * 100));
  const hold = state.holds[id], gone = state.destroyed[id];
  openDrawer(`
    <p class="d-kind">${KIND[r.series]}</p>
    <h2 id="d-title" class="mono">${esc(r.id)}</h2>
    <p>${esc(r.title)}</p>
    <span class="status ${st}">${STATUS[st]}</span>
    ${window.intakeNote?.(id) ?? ""}
    <dl>
      ${r.series === "ab-grant" ? `<dt>Ministry</dt><dd>${esc(r.party)}</dd><dt>Program</dt><dd>${esc(r.title)}</dd><dt>Paid</dt><dd>${money(r.amount)} CAD in ${r.payments} payment${r.payments > 1 ? "s" : ""}, ${fmt(r.start_date)} to ${fmt(r.last_payment)}</dd><dt>Funded from</dt><dd>${esc(r.office)}</dd><dt>Recipient</dt><dd>Withheld at this desk</dd>` : r.series === "ab-contract" ? `<dt>Department</dt><dd>${esc(r.party)}</dd><dt>Value</dt><dd>${money(r.amount)} CAD${r.amendments ? `, including ${r.amendments} amendment${r.amendments > 1 ? "s" : ""}` : ""}</dd><dt>Runs</dt><dd>${r.start_date ? fmt(r.start_date) : "unknown"} to ${fmt(r.event_date)}</dd><dt>Sole-source reason</dt><dd>Code ${esc(r.office)} under Alberta's sole-source rules</dd>` : r.series === "contract" ? `<dt>Vendor</dt><dd>${esc(r.party)}</dd><dt>Value</dt><dd>${money(r.amount)}</dd><dt>Bought through</dt><dd>${esc(r.office)}</dd><dt>Runs</dt><dd>${fmt(r.start_date)} to ${fmt(r.event_date)}</dd>`
        : `<dt>Opened</dt><dd>${r.opened_year ?? "unknown"}</dd><dt>Closed</dt><dd>${fmt(r.event_date)}</dd><dt>Outcome</dt><dd>${esc(r.outcome)}</dd>`}
      <dt>Box</dt><dd class="mono">${r.box}</dd>
      <dt>Rule</dt><dd>${rule.item}: ${esc(rule.title)}</dd>
      <dt>Authority</dt><dd class="mono">${esc(rule.authority)}</dd>
    </dl>
    <div class="clock">
      <strong>Retention clock</strong>
      <div class="clock-track"><div class="clock-fill" style="width:${pct}%;background:var(--${st === "eligible" ? "eligible" : st === "active" ? "active" : "retain"})"></div>
      <div class="clock-now" style="left:${pct}%"></div></div>
      <div class="clock-ends"><span>${r.event_label} ${fmt(r.event_date)}</span><span>May be destroyed ${fmt(r.eligible_date)}</span></div>
      <p class="party" style="margin-top:10px">${esc(rule.applied)}</p>
    </div>
    ${gone ? `<p>Destroyed on ${fmt(gone.date)} under certificate <span class="mono">${esc(gone.cert)}</span>.</p>`
      : hold ? `<p><b>On legal hold</b> since ${fmt(hold.date)}: ${esc(hold.reason)}</p><button class="btn" id="release" type="button">Release hold</button>`
      : `<form class="hold-form" id="hold-form"><label class="field"><span>Reason for hold</span><input type="text" id="hold-reason" required placeholder="e.g. Appeal filed, litigation notice"></label><button class="btn" type="submit">Place legal hold</button></form>`}`);
  $("#hold-form")?.addEventListener("submit", e => {
    e.preventDefault(); const reason = $("#hold-reason").value.trim(); if (!reason) return;
    state.holds[id] = { reason, date: asOf }; log(`Placed a legal hold on ${id}: ${reason}`); save(); paint(); openFile(id);
  });
  $("#release")?.addEventListener("click", () => { delete state.holds[id]; log(`Released the legal hold on ${id}.`); save(); paint(); openFile(id); });
}

function openBox(b) {
  const recs = inBox.get(b);
  openDrawer(`<p class="d-kind">Box</p><h2 id="d-title" class="mono">${b}</h2>
    <p>${recs.length} ${recs[0].series === "foia" ? "U.S. information request files closed" : recs[0].series === "ab-contract" ? "Alberta contract files expiring" : recs[0].series === "ab-grant" ? "Alberta grant files for the fiscal year ending" : "U.S. contract files ending"} in ${b.split("-")[1]}.</p>
    <ul class="box-list">${recs.map(r => { const st = status(r); return `<li data-id="${esc(r.id)}"><span><span class="mono">${esc(r.id)}</span> ${esc(r.title)}</span><span class="status ${st}">${STATUS[st]}</span></li>`; }).join("")}</ul>`);
  $("#d-body .box-list").addEventListener("click", e => { const li = e.target.closest("li[data-id]"); if (li) openFile(li.dataset.id); });
}

/* ---------- rules, checks, log ---------- */
function renderRules() {
  $("#rule-cards").innerHTML = Object.values(desk.rules).map(g => `<article class="rule-card">
    <span class="mono">${g.item}</span> <span class="party" style="display:inline">${esc(g.jurisdiction)}</span><h4>${esc(g.title)}</h4><p>${esc(g.applied)}</p>
    <dl><dt>Applies to</dt><dd>${R.filter(r => r.rule === g.item).length.toLocaleString()} files here</dd><dt>Kept as</dt><dd>${esc(g.disposition)}</dd><dt>Authority</dt><dd class="mono">${esc(g.authority)}</dd></dl></article>`).join("");
  $("#plan-n").textContent = desk.counts.schedule_items;
  const used = new Set(Object.keys(desk.rules));
  const draw = () => {
    const q = $("#plan-q").value.trim().toLowerCase();
    $("#plan").innerHTML = desk.file_plan.map(g => {
      const items = g.items.filter(i => !q || (i.item + " " + i.title).toLowerCase().includes(q));
      if (!items.length) return "";
      return `<details ${q ? "open" : ""}><summary>${esc(g.group)} <span>${items.length} items</span></summary>
        <table class="grid"><thead><tr><th>Item</th><th>Records</th><th>Kept</th><th>Clock</th></tr></thead><tbody>
        ${items.map(i => `<tr class="${used.has(i.item) ? "used" : ""}"><td class="mono">${i.item}</td><td>${esc(i.title)}</td><td>${esc(i.disposition)}${/^\d/.test(i.years) ? ", " + esc(i.years) + (i.years.endsWith("d") ? "" : " yr") : ""}</td><td>${esc(i.event || i.type)}</td></tr>`).join("")}
        </tbody></table></details>`;
    }).join("");
  };
  $("#plan-q").addEventListener("input", draw); draw();
}
function renderChecks() {
  const c = desk.counts;
  $("#stats").innerHTML = [[c.records, "files filed"], [c.foia, "information requests"], [c.contracts, "U.S. contracts"], [c.alberta, "Alberta contracts"], [c.grants, "Alberta grants"], [c.boxes, "boxes"], [desk.issues.length, "rows flagged"]]
    .map(([n, l]) => `<div class="stat"><b>${n.toLocaleString()}</b><span>${l}</span></div>`).join("");
  $("#issues").innerHTML = desk.issues.map(i => `<tr><td>${esc(i.source)}</td><td class="mono">${esc(i.record)}</td><td>${esc(i.issue)}</td></tr>`).join("");
  const max = c.foia_outcomes[0][1];
  $("#outcomes").innerHTML = c.foia_outcomes.map(([k, n]) => `<div class="bar"><span>${esc(k)}</span><i style="width:${n / max * 100}%"></i><b>${n}</b></div>`).join("");
}
function renderLog() {
  $("#log-empty").hidden = state.log.length > 0;
  $("#log").innerHTML = state.log.map(l => `<li><time>${new Date(l.at).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}</time><span>${esc(l.text)}</span></li>`).join("");
}
const resetHooks = [];
$("#reset").addEventListener("click", () => { state = fresh(); save(); paint(); resetHooks.forEach(f => f()); });

/* ---------- tabs ---------- */
const tabs = [...document.querySelectorAll('[role="tab"]')];
tabs.forEach(t => t.addEventListener("click", () => {
  tabs.forEach(x => { x.setAttribute("aria-selected", x === t); document.getElementById(x.getAttribute("aria-controls")).hidden = x !== t; });
}));

$("#lede-count").textContent = R.length.toLocaleString();
drawShelves(); renderRules(); renderChecks(); paint();

const { initIntake } = await import("./intake.js");
initIntake({
  desk, R, byId, esc, fmt, KIND,
  state: () => state, save, log, paint,
  asOf: () => asOf,
  onReset: f => resetHooks.push(f),
});
