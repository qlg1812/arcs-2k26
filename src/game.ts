// Règles du jeu : XP, niveaux, progression par région, statistiques journalières, badges et défis.
import type { DomainIndex, Item, Level } from './data';
import { VILLAGES } from './data';
import type { LogEntry, Drink, DrinkKind } from './store';
import { CoverageTracker, credit } from './coverage';

const RUN_XP: Record<Level, number> = { green: 10, blue: 20, red: 35, black: 50 };
const SMALL_LIFTS = new Set(['MAGIC_CARPET', 'ROPE_TOW']);

export function xpFor(item: Item): number {
  const drop = item.top != null && item.bottom != null ? item.top - item.bottom : 0;
  if (item.kind === 'run') return RUN_XP[item.level!] + Math.round(drop / 50);
  if (/vanoise express/i.test(item.name)) return 100;
  if (SMALL_LIFTS.has(item.liftType ?? '')) return 3;
  return 5 + Math.round(drop / 100);
}
export const REPEAT_XP = 2;

export const LEVEL_TITLES = [
  'Flocon', 'Chasse-neige', 'Petit chamois', 'Godilleur', 'Carveur', 'Chamois confirmé', 'Bouquetin',
  'Aigle des cimes', 'Seigneur de l\'Aiguille', 'Légende de Paradiski',
];
export function levelFromXp(xp: number) {
  // seuils croissants : 0, 100, 250, 450, 700, ...
  let lvl = 0, need = 100, acc = 0;
  while (xp >= acc + need) { acc += need; lvl++; need = 100 + lvl * 50; }
  return { level: lvl + 1, title: LEVEL_TITLES[Math.min(lvl, LEVEL_TITLES.length - 1)], into: xp - acc, need };
}

export const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export interface RegionProgress { id: string; done: number; total: number; runsDone: number; runs: number; liftsDone: number; lifts: number; pct: number }
export interface DayStats { day: string; portions: number; runs: number; lifts: number; drop: number; km: number; xp: number; regions: Set<string>; newItems: number; items: string[] }
export interface Stats {
  xp: number; done: Set<string>;
  partial: Map<string, number>; // pistes commencées mais pas terminées : id -> fraction couverte
  regions: Map<string, RegionProgress>;
  arcs: { done: number; total: number; pct: number };
  plagne: { done: number; total: number; pct: number; unlocked: boolean };
  days: DayStats[];
  totalDrop: number; totalKm: number;
  byLevel: Record<Level, { done: number; total: number }>; // Les Arcs uniquement
  tour: TourStats;
}
// Tournée des bars : un lieu compte dès la première boisson (bière, vin chaud ou joker sans alcool).
export interface TourStats {
  done: Set<string>; total: number; xp: number;
  cat: Record<'altitude' | 'station', { done: number; total: number }>;
  villages: Map<string, { done: number; total: number }>;
  kinds: Record<DrinkKind, number>;
  days: Map<string, { places: Set<string>; altitude: number; kinds: Set<DrinkKind> }>;
}
export const BAR_XP = { altitude: 25, station: 15 };
export function computeTour(index: DomainIndex, drinks: Drink[]): TourStats {
  const done = new Set<string>(); let xp = 0;
  const kinds: Record<DrinkKind, number> = { beer: 0, wine: 0, soft: 0 };
  const days: TourStats['days'] = new Map();
  for (const d of [...drinks].sort((a, b) => a.t - b.t)) {
    const b = index.barById.get(d.id); if (!b) continue;
    kinds[d.kind]++;
    if (!done.has(d.id)) { done.add(d.id); xp += BAR_XP[b.cat]; }
    const k = dayKey(d.t); if (!days.has(k)) days.set(k, { places: new Set(), altitude: 0, kinds: new Set() });
    const day = days.get(k)!; if (!day.places.has(d.id) && b.cat === 'altitude') day.altitude++; day.places.add(d.id); day.kinds.add(d.kind);
  }
  const cat = { altitude: { done: 0, total: 0 }, station: { done: 0, total: 0 } };
  const villages = new Map(VILLAGES.map((v) => [v, { done: 0, total: 0 }]));
  for (const b of index.bars) {
    cat[b.cat].total++; if (done.has(b.id)) cat[b.cat].done++;
    const v = villages.get(b.village); if (v) { v.total++; if (done.has(b.id)) v.done++; }
  }
  return { done, total: index.bars.length, xp, cat, villages, kinds, days };
}

