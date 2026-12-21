// Construit le domaine de jeu Arcs 2k26 à partir de :
//  1. la liste OFFICIELLE des pistes / remontées (plan interactif Paradiski, Lumiplan) : noms, couleurs,
//     secteurs, altitudes, longueurs. C'est la référence : seuls ces éléments comptent dans le jeu.
//  2. les tracés OpenStreetMap (via OpenSkiMap, ODbL) : géométrie GPS précise + altitude.
// Chaque élément officiel est géoréférencé grâce à la triangulation officielle (calage plan <-> GPS),
// puis associé aux tronçons OSM correspondants (nom + proximité). Sortie : public/data/domain.json
// et data/report/matching.json (utilisé par le rapport de vérification).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { makeWarp } from './lib/warp.mjs';
import { toXY, toLL, pointLineDist, lineLength, resample, norm } from './lib/geo.mjs';

const OFFICIAL = 'data/official/paradiski-lumiplan-static-2026-12-21.json';
const off = JSON.parse(readFileSync(OFFICIAL, 'utf8'));
const runsRaw = JSON.parse(readFileSync('data/raw/runs.geojson', 'utf8')).features;
const liftsRaw = JSON.parse(readFileSync('data/raw/lifts.geojson', 'utf8')).features;
const warp = makeWarp(off.triangulation, 6693 / 2000);

// ---------- Régions de jeu (secteurs officiels) ----------
const REGIONS = [
  { id: 'arc1600', name: 'Arc 1600', official: 'ARC 1600', resort: 'arcs', color: '#ff7a59' },
  { id: 'arc1800', name: 'Arc 1800', official: 'ARC 1800', resort: 'arcs', color: '#ffb547' },
  { id: 'arc2000', name: 'Arc 2000', official: 'ARC 2000', resort: 'arcs', color: '#5ad1ff' },
  { id: 'peisey', name: 'Peisey-Vallandry', official: 'PEISEY-VALLANDRY', resort: 'arcs', color: '#7ee081' },
  { id: 'villaroger', name: 'Villaroger', official: 'VILLAROGER', resort: 'arcs', color: '#c49bff' },
  { id: 'montchavin', name: 'Montchavin-Les Coches', official: 'MONTCHAVIN - LES COCHES', resort: 'plagne', color: '#f78fb3' },
  { id: 'plagnecentre', name: 'Plagne Centre', official: 'PLAGNE CENTRE', resort: 'plagne', color: '#f3a683' },
  { id: 'bellecote', name: 'Plagne Bellecôte', official: 'PLAGNE BELLECOTE', resort: 'plagne', color: '#63cdda' },
  { id: 'aime2000', name: 'Plagne Aime 2000', official: 'PLAGNE AIME 2000', resort: 'plagne', color: '#e77f67' },
  { id: 'montalbert', name: 'Montalbert', official: 'PLAGNE MONTALBERT.', resort: 'plagne', color: '#cf6a87' },
  { id: 'champagny', name: 'Champagny', official: 'CHAMPAGNY EN VANOISE', resort: 'plagne', color: '#786fa6' },
  { id: 'glacier', name: 'Glacier (Live 3000)', official: 'LIVE 3000', resort: 'plagne', color: '#a5f3ff' },
];
const regionByOfficial = Object.fromEntries(REGIONS.map((r) => [r.official, r]));
const sectorOf = {};
for (const r of off.resorts) for (const s of r.sectors) for (const id of s.itemIds) if (regionByOfficial[s.name]) sectorOf[id] = regionByOfficial[s.name];

const LEVEL = { GREEN: 'green', BLUE: 'blue', RED: 'red', BLACK: 'black' };
const OSM_LEVEL = { novice: 'green', easy: 'blue', intermediate: 'red', advanced: 'black', expert: 'black' };
const LIFT_LABEL = {
  FUNICULAR: 'Funiculaire', TRAM: 'Téléphérique', GONDOLA: 'Télécabine', CABRIOLET_GONDOLA: 'Cabriolet', FUNITEL: 'Funitel',
  DETACHABLE_CHAIRLIFT: 'Télésiège débrayable', DETACHABLE_BUBBLE_CHAIRLIFT: 'Télésiège débrayable à bulle', CHAIRLIFT: 'Télésiège',
  SURFACE_LIFT: 'Téléski', ROPE_TOW: 'Fil neige', MAGIC_CARPET: 'Tapis',
};
const cleanName = (n) => n.replace(/\.+$/, '').replace(/\s+/g, ' ').trim();
const title = (n) => cleanName(n).toLowerCase().replace(/(^|[\s'’(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Du|Des|La|Le|Les|L|D)\b(?=[\s'’])/g, (m) => m.toLowerCase()).replace(/^(\p{L})/u, (m) => m.toUpperCase());

