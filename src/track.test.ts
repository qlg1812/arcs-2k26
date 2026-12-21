import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { indexDomain, type Item } from './data';
import { TrackMatcher, type Pass } from './track';
import { samplesOf, CoverageTracker, thirdIndices, encodeIdx } from './coverage';
import type { TrackPoint } from './store';

const idx = indexDomain(JSON.parse(readFileSync('public/data/domain.json', 'utf8')));
const find = (name: string, kind: 'run' | 'lift') => idx.domain.items.find((i) => i.name === name && i.kind === kind && i.lines.length)!;
// bruit déterministe
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);

/** Trace simulée le long d'un élément (de `from` à `to` en fraction des tronçons), un point toutes les `dt` s. */
function ride(item: Item, t0: number, opts: { from?: number; to?: number; speed: number; dt?: number; noise?: number; alt?: boolean; reverse?: boolean }): TrackPoint[] {
  let s = samplesOf(item).slice();
  // pistes : de haut en bas ; remontées : de bas en haut
  const downhill = s[0].z >= s[s.length - 1].z;
  if ((item.kind === 'run') !== downhill) s = s.reverse();
  const a = Math.floor((opts.from ?? 0) * (s.length - 1)), b = Math.floor((opts.to ?? 1) * (s.length - 1));
  const pts: TrackPoint[] = []; const dt = opts.dt ?? 4, step = Math.max(1, Math.round((opts.speed * dt) / 25));
  let t = t0;
  for (let k = a; k <= b; k += step) {
    const p = s[k], n = (opts.noise ?? 8) / 111000;
    pts.push([p.lng + rnd() * n * 1.4, p.lat + rnd() * n, opts.alt === false ? null : p.z + rnd() * 4, t, 8]);
    t += dt * 1000;
  }
  return pts;
}
function run(pts: TrackPoint[]) {
  const out: Pass[] = []; const m = new TrackMatcher(idx, (p) => out.push(p));
  pts.forEach((p) => m.push(p)); m.flush(); return out;
}
const names = (ps: Pass[]) => ps.map((p) => `${idx.byId.get(p.id)!.name}${p.p ? ` (${Math.round(p.frac * 100)}%)` : ''}`);

describe('enregistrement automatique par la trace GPS', () => {
  it('montée en Transarc 1 puis descente complète d\'une piste', () => {
    const lift = find('Transarc 1', 'lift');
    const up = ride(lift, 0, { speed: 5 });
    const pist = find('Carreley', 'run');
    const down = ride(pist, up[up.length - 1][3] + 60_000, { speed: 10 });
    const ps = run([...up, ...down]);
    const n = names(ps);
    expect(n).toContain('Transarc 1');
    expect(ps.find((p) => p.id === pist.id)?.p).toBeUndefined(); // entière
    // pas de piste « fantôme » pendant la montée
    const during = ps.filter((p) => idx.byId.get(p.id)!.kind === 'run' && p.t < up[up.length - 1][3]);
    expect(during.map((p) => idx.byId.get(p.id)!.name)).toEqual([]);
  });
  it('demi-piste : portion enregistrée, pas la piste entière', () => {
    const pist = find('Carreley', 'run');
    const ps = run(ride(pist, 0, { from: 0, to: 0.5, speed: 10 })).filter((p) => p.id === pist.id);
    expect(ps.length).toBe(1);
    expect(ps[0].p).toBeDefined();
    expect(ps[0].frac).toBeGreaterThan(0.35); expect(ps[0].frac).toBeLessThan(0.65);
  });
  it('sans altitude GPS : la piste est quand même reconnue', () => {
    const pist = find('Carreley', 'run');
    expect(run(ride(pist, 0, { speed: 10, alt: false })).some((p) => p.id === pist.id)).toBe(true);
  });
  it('trace trop imprécise (> 40 m) ignorée', () => {
    const pist = find('Carreley', 'run');
    expect(run(ride(pist, 0, { speed: 10 }).map((p) => [p[0], p[1], p[2], p[3], 80] as TrackPoint))).toEqual([]);
  });
});

