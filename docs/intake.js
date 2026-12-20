/* File intake: key real records in from their source documents, check every field as it is typed,
   verify by blind second keying, then file the record in its box. */

const AGENCY = "Treasury Inspector General for Tax Administration";
const RULE_YEARS = { "GRS 4.2.020": 6, "GRS 1.1.010": 6, "ARDA 0685": 10, "ARDA 0715": 7 };
const PREFIX = { foia: "FOI", contract: "CON", "ab-contract": "ABC", "ab-grant": "ABG" };

/* ---------- small helpers ---------- */
const norm = v => String(v ?? "").toLowerCase().replace(/\s+/g, " ").replace(/^[\s.,;:-]+|[\s.,;:-]+$/g, "");
const isoOk = s => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
};
const addYears = (iso, n) => {
  const [y, m, d] = iso.split("-").map(Number);
  const day = m === 2 && d === 29 ? 28 : d; // same leap-day rule as the build
  return `${y + n}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};
const usDate = iso => { const [y, m, d] = iso.split("-").map(Number); return `${m}/${d}/${y}`; };
const moneyIn = s => { const t = String(s).replace(/[$,\s]/g, "").replace(/CAD|USD/gi, ""); return /^-?\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN; };
const cash = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ---------- what each kind of document asks for ---------- */
const FORMS = {
  foia: {
    title: "Information request: closing slip",
    fields: [
      { key: "id", label: "Request number", type: "id", hint: "e.g. 2024-FOI-00063" },
      { key: "event_date", label: "Date closed", type: "date" },
      { key: "title", label: "Records requested", type: "text" },
      { key: "outcome", label: "Final disposition", type: "select" },
    ],
  },
  contract: {
    title: "Contract award record",
    fields: [
      { key: "id", label: "Award ID", type: "id" },
      { key: "party", label: "Vendor", type: "text" },
      { key: "amount", label: "Obligated amount (USD)", type: "money" },
      { key: "start_date", label: "Performance starts", type: "date" },
      { key: "event_date", label: "Performance ends", type: "date" },
      { key: "title", label: "Description", type: "text" },
    ],
  },
  "ab-contract": {
    title: "Sole-source service contract",
    fields: [
      { key: "id", label: "Contract number", type: "id", hint: "the original number, without (a)" },
      { key: "amount", label: "Total value incl. amendments (CAD)", type: "money" },
      { key: "amendments", label: "Amendments on file", type: "int", min: 0 },
      { key: "start_date", label: "Start date", type: "date" },
      { key: "event_date", label: "End date", type: "date" },
      { key: "title", label: "Services", type: "text" },
    ],
  },
  "ab-grant": {
    title: "Grant payment summary",
    fields: [
      { key: "id", label: "Grant file number", type: "id" },
      { key: "title", label: "Program", type: "text" },
      { key: "payments", label: "Number of payments", type: "int", min: 1 },
      { key: "amount", label: "Total paid (CAD)", type: "money" },
      { key: "last_payment", label: "Last payment date", type: "date" },
    ],
  },
};
const ID_RULES = {
  foia: [/^\d{4}-FOI-\d{5}$/, "Request numbers look like 2024-FOI-00063."],
  contract: [/^[0-9A-Z][0-9A-Z-]{5,24}$/, "Award IDs are capital letters, digits and hyphens, no spaces."],
  "ab-contract": [/^[0-9A-Z][0-9A-Z-]{3,15}$/, "Contract numbers are capital letters, digits and hyphens, no spaces."],
  "ab-grant": [/^ABG-\d{4}-\d{3}$/, "Grant file numbers look like ABG-2022-014."],
};

export function initIntake(ctx) {
  const { desk, R, byId, fmt, esc, KIND } = ctx;
  const $ = s => document.querySelector(s);
  const S = () => ctx.state();
  const ensure = () => {
    const st = S();
    st.keyed ??= {}; st.filed ??= {};
    st.istats ??= { keys: 0, ms: 0, docs: 0, fields: 0, firstErrors: 0, caught: 0, filedErrors: 0 };
    return st;
  };
  const ORDER = ["foia", "contract", "ab-contract", "ab-grant"];
  const backlog = R.filter(r => r.backlog).sort((a, b) => ORDER.indexOf(a.series) - ORDER.indexOf(b.series) || a.id.localeCompare(b.id));
  const outcomes = [...new Set(R.filter(r => r.series === "foia").map(r => r.outcome))].sort();

  let current = null;      // record being worked on
  let stage = "key";       // "key" or "verify"
  let started = 0, keys = 0;
  let pendingResolve = null;

  const stageOf = r => { const st = ensure(); return st.filed[r.id] ? "filed" : st.keyed[r.id] ? "verify" : "key"; };

  /* ---------- the source document ---------- */
  function sourceDoc(r) {
    if (r.series === "foia") return `
      <p class="doc-org">${AGENCY}</p><h4>${FORMS.foia.title}</h4>
      <dl><dt>Request number</dt><dd>${esc(r.id)}</dd><dt>Date closed</dt><dd>${usDate(r.event_date)}</dd>
      <dt>Records requested</dt><dd>${esc(r.title.toLowerCase())}</dd><dt>Final disposition</dt><dd>${esc(r.outcome)}</dd></dl>
      <p class="doc-src">Rendered from the published FOIA log, calendar year ${r.event_date.slice(0, 4)}</p>`;
    if (r.series === "contract") return `
      <p class="doc-org">Funded by ${AGENCY}</p><h4>${FORMS.contract.title}</h4>
      <dl><dt>Award ID</dt><dd>${esc(r.id)}</dd><dt>Recipient</dt><dd>${esc(r.party.toUpperCase())}</dd>
      <dt>Award amount</dt><dd>${cash(r.amount)}</dd><dt>Period of performance</dt><dd>${usDate(r.start_date)} to ${usDate(r.event_date)}</dd>
      <dt>Description</dt><dd>${esc(r.title.toUpperCase())}</dd><dt>Awarding office</dt><dd>${esc(r.office)}</dd></dl>
      <p class="doc-src">Rendered from USAspending.gov</p>`;
    if (r.series === "ab-contract") return `
      <p class="doc-org">Government of Alberta, ${esc(r.party)}</p><h4>${FORMS["ab-contract"].title}</h4>
      <dl><dt>Contract number</dt><dd>${esc(r.id)}${r.amendments ? Array.from({ length: r.amendments }, () => `<br>${esc(r.id)}(a) <span class="doc-note">amendment</span>`).join("") : ""}</dd>
      <dt>Contract amount</dt><dd>${cash(r.amount)} <span class="doc-note">total of all lines</span></dd>
      <dt>Start date</dt><dd>${usDate(r.start_date)} 12:00:00 AM</dd><dt>End date</dt><dd>${usDate(r.event_date)} 12:00:00 AM</dd>
      <dt>Contract services</dt><dd>${esc(r.title.toLowerCase())}</dd><dt>Permitted situation</dt><dd>${esc(r.office)}</dd></dl>
      <p class="doc-src">Rendered from Alberta's sole-source contracts disclosure</p>`;
    const fy = r.id.slice(4, 8);
    const last = r.date_format === "M/D/YYYY" ? usDate(r.last_payment) : r.last_payment;
    return `
      <p class="doc-org">Government of Alberta, ${esc(r.party)}</p><h4>${FORMS["ab-grant"].title}</h4>
      <dl><dt>Grant file</dt><dd>${esc(r.id)}</dd><dt>Program</dt><dd>${esc(r.title.toUpperCase())}</dd>
      <dt>Fiscal year</dt><dd>${fy} - ${Number(fy) + 1}</dd><dt>Payments</dt><dd>${r.payments}</dd>
      <dt>Total paid</dt><dd>${cash(r.amount)}</dd><dt>Last payment</dt><dd>${esc(last)}</dd><dt>Recipient</dt><dd class="doc-redact">withheld</dd></dl>
      <p class="doc-src">Grouped from Alberta's grant payments disclosure</p>`;
  }

  /* ---------- checks, run on every keystroke ---------- */
  function check(r, v) {
    const out = {}; // key -> {level: "error"|"warn", msg}
    const set = (k, level, msg) => { if (!out[k] || out[k].level !== "error") out[k] = { level, msg }; };
    const form = FORMS[r.series];
    for (const f of form.fields) {
      const val = (v[f.key] ?? "").trim();
      if (!val) { set(f.key, "error", "Required."); continue; }
      if (f.type === "date" && !isoOk(val)) set(f.key, "error", "Use YYYY-MM-DD, a real calendar date.");
      if (f.type === "money" && !(moneyIn(val) > 0)) set(f.key, "error", "Enter an amount above zero, like 30558.00.");
      if (f.type === "int" && !(/^\d+$/.test(val) && Number(val) >= (f.min ?? 0))) set(f.key, "error", `Enter a whole number${f.min ? " of at least " + f.min : ""}.`);
      if (f.type === "select" && !outcomes.includes(val)) set(f.key, "error", "Pick one of the listed dispositions.");
    }
    const id = (v.id ?? "").trim();
    if (id) {
      const [re, msg] = ID_RULES[r.series];
      if (r.series === "ab-contract" && /\(a\)\s*$/i.test(id)) set("id", "error", "That's an amendment number. Amendments are filed under the original contract, so enter it without (a).");
      else if (!re.test(id)) set("id", "error", msg);
      else {
        const onFile = byId.get(id);
        const st = ensure();
        if (onFile && onFile.id !== r.id && (!onFile.backlog || st.filed[id])) set("id", "error", `Already on file in box ${onFile.box}.`);
        else {
          const near = R.find(o => o.id !== id && o.id !== r.id && o.series === r.series && (!o.backlog || st.filed[o.id] || st.keyed[o.id]) &&
            Math.abs(o.id.length - id.length) <= 3 && (o.id.startsWith(id) || id.startsWith(o.id)));
          if (near) set("id", "warn", `Looks a lot like ${near.id}, ${st.keyed[near.id] ? "keyed earlier" : "already on file in box " + near.box}. Check it isn't the same record entered twice.`);
        }
      }
    }
    const today = ctx.asOf();
    if (isoOk(v.event_date ?? "") && r.series === "foia" && v.event_date > today) set("event_date", "error", "A request can't be closed after the room's date.");
    if (isoOk(v.start_date ?? "") && isoOk(v.event_date ?? "") && v.event_date < v.start_date) set("event_date", "error", "Ends before it starts.");
    if (isoOk(v.event_date ?? "") && v.event_date > "2040-12-31") set("event_date", "warn", `${v.event_date.slice(0, 4)} is far in the future, likely a typing error at the source. Key it as written and it will be flagged for correction.`);
    if (r.series === "ab-grant" && isoOk(v.last_payment ?? "") && /^ABG-\d{4}/.test(id)) {
      const fy = Number(id.slice(4, 8));
      if (v.last_payment < `${fy}-04-01` || v.last_payment > `${fy + 1}-03-31`) set("last_payment", "error", `Outside fiscal year ${fy}-${String(fy + 1).slice(2)} (April 1 to March 31).`);
    }
    return out;
  }

  /* ---------- where the record will land ---------- */
  function preview(r, v, problems) {
    const rule = desk.rules[r.rule];
    let clock = null;
    if (r.series === "ab-grant") { if (/^ABG-\d{4}/.test(v.id ?? "")) clock = `${Number(v.id.slice(4, 8)) + 1}-03-31`; }
    else if (isoOk(v.event_date ?? "")) clock = v.event_date;
    if (!clock) return `<p class="pv-wait">Fill in the ${r.series === "ab-grant" ? "grant file number" : "date"} to see where this file goes.</p>`;
    const year = clock.slice(0, 4);
    const box = r.box.split("-")[1] === year ? r.box : `${PREFIX[r.series]}-${year}, next free box`;
    const ends = addYears(clock, RULE_YEARS[r.rule]);
    const n = Object.values(problems).filter(p => p.level === "error").length;
    return `<dl class="pv">
      <dt>Rule</dt><dd>${rule.item}, ${esc(rule.title.split(":")[0])}</dd>
      <dt>Box</dt><dd class="mono">${esc(box)}</dd>
      <dt>Clock starts</dt><dd>${fmt(clock)}</dd>
      <dt>May be destroyed</dt><dd>${fmt(ends)}</dd></dl>
      <p class="pv-state ${n ? "bad" : "ok"}">${n ? `${n} field${n > 1 ? "s" : ""} to fix before saving` : "Ready to save"}</p>`;
  }

  /* ---------- rendering ---------- */
  function renderQueue() {
    const st = ensure();
    const groups = [["key", "To key"], ["verify", "To verify"], ["filed", "Filed"]];
    $("#iq").innerHTML = groups.map(([g, label]) => {
      const list = backlog.filter(r => stageOf(r) === g);
      return `<h4>${label} <span>${list.length}</span></h4><ul>${list.slice(0, g === "filed" ? 8 : 60).map(r => `
        <li><button type="button" data-doc="${esc(r.id)}" class="${current?.id === r.id ? "on" : ""}" ${g === "filed" ? "disabled" : ""}>
        <span class="mono">${esc(g === "key" ? docLabel(r) : r.id)}</span><span class="party">${KIND[r.series]}${g === "verify" ? `, keyed by ${esc(st.keyed[r.id].by)}` : ""}</span></button></li>`).join("")}</ul>`;
    }).join("");
    $("#intake-count").textContent = backlog.filter(r => stageOf(r) !== "filed").length;
  }
  // Before keying, documents are known only by their place in the stack (the number is what gets keyed).
  const docLabel = r => `Document ${backlog.indexOf(r) + 1}`;

  function renderStats() {
    const s = ensure().istats;
    const kph = s.ms ? Math.round(s.keys / (s.ms / 3600000)) : 0;
    const acc = s.fields ? ((s.fields - s.firstErrors) / s.fields * 100).toFixed(1) + "%" : "–";
    const per = s.docs ? Math.round(s.ms / s.docs / 1000) + " s" : "–";
    $("#istats").innerHTML = [[s.docs, "keying passes"], [kph.toLocaleString(), "keystrokes per hour"], [per, "per document"], [acc, "first-pass accuracy"], [s.caught, "mistakes caught by verification"], [s.filedErrors, "filed with an error"]]
      .map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join("");
  }

  function fieldHtml(f) {
    const input = f.type === "select"
      ? `<select id="if-${f.key}" data-k="${f.key}"><option value=""></option>${outcomes.map(o => `<option>${esc(o)}</option>`).join("")}</select>`
      : `<input id="if-${f.key}" data-k="${f.key}" type="text" autocomplete="off" spellcheck="false" inputmode="${f.type === "money" || f.type === "int" ? "decimal" : "text"}" placeholder="${f.type === "date" ? "YYYY-MM-DD" : esc(f.hint ?? "")}">`;
    return `<div class="ifield" data-f="${f.key}"><label for="if-${f.key}">${esc(f.label)}</label>${input}<p class="imsg" id="im-${f.key}" aria-live="polite"></p></div>`;
  }

  function open(id, focus = true) {
    const r = byId.get(id); if (!r) return;
    current = r; stage = stageOf(r); started = 0; keys = 0; pendingResolve = null;
    const st = ensure();
    $("#idoc").innerHTML = `<div class="paper">${sourceDoc(r)}<span class="stamp">Received</span></div>`;
    const sameHands = stage === "verify" && norm(st.keyed[r.id].by) === norm($("#ikeyer").value);
    $("#iform").innerHTML = `
      <p class="istage">${stage === "key" ? "First keying" : "Verification: key it again without looking at the first entry"}</p>
      ${sameHands ? `<p class="iwarn">You keyed this document yourself. Verification should be done by someone else; change the name above if a colleague is verifying.</p>` : ""}
      <form id="ientry" novalidate>${FORMS[r.series].fields.map(fieldHtml).join("")}
      <div id="ipreview" class="ipreview"></div>
      <label class="check iconfirm" hidden><input type="checkbox" id="iconfirm"> I've checked the flagged fields against the document</label>
      <div class="iactions"><button class="btn" type="submit" id="isave">${stage === "key" ? "Save entry" : "Compare and file"}</button>
      <span class="ikeys">Enter moves to the next field. Alt+↓ opens the next document.</span></div></form>
      <div id="iresolve"></div>`;
    const form = $("#ientry");
    form.addEventListener("input", live);
    form.addEventListener("keydown", e => {
      if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") { if (!started) started = performance.now(); keys++; }
      if (e.key === "Enter" && e.target.matches("input,select")) {
        e.preventDefault();
        const inputs = [...form.querySelectorAll("input[data-k],select")];
        const i = inputs.indexOf(e.target);
        if (i < inputs.length - 1) inputs[i + 1].focus(); else form.requestSubmit();
      }
    });
    form.addEventListener("submit", e => { e.preventDefault(); submit(); });
    renderQueue(); live();
    if (focus) form.querySelector("input,select").focus();
  }

  const values = () => Object.fromEntries([...document.querySelectorAll("#ientry [data-k]")].map(el => [el.dataset.k, el.value]));

  function live() {
    if (!current) return;
    const v = values(), problems = check(current, v);
    let warns = 0;
    for (const f of FORMS[current.series].fields) {
      const p = problems[f.key], typed = (v[f.key] ?? "").trim() !== "";
      const box = document.querySelector(`.ifield[data-f="${f.key}"]`);
      const show = p && (typed || p.msg !== "Required.");
      box.classList.toggle("err", !!show && p.level === "error");
      box.classList.toggle("warn", !!show && p.level === "warn");
      box.classList.toggle("good", typed && !p);
      $("#im-" + f.key).textContent = show ? p.msg : "";
      if (p?.level === "warn") warns++;
    }
    $("#ipreview").innerHTML = preview(current, v, problems);
    document.querySelector(".iconfirm").hidden = warns === 0;
    return problems;
  }

  function compareToSource(r, v) {
    const truth = { ...r };
    return FORMS[r.series].fields.filter(f => {
      const want = truth[f.key], got = v[f.key];
      if (f.type === "money") return Math.abs(moneyIn(got) - want) > 0.005;
      if (f.type === "int") return Number(got) !== Number(want);
      return norm(got) !== norm(want);
    }).map(f => f.key);
  }

  function submit() {
    const r = current, v = values(), problems = live();
    const errors = Object.values(problems).filter(p => p.level === "error");
    if (errors.length) { document.querySelector(".ifield.err input, .ifield.err select")?.focus(); return; }
    if (Object.values(problems).some(p => p.level === "warn") && !$("#iconfirm").checked) { $("#iconfirm").focus(); return; }
    const st = ensure(), s = st.istats;
    const who = $("#ikeyer").value.trim() || "Unsigned";
    const ms = started ? performance.now() - started : 0;
    s.keys += keys; s.ms += ms; s.docs++;
    if (stage === "key") {
      const wrong = compareToSource(r, v);
      s.fields += FORMS[r.series].fields.length; s.firstErrors += wrong.length;
      st.keyed[r.id] = { values: v, by: who, at: new Date().toISOString() };
      ctx.log(`Keyed ${r.id} from its source document (${who}).`);
      ctx.save(); next(); return;
    }
    // verification: compare the two keyings field by field
    const first = st.keyed[r.id].values;
    const diffs = FORMS[r.series].fields.filter(f => {
      if (f.type === "money") return Math.abs(moneyIn(first[f.key]) - moneyIn(v[f.key])) > 0.005;
      return norm(first[f.key]) !== norm(v[f.key]);
    });
    if (!diffs.length) return file(r, v, who, 0);
    s.caught += diffs.length; ctx.save();
    pendingResolve = { v, who };
    $("#ientry").querySelectorAll("input,select,button").forEach(el => el.disabled = true);
    $("#iresolve").innerHTML = `<div class="iresolve"><h4>${diffs.length === 1 ? "1 field doesn't" : diffs.length + " fields don't"} match</h4>
      <p>Check the document and pick the right value for each.</p>
      ${diffs.map(f => `<fieldset><legend>${esc(f.label)}</legend>
        <label class="check"><input type="radio" name="rv-${f.key}" value="1"> First entry: <b>${esc(first[f.key])}</b></label>
        <label class="check"><input type="radio" name="rv-${f.key}" value="2"> Second entry: <b>${esc(v[f.key])}</b></label></fieldset>`).join("")}
      <button class="btn" type="button" id="ifile">Resolve and file</button></div>`;
    $("#ifile").addEventListener("click", () => {
      const final = { ...v };
      for (const f of diffs) {
        const pick = document.querySelector(`input[name="rv-${f.key}"]:checked`);
        if (!pick) { document.querySelector(`input[name="rv-${f.key}"]`).focus(); return; }
        final[f.key] = pick.value === "1" ? first[f.key] : v[f.key];
      }
      file(r, final, who, diffs.length);
    });
    document.querySelector('#iresolve input[type="radio"]').focus();
  }

  function file(r, final, who, resolved) {
    const st = ensure();
    const wrong = compareToSource(r, final);
    st.istats.filedErrors += wrong.length;
    st.filed[r.id] = { by: st.keyed[r.id].by, verifiedBy: who, at: ctx.asOf(), resolved, wrong };
    delete st.keyed[r.id];
    ctx.log(`Verified and filed ${r.id} in box ${r.box}${resolved ? ` after resolving ${resolved} mismatch${resolved > 1 ? "es" : ""}` : ""} (${who}).`);
    ctx.save(); ctx.paint(); next();
  }

  function next(focus = true) {
    renderStats();
    const todo = backlog.filter(r => stageOf(r) !== "filed");
    const after = todo.find(r => backlog.indexOf(r) > backlog.indexOf(current)) ?? todo[0];
    if (after) open(after.id, focus);
    else { current = null; $("#idoc").innerHTML = ""; $("#iform").innerHTML = `<p class="empty">The backlog is clear. Every document is keyed, verified and filed.</p>`; renderQueue(); }
  }

  $("#iq").addEventListener("click", e => { const b = e.target.closest("[data-doc]"); if (b) open(b.dataset.doc); });
  $("#ikeyer").addEventListener("change", () => current && open(current.id));
  document.addEventListener("keydown", e => {
    if (e.altKey && e.key === "ArrowDown" && !$("#p-intake").hidden) { e.preventDefault(); const todo = backlog.filter(r => stageOf(r) !== "filed"); const i = todo.indexOf(current); const n = todo[(i + 1) % todo.length]; if (n) open(n.id); }
  });

  // A line on each filed backlog record's card.
  window.intakeNote = id => {
    const f = ensure().filed[id];
    if (!f) return byId.get(id)?.backlog ? `<p class="party">Waiting to be keyed in at File intake.</p>` : "";
    return `<p class="party">Keyed from its source document by ${esc(f.by)}, verified by ${esc(f.verifiedBy)} on ${fmt(f.at)}${f.resolved ? `, ${f.resolved} mismatch${f.resolved > 1 ? "es" : ""} resolved` : ""}.</p>`;
  };
  ctx.onReset(() => { current = null; renderStats(); next(false); });

  renderStats(); renderQueue();
  const firstTodo = backlog.find(r => stageOf(r) !== "filed");
  if (firstTodo) open(firstTodo.id, false);
}
