// Outils géométriques partagés par les scripts de construction des données.
export const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
export function dist([lon1, lat1], [lon2, lat2]) {
  const x = rad(lon2 - lon1) * Math.cos(rad((lat1 + lat2) / 2));
  const y = rad(lat2 - lat1);
  return Math.sqrt(x * x + y * y) * R;
}
// Projection locale en mètres (équirectangulaire autour de Paradiski) : suffisant à l'échelle d'un domaine.
const LAT0 = 45.55, LON0 = 6.78, KX = Math.cos(rad(LAT0)) * R * Math.PI / 180, KY = R * Math.PI / 180;
export const toXY = ([lon, lat]) => [(lon - LON0) * KX, (lat - LAT0) * KY];
export const toLL = ([x, y]) => [x / KX + LON0, y / KY + LAT0];
export function pointSegDist(p, a, b) {
  const [px, py] = p, [ax, ay] = a, [bx, by] = b;
  const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return { d: Math.hypot(px - cx, py - cy), t };
}
// Distance d'un point (XY) à une polyligne (XY) ; renvoie aussi la position curviligne (m).
export function pointLineDist(p, line) {
  let best = { d: Infinity, s: 0, i: 0 }; let acc = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const seg = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    const r = pointSegDist(p, line[i], line[i + 1]);
    if (r.d < best.d) best = { d: r.d, s: acc + r.t * seg, i };
    acc += seg;
  }
  return best;
}
export function lineLength(line) { let l = 0; for (let i = 1; i < line.length; i++) l += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return l; }
// Rééchantillonne une polyligne XY tous les `step` mètres (conserve les extrémités).
export function resample(line, step) {
  const out = [line[0]]; let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]; const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = step - carry;
    while (s < seg) { const t = s / seg; out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] !== undefined ? a[2] + t * (b[2] - a[2]) : undefined]); s += step; }
    carry = (carry + seg) % step;
  }
  const last = line[line.length - 1]; const pl = out[out.length - 1];
  if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > 1) out.push(last);
  return out;
}
export const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