export function computeStats(index: DomainIndex, log: LogEntry[], drinks: Drink[] = []): Stats {
  const cov = new CoverageTracker(index);
  let xp = 0, totalDrop = 0, totalKm = 0;
  const days = new Map<string, DayStats>();
  for (const e of [...log].sort((a, b) => a.t - b.t)) {
    const it = index.byId.get(e.id); if (!it) continue;
    const { entryFrac, before, after } = cov.add(e.id, e.p);
    // XP au prorata de la partie nouvellement couverte ; sinon petit bonus de « re-descente »
    const fresh = credit(after) - credit(before);
    const gain = fresh > 0 ? Math.round(xpFor(it) * fresh) : entryFrac >= 0.5 ? REPEAT_XP : 1;
    xp += gain;
    const k = dayKey(e.t);
    if (!days.has(k)) days.set(k, { day: k, portions: 0, runs: 0, lifts: 0, drop: 0, km: 0, xp: 0, regions: new Set(), newItems: 0, items: [] });
    const d = days.get(k)!; d.xp += gain; d.regions.add(it.region);
    // une portion d'au moins la moitié compte comme une descente (défis, historique)
    if (entryFrac >= 0.5) d.items.push(it.id);
    if (credit(before) < 1 && credit(after) >= 1) d.newItems++;
    if (it.kind === 'run') {
      if (entryFrac >= 0.5) d.runs++; else d.portions++;
      const drop = ((it.top ?? 0) - (it.bottom ?? 0)) * entryFrac; d.drop += drop; totalDrop += drop;
      const km = ((it.length ?? 0) / 1000) * entryFrac; d.km += km; totalKm += km;
    } else d.lifts++;
  }
  const seen = new Set<string>(); const partial = new Map<string, number>();
  for (const [id, c] of cov.entries()) { if (c.complete) seen.add(id); else if (c.frac > 0) partial.set(id, c.frac); }
  const regions = new Map<string, RegionProgress>();
  const agg = { arcs: { done: 0, total: 0, credit: 0 }, plagne: { done: 0, total: 0, credit: 0 } };
  const byLevel = { green: { done: 0, total: 0 }, blue: { done: 0, total: 0 }, red: { done: 0, total: 0 }, black: { done: 0, total: 0 } } as Stats['byLevel'];
  for (const r of index.domain.regions) {
    const list = index.itemsByRegion.get(r.id)!;
    const p: RegionProgress = { id: r.id, done: 0, total: list.length, runsDone: 0, runs: 0, liftsDone: 0, lifts: 0, pct: 0 };
    let creditSum = 0;
    for (const it of list) {
      const ok = seen.has(it.id);
      creditSum += ok ? 1 : credit(partial.get(it.id) ?? 0);
      if (it.kind === 'run') { p.runs++; if (ok) p.runsDone++; if (r.resort === 'arcs') { byLevel[it.level!].total++; if (ok) byLevel[it.level!].done++; } } else { p.lifts++; if (ok) p.liftsDone++; }
      if (ok) p.done++;
    }
    p.pct = p.total ? (100 * creditSum) / p.total : 0;
    regions.set(r.id, p);
    agg[r.resort].done += p.done; agg[r.resort].total += p.total; agg[r.resort].credit += creditSum;
  }
  const pct = (a: { credit: number; total: number }) => (a.total ? (100 * a.credit) / a.total : 0);
  const plagneUnlocked = agg.plagne.done > 0 || [...seen].some((id) => /vanoise express/i.test(index.byId.get(id)?.name ?? ''));
  const tour = computeTour(index, drinks);
  return {
    xp: xp + tour.xp, done: seen, partial, regions, tour,
    arcs: { done: agg.arcs.done, total: agg.arcs.total, pct: pct(agg.arcs) },
    plagne: { done: agg.plagne.done, total: agg.plagne.total, pct: pct(agg.plagne), unlocked: plagneUnlocked },
    days: [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1)),
    totalDrop, totalKm, byLevel,
  };
}