// ---------- Éléments officiels du jeu ----------
const items = [];
for (const it of off.items) {
  const d = it.data; const region = sectorOf[String(d.id)];
  if (!region) continue;
  const isLift = d.type === 'LIFT';
  const isRun = d.type === 'TRAIL' && d.trailType === 'DOWNHILL_SKIING' && LEVEL[d.trailLevel];
  if (!isLift && !isRun) continue;
  let nExt = 0, nPts = 0;
  let geoPath = (d.paths || []).map((p) => p.points.map((q) => { const w = warp(q.x, q.y); nPts++; if (w.extrapolated) nExt++; return [w.lng, w.lat]; }));
  // Hors de la zone couverte par la triangulation officielle (ex. volet Champagny / Carella du panorama) :
  // le recalage n'est pas fiable, on n'utilise pas ce tracé (association OSM par le nom uniquement).
  const unreliable = nPts > 0 && nExt / nPts > 0.25;
  if (unreliable) geoPath = [];
  items.push({
    id: `${isLift ? 'L' : 'P'}${d.id}`, officialId: d.id, kind: isLift ? 'lift' : 'run', officialName: d.name, name: title(d.name),
    region: region.id, resort: region.resort, level: isRun ? LEVEL[d.trailLevel] : null,
    liftType: isLift ? d.liftType : null, liftLabel: isLift ? LIFT_LABEL[d.liftType] ?? 'Remontée' : null,
    top: d.departureAltitude && d.arrivalAltitude ? Math.max(d.departureAltitude, d.arrivalAltitude) : null,
    bottom: d.departureAltitude && d.arrivalAltitude ? Math.min(d.departureAltitude, d.arrivalAltitude) : null,
    length: d.length ?? null, duration: d.duration ?? null,
    geoPath, geoXY: geoPath.map((l) => l.map(toXY)), unreliableGeoref: unreliable,
  });
}
// Secteur majoritairement hors calage : on n'utilise le plan recalé pour aucun de ses éléments.
for (const r of REGIONS) {
  const list = items.filter((i) => i.region === r.id);
  if (list.filter((i) => i.unreliableGeoref).length > list.length / 2) for (const i of list) { i.geoPath = []; i.geoXY = []; i.unreliableGeoref = true; }
}
// Tracés officiels aberrants : un tracé recalé loin de son secteur (ex. « Mont Blanc » d'Arc 1600 dont un tronçon
// tombait à Montchavin) est écarté. Référence robuste : médiane des tracés du secteur.
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
for (const r of REGIONS) {
  const list = items.filter((i) => i.region === r.id);
  const cens = list.flatMap((i) => i.geoXY.map((l) => [l.reduce((a, p) => a + p[0], 0) / l.length, l.reduce((a, p) => a + p[1], 0) / l.length]));
  if (cens.length < 5) continue;
  const mx = median(cens.map((c) => c[0])), my = median(cens.map((c) => c[1]));
  const spread = median(cens.map((c) => Math.hypot(c[0] - mx, c[1] - my)));
  const lim = Math.max(2500, 4 * spread);
  for (const it of list) {
    const keep = it.geoXY.map((l) => { const cx = l.reduce((a, p) => a + p[0], 0) / l.length, cy = l.reduce((a, p) => a + p[1], 0) / l.length; return Math.hypot(cx - mx, cy - my) <= lim; });
    if (keep.every(Boolean)) continue;
    console.log(`tracé officiel écarté (hors secteur ${r.id}) : ${it.officialName} — ${keep.filter((k) => !k).length} tronçon(s)`);
    it.geoXY = it.geoXY.filter((_, k) => keep[k]); it.geoPath = it.geoPath.filter((_, k) => keep[k]);
  }
}
// Le Vanoise Express est compté deux fois dans la liste officielle (une ligne par cabine) : on le fusionne.
const vePeisey = items.find((i) => norm(i.officialName) === 'VANOISE EXPRESS PEISEY');
const veMontchavin = items.find((i) => norm(i.officialName) === 'VANOISE EXPRESS MONTCHAVIN');
for (const it of items) if (it.kind === 'lift' && /^(FUNICULAIRE|TELEVILLAGE)/.test(norm(it.officialName))) it.bidirectional = true;
if (vePeisey && veMontchavin) { items.splice(items.indexOf(vePeisey), 1); veMontchavin.name = 'Vanoise Express'; veMontchavin.mergedOfficialIds = [veMontchavin.officialId, vePeisey.officialId]; veMontchavin.bidirectional = true; }