describe('portions de pistes', () => {
  it('trois tiers = piste complète, un tiers = 1/3 du crédit', () => {
    const pist = find('Carreley', 'run');
    const c = new CoverageTracker(idx);
    const r1 = c.add(pist.id, encodeIdx(thirdIndices(pist, 'haut')));
    expect(r1.after).toBeGreaterThan(0.28); expect(c.get(pist.id)!.complete).toBe(false);
    c.add(pist.id, encodeIdx(thirdIndices(pist, 'milieu')));
    expect(c.get(pist.id)!.complete).toBe(false);
    c.add(pist.id, encodeIdx(thirdIndices(pist, 'bas')));
    expect(c.get(pist.id)!.complete).toBe(true);
  });
});

// Balayage de tout le domaine des Arcs : un « skieur » simulé enchaîne les tracés d'une piste du
// haut vers le bas (bruit GPS ±5 m), et un « passager » monte chaque remontée.
import { distM, fracOf } from './coverage';
function skierPath(it: Item): number[] {
  const S = samplesOf(it); const lines = new Map<number, number[]>();
  S.forEach((s, k) => { if (Number.isFinite(s.z)) (lines.get(s.line) ?? lines.set(s.line, []).get(s.line)!).push(k); });
  const segs = [...lines.values()].map((ks) => (S[ks[0]].z >= S[ks[ks.length - 1]].z ? ks : ks.slice().reverse()));
  if (!segs.length) return [];
  const used = new Set<number>(); const out: number[] = [];
  let cur = segs.reduce((b, s, i) => (S[s[0]].z > S[segs[b][0]].z ? i : b), 0);
  while (cur >= 0) {
    used.add(cur); out.push(...segs[cur]);
    const end = S[segs[cur][segs[cur].length - 1]]; let nxt = -1, bd = 120;
    segs.forEach((s, i) => { if (used.has(i)) return; for (let j = 0; j < s.length - 1; j++) { const p = S[s[j]]; const d = distM(end.lng, end.lat, p.lng, p.lat); if (d < bd && p.z <= end.z + 5) { bd = d; nxt = i; segs[i] = s.slice(j); break; } } });
    cur = nxt;
  }
  return out;
}
describe.each([true, false])('balayage du domaine (altitude GPS : %s)', (alt) => {
  it('pistes : descente reconnue à la hauteur de ce qui a été parcouru, sans fausse détection', () => {
    const runs = idx.domain.items.filter((i) => i.kind === 'run' && i.resort === 'arcs' && i.lines.length);
    let good = 0, tested = 0, extras = 0;
    for (const it of runs) {
      const path = skierPath(it); if (!path.length) continue; tested++;
      const S = samplesOf(it); const pts: TrackPoint[] = []; let t = 0;
      for (let q = 0; q < path.length; q += 2) { const c = S[path[q]]; pts.push([c.lng + rnd() * 0.00013, c.lat + rnd() * 0.00009, alt ? c.z + rnd() * 6 : null, t, 10]); t += 4000; }
      const out = run(pts);
      const f = Math.max(0, ...out.filter((p) => p.id === it.id).map((p) => p.frac));
      if (f >= Math.min(0.8, fracOf(it, path) - 0.1)) good++;
      if (out.some((p) => p.id !== it.id && idx.byId.get(p.id)!.kind === 'run' && p.frac >= 0.3)) extras++;
    }
    expect(good / tested).toBeGreaterThan(0.9);
    expect(extras).toBeLessThanOrEqual(1);
  });
  it('remontées : reconnues, aucune piste fantôme pendant la montée', () => {
    const lifts = idx.domain.items.filter((i) => i.kind === 'lift' && i.resort === 'arcs' && i.lines.length);
    let ok = 0, ghosts = 0;
    for (const it of lifts) {
      const S = samplesOf(it).slice(); if (S[0].z > S[S.length - 1].z) S.reverse();
      const out = run(S.map((c, k) => [c.lng + rnd() * 0.00013, c.lat + rnd() * 0.00009, alt && Number.isFinite(c.z) ? c.z + rnd() * 6 : null, k * 6000, 10] as TrackPoint));
      if (out.some((p) => p.id === it.id)) ok++;
      if (out.some((p) => idx.byId.get(p.id)!.kind === 'run' && p.frac >= 0.2)) ghosts++;
    }
    expect(ok).toBeGreaterThanOrEqual(lifts.length - 2);
    expect(ghosts).toBe(0);
  });
});