// ---------------- Badges ----------------
export interface Badge { id: string; icon: string; name: string; desc: string; test: (s: Stats, idx: DomainIndex) => boolean; secret?: boolean }
const regionDone = (id: string, pct: number) => (s: Stats) => (s.regions.get(id)?.pct ?? 0) >= pct;
const byName = (idx: DomainIndex, re: RegExp, kind?: 'run' | 'lift') => idx.domain.items.filter((i) => re.test(i.name) && (!kind || i.kind === kind));

export function buildBadges(idx: DomainIndex): Badge[] {
  const b: Badge[] = [
    { id: 'first', icon: '🎿', name: 'Premières traces', desc: 'Coche ta première piste', test: (s) => [...s.done].some((id) => idx.byId.get(id)?.kind === 'run') },
    { id: 'ten', icon: '🔟', name: 'Dix sur dix', desc: '10 pistes différentes', test: (s) => [...s.done].filter((id) => idx.byId.get(id)?.kind === 'run').length >= 10 },
    { id: 'fifty', icon: '🏔️', name: 'Demi-centurion', desc: '50 pistes différentes', test: (s) => [...s.done].filter((id) => idx.byId.get(id)?.kind === 'run').length >= 50 },
    { id: 'firstblack', icon: '⚫', name: 'Côté obscur', desc: 'Ta première piste noire', test: (s) => s.byLevel.black.done > 0 },
    { id: 'allgreen', icon: '🟢', name: 'Main verte', desc: 'Toutes les vertes des Arcs', test: (s) => s.byLevel.green.done === s.byLevel.green.total },
    { id: 'allblue', icon: '🔵', name: 'Grand bleu', desc: 'Toutes les bleues des Arcs', test: (s) => s.byLevel.blue.done === s.byLevel.blue.total },
    { id: 'allred', icon: '🔴', name: 'Carton rouge', desc: 'Toutes les rouges des Arcs', test: (s) => s.byLevel.red.done === s.byLevel.red.total },
    { id: 'allblack', icon: '🖤', name: 'Black out', desc: 'Toutes les noires des Arcs', test: (s) => s.byLevel.black.done === s.byLevel.black.total },
    { id: 'drop5k', icon: '📉', name: '5 000 m', desc: '5 000 m de dénivelé descendu', test: (s) => s.totalDrop >= 5000 },
    { id: 'drop20k', icon: '🚀', name: '20 000 m', desc: '20 000 m de dénivelé descendu', test: (s) => s.totalDrop >= 20000 },
    { id: 'drop50k', icon: '🌌', name: 'Everest x6', desc: '50 000 m de dénivelé descendu', test: (s) => s.totalDrop >= 50000 },
    { id: 'bigday', icon: '🔥', name: 'Journée de dingue', desc: '25 descentes en une journée', test: (s) => s.days.some((d) => d.runs >= 25) },
    { id: 'tour', icon: '🧭', name: 'Grand tour', desc: 'Les 5 secteurs des Arcs dans la même journée', test: (s) => s.days.some((d) => ['arc1600', 'arc1800', 'arc2000', 'peisey', 'villaroger'].every((r) => d.regions.has(r))) },
    { id: 'arcs50', icon: '🗺️', name: 'Mi-parcours', desc: '50 % du domaine des Arcs', test: (s) => s.arcs.pct >= 50 },
    { id: 'arcs100', icon: '👑', name: 'Maître des Arcs', desc: '100 % du domaine des Arcs', test: (s) => s.arcs.pct >= 100 },
    { id: 'plagne', icon: '🚡', name: 'Passe-frontière', desc: 'Prendre le Vanoise Express', test: (s) => [...s.done].some((id) => /vanoise express/i.test(idx.byId.get(id)?.name ?? '')) },
    { id: 'plagne25', icon: '🎁', name: 'Bonus Plagne', desc: '25 % de La Plagne', test: (s) => s.plagne.pct >= 25 },
  ];
  if (idx.bars.length) {
    const highest = [...idx.bars].sort((a, b) => barZ(idx, b) - barZ(idx, a))[0];
    b.push(
      { id: 'bar1', icon: '🍻', name: 'Santé !', desc: 'Ta première boisson de la tournée', test: (s) => s.tour.done.size >= 1 },
      { id: 'wine1', icon: '🍷', name: 'Vin chaud', desc: 'Ton premier vin chaud', test: (s) => s.tour.kinds.wine >= 1 },
      { id: 'beer1', icon: '🍺', name: 'Mousse', desc: 'Ta première bière', test: (s) => s.tour.kinds.beer >= 1 },
      { id: 'bar10', icon: '🪑', name: 'Pilier de comptoir', desc: '10 lieux différents', test: (s) => s.tour.done.size >= 10 },
      { id: 'barvillages', icon: '🏘️', name: 'Tour des villages', desc: 'Une boisson à Arc 1600, 1800, 1950 et 2000', test: (s) => [...s.tour.villages.values()].every((v) => v.done > 0) },
      { id: 'baralt', icon: '⛰️', name: 'Tournée d\'altitude', desc: `Tous les lieux d\'altitude (${idx.bars.filter((x) => x.cat === 'altitude').length})`, test: (s) => s.tour.cat.altitude.done >= s.tour.cat.altitude.total },
      { id: 'barall', icon: '👑', name: 'Grand Chelem des bars', desc: `Les ${idx.bars.length} lieux des Arcs`, test: (s) => s.tour.done.size >= s.tour.total },
    );
    if (highest) b.push({ id: 'barhigh', icon: '🏔️', name: 'Tout là-haut', desc: `Un verre au ${highest.name}, le lieu le plus haut de la tournée`, test: (s) => s.tour.done.has(highest.id) });
  }
  const aig = byName(idx, /^Aiguille Rouge$/, 'lift');
  if (aig.length) b.push({ id: 'aiguille', icon: '🗻', name: 'Le toit des Arcs', desc: 'Monter à l\'Aiguille Rouge (3 226 m)', test: (s) => aig.some((i) => s.done.has(i.id)) });
  const glacier = idx.itemsByRegion.get('glacier') ?? [];
  if (glacier.length) b.push({ id: 'glacier', icon: '🧊', name: 'Glacier', desc: 'Skier sur le glacier de Bellecôte', test: (s) => glacier.some((i) => i.kind === 'run' && s.done.has(i.id)), secret: true });
  for (const r of idx.domain.regions.filter((r) => r.resort === 'arcs')) {
    b.push({ id: `reg50-${r.id}`, icon: '🥈', name: `${r.name} 50 %`, desc: `La moitié de ${r.name}`, test: regionDone(r.id, 50) });
    b.push({ id: `reg100-${r.id}`, icon: '🥇', name: `${r.name} 100 %`, desc: `Tout ${r.name}, pistes et remontées`, test: regionDone(r.id, 100) });
  }
  return b;
}

