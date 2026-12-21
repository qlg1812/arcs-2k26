// Tournée des bars : points de vente de boissons / restauration du domaine des Arcs.
// Source officielle : lesarcs.com, rubrique « Tous les commerces et restaurants » (listes Restaurants + Bars,
// coordonnées GPS publiées sur chaque fiche). Relevé : data/official/lesarcs-restaurants-bars-*.json
// (obtenu avec scripts/fetch-lesarcs-bars.py). Sortie : public/data/bars.json
import fs from 'fs';
const file = fs.readdirSync('data/official').filter((f) => /^lesarcs-restaurants-bars-.*\.json$/.test(f)).sort().at(-1);
const raw = JSON.parse(fs.readFileSync(`data/official/${file}`, 'utf8'));
const dom = JSON.parse(fs.readFileSync('public/data/domain.json', 'utf8'));
const pts = dom.items.filter((i) => i.resort === 'arcs').flatMap((i) => i.lines.flat());
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 78000, (a[1] - b[1]) * 111000);
// Cœurs des villages (relevés sur les fiches officielles des commerces du centre de chaque station)
const CORES = { 'Arc 1600': [[6.7929, 45.5950]], 'Arc 1800': [[6.7785, 45.5717], [6.7784, 45.5735], [6.7800, 45.5760]], 'Arc 1950': [[6.8272, 45.5725]], 'Arc 2000': [[6.8322, 45.5709]] };
const BASE = { 'Arc 1600': 1625, 'Arc 1800': 1715, 'Arc 1950': 2048, 'Arc 2000': 2140 };
const out = []; const skipped = [];
for (const c of raw) {
  if (!CORES[c.locality]) { skipped.push(`${c.name} (${c.locality} : hors domaine skiable)`); continue; }
  if (c.lat == null) { skipped.push(`${c.name} (${c.locality} : pas de coordonnées sur la fiche officielle)`); continue; }
  const p = [c.lng, c.lat];
  let near = Infinity, z = null; for (const q of pts) { const d = dist(p, q); if (d < near) { near = d; z = q[2]; } }
  const fromCore = Math.min(...CORES[c.locality].map((k) => dist(p, k)));
  const altitude = fromCore > 450 || (z != null && Math.abs(z - BASE[c.locality]) > 60);
  out.push({ id: 'B' + c.url.split('/').pop(), name: c.name, village: c.locality, cat: altitude ? 'altitude' : 'station', lng: +c.lng.toFixed(6), lat: +c.lat.toFixed(6), z: z ?? null, url: 'https://www.lesarcs.com' + c.url, bar: c.lists.includes('bars') });
}
out.sort((a, b) => a.village.localeCompare(b.village) || a.name.localeCompare(b.name));
fs.writeFileSync('public/data/bars.json', JSON.stringify({ source: `lesarcs.com — Tous les commerces et restaurants (relevé ${file.match(/\d{4}-\d{2}-\d{2}/)[0]})`, places: out, skipped }));
const n = (k) => out.filter((b) => b.cat === k).length;
console.log(`${out.length} lieux : ${n('altitude')} altitude, ${n('station')} station · écartés : ${skipped.length}`);
for (const b of out.filter((b) => b.cat === 'altitude')) console.log('  altitude :', b.name, `(${b.village}, ~${b.z} m)`);
for (const s of skipped) console.log('  écarté :', s);