// ---------- Candidats OSM ----------
const inParadiski = (f) => (f.properties.skiAreas || []).some((s) => /Paradiski|Les Arcs|La Plagne/.test(s.properties.name || ''));
const osmRuns = runsRaw.filter((f) => f.properties.uses?.includes('downhill') && inParadiski(f) && f.geometry.type === 'LineString')
  .map((f) => ({ f, kind: 'run', id: f.properties.sources?.[0]?.id ?? f.properties.id, name: f.properties.name, n: norm(f.properties.name), level: OSM_LEVEL[f.properties.difficulty] ?? null, xy: f.geometry.coordinates.map((c) => [...toXY(c), c[2]]) }));
const osmLifts = liftsRaw.filter((f) => inParadiski(f) && f.geometry.type === 'LineString' && f.properties.status === 'operating')
  .map((f) => ({ f, kind: 'lift', id: f.properties.sources?.[0]?.id ?? f.properties.id, name: f.properties.name, n: norm(f.properties.name), xy: f.geometry.coordinates.map((c) => [...toXY(c), c[2]]) }));

const stripNum = (n) => n.replace(/\s+\d+$/, '').replace(/\s+(BAS|HAUT)$/, '');
const stripArt = (n) => n.replace(/^(LA|LE|LES|L|PISTE DE LA|PISTE DES|PISTE DU|PISTE) /, '');
function lev(a, b) { const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n); let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
const similar = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && lev(a, b) <= Math.max(1, Math.floor(Math.min(a.length, b.length) / 6)));
// Le nom OSM peut contenir plusieurs noms séparés par des virgules (tronçon partagé).
function nameScore(item, cand) {
  if (!cand.n) return 'none';
  const a = stripArt(norm(item.officialName));
  const parts = (cand.name || '').split(/[,;]/).map((x) => stripArt(norm(x))).filter(Boolean);
  if (parts.some((b) => similar(a, b))) return 'exact';
  if (parts.some((b) => similar(stripNum(a), stripNum(b)))) return 'close';
  return 'different';
}
// distance moyenne (m) des points du candidat au tracé officiel géoréférencé
function meanDistTo(candXY, paths) {
  const pts = resample(candXY, 25); let s = 0;
  for (const p of pts) s += Math.min(...paths.map((l) => (l.length > 1 ? pointLineDist(p, l).d : Infinity)));
  return s / pts.length;
}
const hasPath = (it) => it.geoXY.length && it.geoXY[0].length > 1;
const assignment = new Map(); // osm cand -> {item, cost, why}
function considerAll(cands, kindItems) {
  for (const c of cands) {
    let best = null;
    for (const it of kindItems) {
      const ns = nameScore(it, c);
      let cost, why;
      if (ns === 'exact' || ns === 'close') {
        // même nom : on tolère l'imprécision du calage, mais on départage les homonymes par la distance
        if (hasPath(it)) {
          // homonymes dans un autre secteur (ex. « Mont Blanc » à Arc 1600 et à Montchavin) : le tronçon doit être dans le secteur
          if (!inRegion(it, c)) continue;
          const d = meanDistTo(c.xy, it.geoXY); if (d > 600) continue; cost = d + (ns === 'close' ? 30 : 0);
        }
        else {
          const cen = regionCentroid[it.region];
          if (cen) { const p = c.xy[Math.floor(c.xy.length / 2)]; const dc = Math.hypot(p[0] - cen[0], p[1] - cen[1]); if (dc > regionRadius[it.region] * 1.2) continue; cost = 300 + dc / 20; }
          else { // secteur sans calage : nom exact + bon domaine (La Plagne / Les Arcs) dans OSM
            if (ns !== 'exact') continue;
            const areas = (c.f.properties.skiAreas || []).map((a) => a.properties.name || '').join(' ');
            if (!(it.resort === 'plagne' ? /La Plagne/ : /Les Arcs/).test(areas)) continue;
            cost = 350;
          }
        }
        why = 'nom';
      } else if (ns === 'none' && hasPath(it)) {
        // tronçon sans nom : seulement s'il colle au tracé officiel et que la couleur est compatible
        const d = meanDistTo(c.xy, it.geoXY);
        if (d > 70) continue;
        if (it.kind === 'run' && c.level && c.level !== it.level) continue;
        cost = 400 + d; why = 'proximité';
      } else continue; // nom différent : c'est une autre piste (ou une liaison non officielle)
      if (!best || cost < best.cost) best = { item: it, cost, why };
    }
    if (best) assignment.set(c, best);
  }
}
const regionCentroid = {}, regionRadius = {};
function inRegion(it, c) {
  const cen = regionCentroid[it.region]; if (!cen) return true;
  const p = c.xy[Math.floor(c.xy.length / 2)];
  return Math.hypot(p[0] - cen[0], p[1] - cen[1]) <= regionRadius[it.region] * 1.2 + 500;
}
for (const r of REGIONS) {
  const pts = items.filter((i) => i.region === r.id).flatMap((i) => i.geoXY.flat());
  if (pts.length < 20) { regionCentroid[r.id] = null; continue; } // pas de calage fiable pour ce secteur
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  regionCentroid[r.id] = [cx, cy];
  regionRadius[r.id] = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
}
considerAll(osmRuns, items.filter((i) => i.kind === 'run'));
considerAll(osmLifts, items.filter((i) => i.kind === 'lift'));
// Pour une remontée, un seul tracé OSM : on garde le meilleur.
for (const it of items.filter((i) => i.kind === 'lift')) {
  const mine = [...assignment].filter(([, a]) => a.item === it).sort((a, b) => a[1].cost - b[1].cost);
  for (const [c] of mine.slice(1)) assignment.delete(c);
}

