// Enregistrement automatique : reconnaît, dans la trace GPS, les remontées prises et les
// (portions de) pistes descendues, puis les ajoute au journal.
//
// Principe :
//  - chaque point GPS (précision ≤ 40 m) est rapproché du tronçon le plus proche de chaque piste
//    et remontée (index spatial en grille) ;
//  - la tendance verticale des 30 dernières secondes dit si l'on monte (remontée) ou si l'on
//    descend (piste) ; à plat ou sans altitude, les deux restent possibles ;
//  - une « candidate » accumule les tronçons parcourus d'un élément ; elle est close quand on
//    s'en éloigne plus de 40 s. Elle est retenue si :
//      piste : ≥ 3 tronçons (≈ 75 m) et, si l'altitude est connue, une descente nette (10 m,
//              ou la moitié du dénivelé pour les pistes très plates) ;
//      remontée : ≥ 60 % de sa longueur et, si l'altitude est connue, une montée nette.
import type { DomainIndex, Item } from './data';
import { samplesOf, distM, encodeIdx, fracOf } from './coverage';
import type { TrackPoint } from './store';

export interface Pass { id: string; t: number; p?: string; frac: number }

// z0/z1 : altitude GPS au début / à la fin ; d0/d1 : altitude (tracé) des tronçons rencontrés en premier / en dernier
interface Cand { item: Item; idx: Set<number>; last: number; t0: number; t1: number; z0: number | null; z1: number | null; d0: number; d1: number; hits: number }
const CELL_LAT = 0.0006, CELL_LNG = 0.0009; // ≈ 67 m × 70 m
const MAX_ACC = 40, CLOSE_AFTER = 40_000, GAP_FILL = 6;

export class TrackMatcher {
  private grid = new Map<string, { item: Item; k: number }[]>();
  private cands = new Map<string, Cand>();
  private recent: TrackPoint[] = [];
  constructor(index: DomainIndex, private onPass: (p: Pass) => void) {
    for (const item of index.domain.items) {
      samplesOf(item).forEach((s, k) => {
        const key = `${Math.floor(s.lat / CELL_LAT)}:${Math.floor(s.lng / CELL_LNG)}`;
        let a = this.grid.get(key); if (!a) this.grid.set(key, (a = []));
        a.push({ item, k });
      });
    }
  }

  /** Tendance verticale (m/s) sur les ~30 dernières secondes, null si inconnue. */
  private vspeed(): number | null {
    const a = this.recent.filter((p) => p[2] != null);
    if (a.length < 2) return null;
    const first = a[0], last = a[a.length - 1];
    const dt = (last[3] - first[3]) / 1000;
    return dt >= 12 ? ((last[2]! - first[2]!) / dt) : null;
  }

