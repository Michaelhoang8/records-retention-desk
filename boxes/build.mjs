// Packs the page, the files and the lettering into one file: node boxes/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { late, left, pack, rows, shape } from './boxes.js';

const here = (p) => new URL(p, import.meta.url);
const text = (p) => readFileSync(here(p), 'utf8').replaceAll('\r\n', '\n');
const font = (n) => readFileSync(here(`../docs/fonts/${n}.woff2`)).toString('base64');
export const files = () => shape(rows(JSON.parse(text('../docs/data/desk.json')).records));

export function page() {
  const f = files(), at = (y) => (y - 2000) * 12, due = pack(f, 'due'), opened = pack(f, 'opened');
  const put = {
    SHOW: font('Righteous'), TEXT: font('Text500'), BOLD: font('Text800'), DATA: JSON.stringify(rows(JSON.parse(text('../docs/data/desk.json')).records)),
    CODE: (text('boxes.js') + text('page/page.js')).replaceAll('export ', ''), FILES: f.length.toLocaleString('en-CA'), BOXES: due.length,
    GOOD: left(due, at(2032)), BAD: left(opened, at(2032)), LATE: late(opened).toFixed(1), WEEKS: Math.round(late(due) * 52),
  };
  return text('page/source.html').replace(/@@([A-Z]+)@@/g, (_, k) => { if (!(k in put)) throw new Error(k); return put[k]; });
}

if (process.argv[1]?.endsWith('build.mjs')) writeFileSync(here('../docs/boxes.html'), page());
