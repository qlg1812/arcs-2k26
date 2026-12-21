// Extrait la liste officielle des pistes/remontées depuis la page
// https://www.lesarcs.com/fr/guide-pratique-les-arcs/domaines-et-remontees-mecaniques
// (copie datée dans data/official/). Sortie : data/official/lesarcs.json
import { readFileSync, writeFileSync } from 'node:fs';
const file = process.argv[2] ?? 'data/official/lesarcs-domaines-2026-12-21.html';
const html = readFileSync(file, 'utf8');
const decode = (s) => s.replace(/&#039;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
const tokens = [];
const re = /class="LiveSkiLiftsSector-name[^"]*"[^>]*>([\s\S]*?)<\/|<li class="LiveSkiLiftItem"([\s\S]*?)<\/li>/g;
let m; let sector = null; const items = [];
while ((m = re.exec(html))) {
  if (m[1] !== undefined) { sector = decode(m[1].replace(/<[^>]+>/g, '')); continue; }
  const b = m[2];
  const attr = (k) => (b.match(new RegExp(`data-${k}="([^"]*)"`)) || [])[1];
  const name = decode((b.match(/LiveSkiLiftItem-name">([^<]*)</) || [])[1] || '');
  const icon = (b.match(/sprite-[^#]+#([a-z-]+)/) || [])[1];
  items.push({ sector, kind: attr('item-type'), name, color: attr('trail-color') ?? null, trailType: attr('trail-type') ?? null, icon: icon ?? null });
}
writeFileSync('data/official/lesarcs.json', JSON.stringify({ source: 'https://www.lesarcs.com/fr/guide-pratique-les-arcs/domaines-et-remontees-mecaniques', fetched: '2026-12-21', items }, null, 1));
const c = {};
for (const i of items) { const k = `${i.sector}|${i.kind}|${i.trailType ?? ''}|${i.color ?? ''}`; c[k] = (c[k] || 0) + 1; }
console.log(items.length, c);
