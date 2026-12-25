import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { goes, late, left, mix, pack, read, say, SIZE, WAYS } from './boxes.js';
import { files, page } from './build.mjs';

const F = files();

test('every way of boxing uses the same files and the same number of boxes', () => {
  for (const [k] of WAYS) {
    const b = pack(F, k);
    assert.equal(b.length, Math.ceil(F.length / SIZE));
    assert.equal(new Set(b.flat().map((f) => f.id)).size, F.length);
  }
});

test('a box waits for its last file, and a hold stops it altogether', () => {
  const a = { due: 10 }, b = { due: 90 }, box = [a, b];
  assert.equal(goes(box), 90);
  assert.equal(goes(box, new Set([a])), Infinity);
  assert.equal(left([box], 89), 1); assert.equal(left([box], 90), 0);
  assert.equal(late([box]), 80 / 2 / 12);
});

test('boxing by the day they can go is never beaten', () => {
  const best = pack(F, 'due');
  for (const [k] of WAYS) {
    const other = pack(F, k);
    for (let m = 323; m <= 460; m++) assert.ok(left(best, m) <= left(other, m), `${k} ${m}`);
    assert.ok(late(best) <= late(other));
  }
  for (let t = 0; t < 40; t++) { const r = pack(F.map((f, i) => ({ ...f, mix: mix(i + t * 5000) })), 'mixed'); assert.ok(late(best) < late(r)); }
});

test('what the page says is what was found', () => {
  assert.equal(left(pack(F, 'due'), 384), 6);
  assert.equal(left(pack(F, 'opened'), 384), 39);
});

test('somebody’s own list is read, and the lines that can’t be are named', () => {
  const { good, bad } = read('Gas bills, 2021-12-31, 6\n"Van lease"\t2025-03-31\t10\nno day here, 6\nBad day, 2021-13-40, 6\n\n');
  assert.deepEqual(good.map((f) => [f.id, say(f.closed), say(f.due)]), [['Gas bills', '2021-12-31', '2027-12-31'], ['Van lease', '2025-03-31', '2035-03-31']]);
  assert.equal(bad.length, 2);
});

test('the committed page is current', () => assert.equal(readFileSync(new URL('../docs/boxes.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n'), page()));