// ---------- Géométrie finale ----------
const orientDown = (xy) => (xy[0][2] != null && xy.at(-1)[2] != null && xy[0][2] < xy.at(-1)[2] ? [...xy].reverse() : xy);
const orientUp = (xy) => (xy[0][2] != null && xy.at(-1)[2] != null && xy[0][2] > xy.at(-1)[2] ? [...xy].reverse() : xy);
function withElevation(xy, top, bottom, descending) {
  // tracé officiel sans altitude : interpolation linéaire départ -> arrivée
  if (top == null) return xy.map((p) => [p[0], p[1], null]);
  const L = lineLength(xy); let acc = 0;
  return xy.map((p, i) => { if (i) acc += Math.hypot(p[0] - xy[i - 1][0], p[1] - xy[i - 1][1]); const t = L ? acc / L : 0; return [p[0], p[1], Math.round(descending ? top - t * (top - bottom) : bottom + t * (top - bottom))]; });
}
const report = [];
for (const it of items) {
  const mine = [...assignment].filter(([, a]) => a.item === it).map(([c, a]) => ({ c, cost: a.cost, why: a.why }));
  let lines; let source;
  if (mine.length) {
    lines = mine.map(({ c }) => (it.kind === 'run' ? orientDown(c.xy) : orientUp(c.xy)));
    source = 'osm';
    // Couverture : part du tracé officiel couverte par les tronçons OSM retenus ; on complète les trous
    // par le tracé officiel géoréférencé (altitude interpolée) pour garder des pistes continues.
    if (hasPath(it)) {
      const official = withElevation(it.geoXY[0], it.top, it.bottom, it.kind === 'run');
      const pts = resample(official, 25);
      const ok = pts.map((p) => Math.min(...lines.map((l) => pointLineDist(p, l).d)) < 80);
      it.coverage = Math.round((100 * ok.filter(Boolean).length) / pts.length);
      if (it.kind === 'run') {
        let cur = [];
        pts.forEach((p, k) => { if (!ok[k]) { if (!cur.length && k > 0) cur.push(pts[k - 1]); cur.push(p); } else if (cur.length) { cur.push(p); if (lineLength(cur) > 60) lines.push(cur); cur = []; } });
        if (cur.length > 1 && lineLength(cur) > 60) lines.push(cur);
        if (it.coverage < 100) source = 'osm+official-georef';
      } else if (it.coverage < 50) { lines = [official[0][2] > official.at(-1)[2] ? [...official].reverse() : official]; source = 'official-georef'; }
    }
  } else if (it.geoXY.length && it.geoXY[0].length > 1) {
    lines = it.geoXY.map((l) => withElevation(l, it.top, it.bottom, it.kind === 'run'));
    if (it.kind === 'lift') lines = lines.map((l) => (l[0][2] > l.at(-1)[2] ? [...l].reverse() : l));
    source = 'official-georef';
  } else { lines = []; source = 'none'; }
  it.lines = lines; it.source = source;
  report.push({ id: it.id, kind: it.kind, region: it.region, name: it.name, officialName: it.officialName, level: it.level, liftType: it.liftType, source, coverage: it.coverage ?? null, osm: mine.map(({ c, cost, why }) => ({ id: c.id, name: c.name ?? null, level: c.level ?? null, cost: Math.round(cost), why })) });
}