  push(pt: TrackPoint) {
    const [lng, lat, alt, t, acc] = pt;
    this.closeStale(t);
    if (acc > MAX_ACC) return;
    this.recent.push(pt);
    while (this.recent.length && t - this.recent[0][3] > 30_000) this.recent.shift();
    const vs = this.vspeed();
    const mode = vs == null ? 'flat' : vs > 0.25 ? 'up' : vs < -0.25 ? 'down' : 'flat';
    const tol = 18 + Math.min(acc, 30) * 0.6;

    // tronçon le plus proche par élément
    const best = new Map<string, { item: Item; k: number; d: number }>();
    const ci = Math.floor(lat / CELL_LAT), cj = Math.floor(lng / CELL_LNG);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const e of this.grid.get(`${ci + di}:${cj + dj}`) ?? []) {
        const s = samplesOf(e.item)[e.k];
        const d = distM(lng, lat, s.lng, s.lat);
        if (d > tol) continue;
        const b = best.get(e.item.id);
        if (!b || d < b.d) best.set(e.item.id, { item: e.item, k: e.k, d });
      }
    }
    // une seule piste (la plus proche) et une seule remontée par point
    type M = { item: Item; k: number; d: number };
    let run = null as M | null, lift = null as M | null;
    for (const b of best.values()) {
      if (b.item.kind === 'run') { if (!run || b.d < run.d) run = b; }
      else if (!lift || b.d < lift.d) lift = b;
    }
    if (run && mode !== 'up') this.feed(run, t, alt);
    if (lift && mode !== 'down') this.feed(lift, t, alt);
  }

  private feed(m: { item: Item; k: number }, t: number, alt: number | null) {
    let c = this.cands.get(m.item.id);
    const S = samplesOf(m.item);
    if (!c) { c = { item: m.item, idx: new Set(), last: m.k, t0: t, t1: t, z0: alt, z1: alt, d0: S[m.k].z, d1: S[m.k].z, hits: 0 }; this.cands.set(m.item.id, c); }
    if (Math.abs(m.k - c.last) <= GAP_FILL && S[m.k].line === S[c.last].line) for (let k = Math.min(m.k, c.last); k <= Math.max(m.k, c.last); k++) c.idx.add(k);
    c.idx.add(m.k); c.last = m.k; c.t1 = t; c.hits++;
    if (Number.isFinite(S[m.k].z)) { if (!Number.isFinite(c.d0)) c.d0 = S[m.k].z; c.d1 = S[m.k].z; }
    if (alt != null) { if (c.z0 == null) c.z0 = alt; c.z1 = alt; }
  }

  // Sans altitude, on ne sait pas si l'on monte ou si l'on descend : une piste qui passe sous une
  // remontée serait comptée pendant la montée. Ces pistes attendent donc la clôture des remontées
  // en cours, et sont écartées si elles ont été parcourues pendant une montée reconnue.
  private lifts: [number, number][] = [];
  private pending: { c: Cand; pass: Pass }[] = [];
  private closeStale(now: number) {
    const closing = [...this.cands].filter(([, c]) => now - c.t1 > CLOSE_AFTER);
    // remontées d'abord, pour que leurs créneaux soient connus avant de juger les pistes
    closing.sort((a, b) => (a[1].item.kind === 'lift' ? 0 : 1) - (b[1].item.kind === 'lift' ? 0 : 1));
    for (const [id, c] of closing) { this.cands.delete(id); this.close(c); }
    this.releasePending(false);
  }
  private releasePending(all: boolean) {
    const liftOpen = [...this.cands.values()].some((c) => c.item.kind === 'lift');
    const keep: typeof this.pending = [];
    for (const q of this.pending) {
      const overlapsOpenLift = [...this.cands.values()].some((c) => c.item.kind === 'lift' && c.t0 <= q.c.t1 && c.t1 >= q.c.t0);
      if (!all && liftOpen && overlapsOpenLift) { keep.push(q); continue; }
      const dur = Math.max(1, q.c.t1 - q.c.t0);
      const during = this.lifts.reduce((a, [l0, l1]) => a + Math.max(0, Math.min(l1, q.c.t1) - Math.max(l0, q.c.t0)), 0);
      if (during / dur < 0.5) this.onPass(q.pass);
    }
    this.pending = keep;
  }
  /** Clôt toutes les candidates (arrêt de l'enregistrement). */
  flush() {
    const all = [...this.cands.values()].sort((a, b) => (a.item.kind === 'lift' ? 0 : 1) - (b.item.kind === 'lift' ? 0 : 1));
    this.cands.clear(); for (const c of all) this.close(c);
    this.releasePending(true);
  }

  private close(c: Cand) {
    const n = samplesOf(c.item).length; if (!n) return;
    const frac = c.item.kind === 'run' ? fracOf(c.item, c.idx) : c.idx.size / n;
    // sens du déplacement : altitude GPS si connue, sinon altitude des tronçons du tracé parcourus
    const dz = c.z0 != null && c.z1 != null ? c.z1 - c.z0 : Number.isFinite(c.d0) && Number.isFinite(c.d1) ? c.d1 - c.d0 : null;
    const gpsAlt = c.z0 != null && c.z1 != null;
    if (c.item.kind === 'lift') {
      const rise = c.item.top != null && c.item.bottom != null ? c.item.top - c.item.bottom : 100;
      if (frac >= 0.6 && (dz == null || dz >= Math.min(30, rise * 0.4))) { this.lifts.push([c.t0, c.t1]); this.onPass({ id: c.item.id, t: c.t0, frac: 1 }); }
      return;
    }
    if (c.hits < 3 || c.idx.size < 3) return;
    // descente nette exigée : 10 m, ou la moitié du dénivelé des pistes très plates
    const drop = c.item.top != null && c.item.bottom != null ? c.item.top - c.item.bottom : 20;
    if (dz != null && dz > -Math.min(10, drop * 0.5)) return;
    const pass: Pass = { id: c.item.id, t: c.t0, frac, ...(frac >= 0.9 ? {} : { p: encodeIdx(c.idx) }) };
    if (!gpsAlt) this.pending.push({ c, pass }); else this.onPass(pass);
  }
}
