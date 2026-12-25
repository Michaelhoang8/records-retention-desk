// Files are [opened, closed, may go, kind], in months since January 2000. A box can only go when the last file in it can.
export const SIZE = 40;
export const WAYS = [
  ['due', 'By the day they can go', 'Look up the rule first, then box the files that go at the same time together.', (a, b) => a.due - b.due],
  ['closed', 'By the day they finished', 'Box them as each job ends.', (a, b) => a.closed - b.closed],
  ['id', 'By their number', 'Easy to find, whatever happens later.', (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0],
  ['opened', 'By the day they started', 'Box them in the order they came in.', (a, b) => a.opened - b.opened],
  ['mixed', 'Whatever fits', 'Fill the box that’s nearest.', (a, b) => a.mix - b.mix],
];

export function pack(files, way) {
  const list = [...files].sort(WAYS.find((w) => w[0] === way)[3]), out = [];
  for (let i = 0; i < list.length; i += SIZE) out.push(list.slice(i, i + SIZE));
  return out;
}
export const goes = (box, held) => box.some((f) => held?.has(f)) ? Infinity : Math.max(...box.map((f) => f.due));
export const left = (boxes, month, held) => boxes.filter((b) => goes(b, held) > month).length;

// How many years, on average, a file sits there after it could have gone, because of the others in its box.
export function late(boxes) {
  let months = 0, n = 0;
  for (const b of boxes) { const last = goes(b); for (const f of b) { months += last - f.due; n++; } }
  return months / n / 12;
}

// A pretend shuffle that comes out the same every time.
export function mix(i) { let x = (i + 1) * 0x9E3779B1 >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x85EBCA6B) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xC2B2AE35) >>> 0; return (x ^ x >>> 16) >>> 0; }

const month = (iso) => (iso.slice(0, 4) - 2000) * 12 + +iso.slice(5, 7) - 1 + (+iso.slice(8, 10) - 1) / 31;
export const shape = (rows) => rows.map(([id, opened, closed, due, kind], i) => ({ id, opened, closed, due, kind, mix: mix(i) }));
// The request logs only say which year somebody asked, so those count from the middle of it.
const started = (r) => r.start_date ?? (r.opened_year ? [`${r.opened_year}-07-01`, r.event_date].sort()[0] : r.event_date);
export const rows = (records) => records.filter((r) => r.eligible_date < '2045').map((r) => [r.id, month(started(r)), month(r.event_date), month(r.eligible_date), r.series].map((v) => typeof v === 'number' ? +v.toFixed(2) : v));

// Somebody's own list: a name, the day it finished, and how many years to keep it.
export function read(text) {
  const good = [], bad = [];
  for (const line of text.split(/\r?\n/).filter((l) => l.trim())) {
    const c = line.split(/[,\t;]/).map((s) => s.trim().replace(/^"|"$/g, '')), day = c.find((s) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s))), years = c.filter((s) => s !== day).findLast((s) => /^\d{1,2}(\.\d+)?$/.test(s));
    if (!day || years === undefined) { bad.push(line); continue; }
    good.push({ id: c.find((s) => s !== day && s !== years) || line, closed: month(day), opened: month(day), due: month(day) + years * 12, kind: 'own', mix: mix(good.length) });
  }
  return { good, bad };
}
export const say = (m) => new Date(Date.UTC(2000, Math.floor(m), 1 + Math.round((m % 1) * 31))).toISOString().slice(0, 10);