// ---------- Connecteurs (tronçons OSM non officiels : liaisons, raccourcis) ----------
// Utilisés uniquement pour les itinéraires, jamais comptés dans le jeu. On exclut le hors-piste.
const connectors = osmRuns.filter((c) => !assignment.has(c) && c.level && c.f.properties.difficulty !== 'expert' && !/freeride|extreme/.test(c.f.properties.difficulty || ''))
  .map((c) => ({ id: 'C' + c.id.replace(/\D/g, ''), name: c.name ?? 'Liaison', level: c.level, lines: [orientDown(c.xy)] }));

// ---------- Graphe d'itinéraires ----------
const STEP = 40; const nodes = []; const edges = [];
const SKI_SPEED = { green: 4.5, blue: 6, red: 7, black: 7.5 }; // m/s moyens (prudent)
const LIFT_SPEED = { FUNICULAR: 7, TRAM: 8, GONDOLA: 5, CABRIOLET_GONDOLA: 4, FUNITEL: 6, DETACHABLE_CHAIRLIFT: 5, DETACHABLE_BUBBLE_CHAIRLIFT: 5, CHAIRLIFT: 2.3, SURFACE_LIFT: 2.8, ROPE_TOW: 1.5, MAGIC_CARPET: 0.8 };
const addNode = (p, ref) => { nodes.push({ x: p[0], y: p[1], z: p[2] ?? null, ref }); return nodes.length - 1; };
const segs = []; // pistes rééchantillonnées pour les connexions
function addRunLine(ref, level, line) {
  const pts = resample(line, STEP); const ids = pts.map((p) => addNode(p, ref));
  for (let k = 1; k < ids.length; k++) {
    const a = nodes[ids[k - 1]], b = nodes[ids[k]]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    edges.push([ids[k - 1], ids[k], Math.round(d / SKI_SPEED[level]), ref, Math.round(d), Math.max(0, Math.round((a.z ?? 0) - (b.z ?? 0)))]);
  }
  segs.push({ ref, ids });
}
const liftEnds = [];
for (const it of items) {
  if (it.kind === 'run') for (const l of it.lines) addRunLine(it.id, it.level, l);
  else for (const l of it.lines) {
    const a = addNode(l[0], it.id), b = addNode(l.at(-1), it.id); const len = lineLength(l);
    const t = Math.round(it.duration ? it.duration * 60 : len / (LIFT_SPEED[it.liftType] ?? 4)) + 120; // + attente moyenne
    edges.push([a, b, t, it.id, Math.round(len), 0]);
    if (it.bidirectional) edges.push([b, a, t, it.id, Math.round(len), 0]);
    liftEnds.push({ ref: it.id, bottom: a, top: b, bidirectional: !!it.bidirectional });
  }
}
for (const c of connectors) for (const l of c.lines) addRunLine(c.id, c.level, l);
// Connexions : grille spatiale
const CELL = 100; const grid = new Map();
nodes.forEach((n, i) => { const k = `${Math.floor(n.x / CELL)},${Math.floor(n.y / CELL)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
const near = (n, r) => { const out = []; const cx = Math.floor(n.x / CELL), cy = Math.floor(n.y / CELL); const k = Math.ceil(r / CELL); for (let dx = -k; dx <= k; dx++) for (let dy = -k; dy <= k; dy++) for (const j of grid.get(`${cx + dx},${cy + dy}`) || []) { const m = nodes[j]; const d = Math.hypot(m.x - n.x, m.y - n.y); if (d <= r) out.push([j, d]); } return out; };
const isLiftNode = new Set(liftEnds.flatMap((l) => [l.bottom, l.top]));
const liftBottom = new Set(liftEnds.flatMap((l) => (l.bidirectional ? [l.bottom, l.top] : [l.bottom])));
const liftTop = new Set(liftEnds.flatMap((l) => (l.bidirectional ? [l.bottom, l.top] : [l.top])));
let nTransfers = 0;
const addTransfer = (a, b, d) => { edges.push([a, b, Math.round(15 + d / 1.5), null, Math.round(d), 0]); nTransfers++; };
// Extrémités des tracés de piste : la fin d'une piste se jette dans une autre (ou au pied d'une remontée),
// le début d'une piste part d'une autre. On les « aimante » plus largement que les points intermédiaires.
const runEnd = new Set(segs.map((s) => s.ids.at(-1)));
const runStart = new Set(segs.map((s) => s.ids[0]));
const zOk = (from, to, tol) => from.z == null || to.z == null || to.z <= from.z + tol;
const nearestPerRef = (n, r, filter) => { const best = new Map(); for (const [j, d] of near(n, r)) { if (!filter(j)) continue; const ref = nodes[j].ref; if (!best.has(ref) || best.get(ref)[1] > d) best.set(ref, [j, d]); } return [...best.values()]; };
nodes.forEach((n, i) => {
  if (isLiftNode.has(i)) {
    if (liftTop.has(i)) for (const [j, d] of nearestPerRef(n, 120, (j) => nodes[j].ref !== n.ref && (!isLiftNode.has(j) || liftBottom.has(j)))) addTransfer(i, j, d);
    return;
  }
  const r = runEnd.has(i) ? 120 : 45;
  for (const [j, d] of nearestPerRef(n, r, (j) => j !== i && nodes[j].ref !== n.ref)) {
    const m = nodes[j];
    if (liftBottom.has(j)) { if (d <= (runEnd.has(i) ? 120 : 70) && zOk(n, m, 40)) addTransfer(i, j, d); continue; }
    if (isLiftNode.has(j)) continue;
    // vers une autre piste : sans remonter (tolérance pour les altitudes interpolées)
    if (d <= 45 || runEnd.has(i) || runStart.has(j)) if (zOk(n, m, runEnd.has(i) ? 25 : 15)) addTransfer(i, j, d);
  }
});
// début de piste : peut être rejoint depuis n'importe quel point d'une autre piste proche (bifurcation)
for (const i of runStart) {
  const n = nodes[i];
  for (const [j, d] of nearestPerRef(n, 90, (j) => j !== i && nodes[j].ref !== n.ref && !isLiftNode.has(j))) if (zOk(nodes[j], n, 25)) addTransfer(j, i, d);
}

// ---------- Sortie ----------
const round = (v, k = 1e5) => Math.round(v * k) / k;
const simplify = (line, tol = 6) => { // Douglas-Peucker en XY
  if (line.length < 3) return line; const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const st = [[0, line.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; for (let i = a + 1; i < b; i++) { const d = pointLineDist(line[i], [line[a], line[b]]).d; if (d > md) { md = d; mi = i; } } if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return line.filter((_, i) => keep[i]);
};
const toCoords = (line) => simplify(line).map((p) => { const [lng, lat] = toLL(p); return [round(lng), round(lat), p[2] != null ? Math.round(p[2]) : null]; });
// Altitudes manquantes : certains points OSM ont une altitude 0 (inconnue) et les tracés officiels
// sans altitudes de référence n'en ont aucune. Le point le plus bas du domaine étant à ~800 m, toute
// altitude < 500 m est considérée inconnue, puis comblée par interpolation le long du tracé.
function fillZ(line) {
  const z = line.map((p) => (p[2] != null && p[2] >= 500 ? p[2] : null));
  const known = z.map((v, i) => (v != null ? i : -1)).filter((i) => i >= 0);
  if (!known.length) return line.map((p) => [p[0], p[1], null]);
  return line.map((p, i) => {
    if (z[i] != null) return [p[0], p[1], z[i]];
    const prev = [...known].reverse().find((k) => k < i), next = known.find((k) => k > i);
    if (prev == null) return [p[0], p[1], z[next]];
    if (next == null) return [p[0], p[1], z[prev]];
    return [p[0], p[1], z[prev] + ((z[next] - z[prev]) * (i - prev)) / (next - prev)];
  });
}
for (const it of items) it.lines = it.lines.map(fillZ);
const outItems = items.map((it) => {
  const zs = it.lines.flat().map((p) => p[2]).filter((z) => z != null);
  return {
    id: it.id, oid: it.mergedOfficialIds ?? [it.officialId], kind: it.kind, name: it.name, region: it.region, resort: it.resort, level: it.level, liftType: it.liftType, liftLabel: it.liftLabel,
    top: it.top ?? (zs.length ? Math.round(Math.max(...zs)) : null), bottom: it.bottom ?? (zs.length ? Math.round(Math.min(...zs)) : null),
    length: it.length ?? Math.round(it.lines.reduce((a, l) => a + lineLength(l), 0)), source: it.source,
    lines: it.lines.map(toCoords),
  };
});
const outConnectors = connectors.map((c) => ({ id: c.id, name: c.name, level: c.level, lines: c.lines.map(toCoords) }));
const graph = {
  nodes: nodes.map((n) => { const [lng, lat] = toLL([n.x, n.y]); return [round(lng), round(lat), n.z != null ? Math.round(n.z) : null]; }),
  // [from, to, secondes, ref élément (null = transfert à pied/skating), mètres, dénivelé négatif]
  edges,
};
mkdirSync('public/data', { recursive: true }); mkdirSync('data/report', { recursive: true });
const meta = {
  generated: new Date().toISOString().slice(0, 10),
  sources: {
    official: 'Plan interactif officiel Paradiski (Lumiplan) — lumiplay.link, relevé du 2026-12-21 ; recoupé avec lesarcs.com et la-plagne.com',
    geometry: '© contributeurs OpenStreetMap (ODbL), via OpenSkiMap — export du 2026-12-21',
  },
  home: { name: "Jardin d'enfants · Transarc (Arc 1800)", lift: 'Transarc 1', note: "Point de départ choisi par le groupe : front de neige d'Arc 1800, au jardin d'enfants à côté du départ de la télécabine Transarc 1" },
  liveStatus: { url: 'https://lumiplay.link/interactive-map/v1/map/49e0e3f9-d0a6-40c1-858e-6afeca4e7b75/dynamicPoiData?lang=fr' },
};
// Enveloppe convexe (légèrement élargie) de chaque région, pour l'affichage des zones sur la carte
function hull(points) {
  const P = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (P.length < 3) return P;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const p of P) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  const up = []; for (const p of [...P].reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const regionsOut = REGIONS.map(({ official, ...r }) => {
  const pts = items.filter((i) => i.region === r.id && !i.bidirectional).flatMap((i) => i.lines.flat()); // sans les remontées de vallée
  if (!pts.length) return { ...r, hull: null, center: null };
  const h = hull(pts.map((p) => [p[0], p[1]]));
  const cx = h.reduce((a, p) => a + p[0], 0) / h.length, cy = h.reduce((a, p) => a + p[1], 0) / h.length;
  const grown = h.map(([x, y]) => { const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1; return [x + (dx / l) * 120, y + (dy / l) * 120]; });
  const ring = grown.map((p) => toLL(p).map((v) => round(v)));
  ring.push(ring[0]);
  return { ...r, hull: ring, center: toLL([cx, cy]).map((v) => round(v)) };
});
writeFileSync('public/data/domain.json', JSON.stringify({ meta, regions: regionsOut, items: outItems, connectors: outConnectors }));
writeFileSync('public/data/graph.json', JSON.stringify(graph));
writeFileSync('data/report/matching.json', JSON.stringify(report, null, 1));
const bySource = {}; for (const r of report) bySource[`${r.kind}:${r.source}`] = (bySource[`${r.kind}:${r.source}`] || 0) + 1;
console.log('éléments', items.length, bySource, '| connecteurs', connectors.length, '| graphe', nodes.length, 'nœuds', edges.length, 'arêtes', nTransfers, 'transferts');