// altitude approximative d'un lieu : celle du point de piste le plus proche
const zCache = new Map<string, number>();
export function barZ(idx: DomainIndex, b: { id: string; lng: number; lat: number }): number {
  if (zCache.has(b.id)) return zCache.get(b.id)!;
  let best = Infinity, z = 0;
  for (const it of idx.domain.items) if (it.resort === 'arcs') for (const l of it.lines) for (const c of l) {
    const d = Math.hypot((c[0] - b.lng) * 78000, (c[1] - b.lat) * 111000); if (d < best && c[2] != null) { best = d; z = c[2]; }
  }
  zCache.set(b.id, z); return z;
}

// ---------------- Défis ----------------
export interface Challenge { id: string; icon: string; title: string; desc: string; region?: string; targets?: string[]; bar?: boolean; xp: number; progress: (s: Stats) => { cur: number; max: number } }

export function sectorChallenges(idx: DomainIndex): Challenge[] {
  const out: Challenge[] = [];
  const add = (c: Omit<Challenge, 'progress'>) => out.push({ ...c, progress: (s) => ({ cur: c.targets!.filter((t) => s.done.has(t)).length, max: c.targets!.length }) });
  for (const r of idx.domain.regions) {
    const list = idx.itemsByRegion.get(r.id)!;
    const lifts = list.filter((i) => i.kind === 'lift' && !SMALL_LIFTS.has(i.liftType ?? ''));
    if (lifts.length >= 2) add({ id: `lifts-${r.id}`, icon: '🚠', title: `Les remontées de ${r.name}`, desc: `Prends les ${lifts.length} remontées principales du secteur`, region: r.id, targets: lifts.map((i) => i.id), xp: 60 });
    for (const lvl of ['black', 'red'] as Level[]) {
      const runs = list.filter((i) => i.kind === 'run' && i.level === lvl);
      if (runs.length >= 2) add({ id: `${lvl}-${r.id}`, icon: lvl === 'black' ? '⚫' : '🔴', title: `${lvl === 'black' ? 'Les noires' : 'Les rouges'} de ${r.name}`, desc: `${runs.length} pistes ${lvl === 'black' ? 'noires' : 'rouges'} à dompter`, region: r.id, targets: runs.map((i) => i.id), xp: lvl === 'black' ? 120 : 80 });
    }
    const greens = list.filter((i) => i.kind === 'run' && (i.level === 'green' || i.level === 'blue'));
    if (greens.length >= 4) add({ id: `cruise-${r.id}`, icon: '🌤️', title: `Balade à ${r.name}`, desc: `Toutes les vertes et bleues du secteur (${greens.length})`, region: r.id, targets: greens.map((i) => i.id), xp: 70 });
  }
  // Tournée des bars : un défi par village + l'altitude
  for (const v of VILLAGES) {
    const list = idx.bars.filter((b) => b.village === v);
    if (list.length >= 2) out.push({ id: `bars-${v}`, icon: '🍺', title: `Tournée d'${v}`, desc: `Une bière, un vin chaud (ou un joker ☕) dans les ${list.length} lieux d'${v}`, xp: 40 + list.length * 5, targets: list.map((b) => b.id), bar: true, progress: (s) => ({ cur: list.filter((b) => s.tour.done.has(b.id)).length, max: list.length }) });
  }
  const alt = idx.bars.filter((b) => b.cat === 'altitude');
  if (alt.length) out.push({ id: 'bars-altitude', icon: '⛰️', title: 'Les terrasses d\'altitude', desc: `Les ${alt.length} restaurants et bars au bord des pistes`, xp: 150, targets: alt.map((b) => b.id), bar: true, progress: (s) => ({ cur: alt.filter((b) => s.tour.done.has(b.id)).length, max: alt.length }) });
  return out;
}

