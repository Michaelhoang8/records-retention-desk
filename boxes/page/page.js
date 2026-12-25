
const $ = (id) => document.getElementById(id), F = shape(JSON.parse($('data').textContent)), el = (t, text, cls) => { const e = document.createElement(t); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const LID = ['#ff5b4a', '#4c6fff', '#4fd6b8', '#ffdc4a', '#ffa9cb'], TINT = { contract: '#4c6fff', foia: '#ff5b4a', 'ab-contract': '#ffb400', 'ab-grant': '#2fb597' }, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let now = 323, held = new Set(), rooms = [];

for (const start of ['due', 'opened']) {
  const box = el('div', undefined, 'room'), head = el('header'), pick = el('select'), said = el('p'), out = el('output'), many = el('b'), grid = el('div', undefined, 'grid');
  pick.setAttribute('aria-label', 'How this room was boxed'); for (const [k, name] of WAYS) pick.append(new Option(name, k, false, k === start));
  out.append(many, 'boxes left'); head.append(pick, said); box.append(head, out, grid); $('race').append(box);
  const room = { pick, said, many, grid }; rooms.push(room); pick.oninput = () => { fill(room); draw(); }; fill(room);
}
function fill(room) {
  room.boxes = pack(F, room.pick.value); room.said.textContent = WAYS.find((w) => w[0] === room.pick.value)[2]; room.grid.replaceChildren();
  room.els = room.boxes.map((b, i) => { const e = el('div', undefined, 'box'), c = el('canvas'); e.style.setProperty('--lid', LID[i * 7 % 5]); c.width = 80; c.height = 60; e.append(c); room.grid.append(e); return e; });
}
function draw() {
  for (const r of rooms) {
    r.many.textContent = left(r.boxes, now, held);
    r.boxes.forEach((b, i) => {
      const e = r.els[i], stuck = b.some((f) => held.has(f)); e.classList.toggle('gone', goes(b, held) <= now); e.classList.toggle('stuck', stuck);
      const g = e.firstChild.getContext('2d'); g.clearRect(0, 0, 80, 60);
      b.forEach((f, j) => { const over = f.due <= now && !held.has(f); g.fillStyle = held.has(f) ? '#17171f' : over ? '#dcdce4' : TINT[f.kind]; g.fillRect(j * 2, over ? 40 : 8, 1.6, 60); });
    });
  }
  $('when').textContent = `${NAMES[now % 12].slice(0, 3)} ${2000 + Math.floor(now / 12)}`; $('month').value = now;
}
$('month').oninput = (e) => { stop(); now = +e.target.value; draw(); };
let timer = 0; const stop = () => { clearInterval(timer); timer = 0; $('play').textContent = 'Play'; };
$('play').onclick = () => { if (timer) return stop(); if (now >= 460) now = 323; $('play').textContent = 'Stop'; timer = setInterval(() => { now++; draw(); if (now >= 460) stop(); }, 110); };

const lates = WAYS.map(([k, name]) => [name, late(pack(F, k))]).sort((a, b) => a[1] - b[1]);
lates.forEach(([name, v], i) => { const li = el('li', name), bar = el('i', v < .3 ? `${Math.round(v * 52)} weeks` : `${v.toFixed(1)} years`); bar.style.width = `${Math.max(26, v / lates.at(-1)[1] * 100)}%`; bar.style.background = [LID[2], LID[4], LID[4], LID[3], LID[0]][i]; li.append(bar); $('late').append(li); });

function hold(n) {
  held = new Set([...F].filter((f) => f.due > 323).sort((a, b) => mix(a.mix) - mix(b.mix)).slice(0, n)); $('holdsaid').textContent = n;
  const count = rooms.map((r) => r.boxes.filter((b) => b.some((f) => held.has(f))).length);
  $('holdresult').textContent = n ? `${n} file${n > 1 ? 's' : ''} can stop ${count[0]} boxes from leaving the first room and ${count[1]} from the second. Take them out and put them in a box of their own, and it’s ${Math.ceil(n / SIZE)}.` : 'Nobody’s rung yet.'; draw();
}
$('hold').oninput = (e) => hold(+e.target.value);

$('own').value = ['Gas bills 2021, 2021-12-31, 6', 'Tax return 2022, 2023-04-30, 6', 'Staff rota 2024, 2024-12-31, 2', 'Van lease, 2025-03-31, 10', 'Accident report, 2024-06-12, 7', 'Customer orders 2023, 2023-12-31, 6', 'Payslips 2020, 2020-12-31, 6', 'Old job adverts, 2025-01-15, 1'].join('\n');
let own = [];
function mine() {
  const { good, bad } = read($('own').value); own = pack(good, 'due'); const list = $('ownlist'); list.replaceChildren();
  $('ownsaid').textContent = good.length ? `${good.length} file${good.length > 1 ? 's' : ''}, ${own.length} box${own.length > 1 ? 'es' : ''}` : 'Nothing to box yet';
  own.forEach((b, i) => { for (const f of b) { const li = el('li'); li.append(el('strong', f.id), ` can go on ${say(f.due)}`, own.length > 1 ? `, box ${i + 1}` : ''); list.append(li); } });
  for (const l of bad) list.append(el('li', `I couldn’t read “${l}”. It needs a day like 2024-12-31 and a number of years.`));
  $('save').hidden = !good.length;
}
$('own').oninput = mine; mine();
$('save').onclick = () => {
  const q = (s) => `"${String(s).replaceAll('"', '""')}"`, csv = [['box', 'file', 'finished', 'can go', 'the box can go'].map(q), ...own.flatMap((b, i) => b.map((f) => [i + 1, f.id, say(f.closed), say(f.due), say(goes(b))].map(q)))].map((r) => r.join(',')).join('\r\n');
  const a = el('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'box-list.csv'; a.click();
};
hold(0);
if (!still) setTimeout(() => { if (now === 323 && !timer) $('play').click(); }, 1600);