// Défi du jour : identique pour tout le groupe (tirage déterministe à partir de la date).
function rng(seed: string) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
export function dailyChallenge(idx: DomainIndex, day: string): Challenge {
  const r = rng('arcs2k26-' + day);
  const arcsLifts = idx.domain.items.filter((i) => i.resort === 'arcs' && i.kind === 'lift' && !SMALL_LIFTS.has(i.liftType ?? '') && !/funiculaire/i.test(i.name));
  const arcsRuns = idx.domain.items.filter((i) => i.resort === 'arcs' && i.kind === 'run' && i.lines.length);
  const today = (s: Stats) => s.days.find((d) => d.day === day);
  const kinds = [
    () => { const l = arcsLifts[Math.floor(r() * arcsLifts.length)]; return { icon: '🎯', title: `Objectif : ${l.liftLabel} ${l.name}`, desc: `Prends ${l.liftLabel?.toLowerCase()} ${l.name} aujourd'hui (${idx.regionById.get(l.region)!.name})`, xp: 50, progress: (s: Stats) => ({ cur: today(s)?.items.includes(l.id) ? 1 : 0, max: 1 }), targets: [l.id] }; },
    () => { const p = arcsRuns[Math.floor(r() * arcsRuns.length)]; return { icon: '📍', title: `Piste mystère : ${p.name}`, desc: `Descends la ${p.name} (${idx.regionById.get(p.region)!.name}) aujourd'hui`, xp: 60, progress: (s: Stats) => ({ cur: today(s)?.items.includes(p.id) ? 1 : 0, max: 1 }), targets: [p.id] }; },
    () => { const n = 3 + Math.floor(r() * 4); return { icon: '✨', title: `${n} pistes inédites`, desc: `Descends ${n} pistes que tu n'avais jamais faites`, xp: 40 + n * 10, progress: (s: Stats) => ({ cur: Math.min(n, (today(s)?.items ?? []).filter((id, k, a) => idx.byId.get(id)?.kind === 'run' && a.indexOf(id) === k).filter((id) => isNewToday(s, id, day)).length), max: n }) }; },
    () => { const m = [2000, 3000, 4000, 5000][Math.floor(r() * 4)]; return { icon: '📉', title: `${m.toLocaleString('fr')} m de dénivelé`, desc: `Cumule ${m.toLocaleString('fr')} m de descente aujourd'hui`, xp: m / 40, progress: (s: Stats) => ({ cur: Math.min(m, today(s)?.drop ?? 0), max: m }) }; },
    () => { const n = 3 + Math.floor(r() * 3); return { icon: '🧭', title: `${n} secteurs`, desc: `Skie dans ${n} secteurs différents aujourd'hui`, xp: 30 + n * 15, progress: (s: Stats) => ({ cur: Math.min(n, today(s)?.regions.size ?? 0), max: n }) }; },
    () => { const lvl: Level = r() < 0.5 ? 'red' : 'black'; const n = lvl === 'black' ? 2 : 4; return { icon: lvl === 'black' ? '⚫' : '🔴', title: `${n} ${lvl === 'black' ? 'noires' : 'rouges'}`, desc: `Descends ${n} pistes ${lvl === 'black' ? 'noires' : 'rouges'} aujourd'hui`, xp: 60, progress: (s: Stats) => ({ cur: Math.min(n, (today(s)?.items ?? []).filter((id) => idx.byId.get(id)?.level === lvl).length), max: n }) }; },
  ];
  // Défis du jour « tournée » (pas de quantité : un lieu = une validation, le joker ☕ compte)
  const alts = idx.bars.filter((b) => b.cat === 'altitude');
  const tday = (s: Stats) => s.tour.days.get(day);
  if (alts.length) kinds.push(
    () => { const b = alts[Math.floor(r() * alts.length)]; return { icon: '🍷', title: `Apéro au ${b.name}`, desc: `Un vin chaud (ou une bière, ou un ☕) au ${b.name} (${b.village}) aujourd'hui`, xp: 60, progress: (s: Stats) => ({ cur: tday(s)?.places.has(b.id) ? 1 : 0, max: 1 }), targets: [b.id], bar: true }; },
    () => ({ icon: '🏔️', title: 'Pause en altitude', desc: '2 terrasses d\'altitude différentes aujourd\'hui', xp: 50, progress: (s: Stats) => ({ cur: Math.min(2, tday(s)?.altitude ?? 0), max: 2 }), bar: true }),
  );
  const c = kinds[Math.floor(r() * kinds.length)]();
  return { id: `daily-${day}`, ...c };
}
function isNewToday(s: Stats, id: string, day: string) {
  // inédite aujourd'hui = jamais cochée un jour précédent
  return !s.days.some((d) => d.day < day && d.items.includes(id));
}
