// Portions de pistes : chaque piste est découpée en tronçons d'environ 25 m (« échantillons »).
// Une descente enregistrée peut ne couvrir qu'une partie des tronçons. Une piste compte comme
// « faite » dès que COMPLETE (80 %) de ses tronçons ont été couverts, toutes descentes confondues.
import type { DomainIndex, Item } from './data';

export const SAMPLE_STEP = 25; // m
export const COMPLETE = 0.8;

export interface Sample { lng: number; lat: number; z: number; line: number } // z = NaN si altitude inconnue
const cache = new WeakMap<Item, Sample[]>();
const R = 6371000;
export function distM(aLng: number, aLat: number, bLng: number, bLat: number) {
  const x = ((bLng - aLng) * Math.PI / 180) * Math.cos(((aLat + bLat) / 2) * Math.PI / 180);
  const y = ((bLat - aLat) * Math.PI / 180);
  return Math.sqrt(x * x + y * y) * R;
}

/** Tronçons d'un élément (rééchantillonnage régulier de chaque tracé). Vide si pas de tracé. */
export function samplesOf(item: Item): Sample[] {
  let s = cache.get(item);
  if (s) return s;
  s = [];
  item.lines.forEach((line, li) => {
    if (line.length < 2) return;
    let carry = 0;
    s!.push({ lng: line[0][0], lat: line[0][1], z: line[0][2] ?? NaN, line: li });
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1], b = line[k];
      const d = distM(a[0], a[1], b[0], b[1]);
      let pos = SAMPLE_STEP - carry;
      while (pos <= d) {
        const f = pos / d;
        s!.push({ lng: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, z: (a[2] ?? NaN) + ((b[2] ?? NaN) - (a[2] ?? NaN)) * f, line: li });
        pos += SAMPLE_STEP;
      }
      carry = (carry + d) % SAMPLE_STEP;
    }
    const last = line[line.length - 1];
    const prev = s![s!.length - 1];
    if (distM(prev.lng, prev.lat, last[0], last[1]) > SAMPLE_STEP / 3) s!.push({ lng: last[0], lat: last[1], z: last[2] ?? NaN, line: li });
  });
  cache.set(item, s);
  return s;
}

// ---- encodage compact d'un ensemble d'indices : "0-12,30-41"
export function encodeIdx(idx: Iterable<number>): string {
  const a = [...new Set(idx)].sort((x, y) => x - y);
  const out: string[] = [];
  for (let i = 0; i < a.length; ) {
    let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(a[i] === a[j] ? `${a[i]}` : `${a[i]}-${a[j]}`);
    i = j + 1;
  }
  return out.join(',');
}
export function decodeIdx(s: string, n: number): number[] {
  const out: number[] = [];
  for (const part of s.split(',')) {
    if (!part) continue;
    const [a, b] = part.split('-').map(Number);
    for (let k = a; k <= (b ?? a) && k < n; k++) if (k >= 0) out.push(k);
  }
  return out;
}

/** Fraction de la piste couverte par une entrée du journal (1 si entrée « entière »). */
export function entryIndices(item: Item, p: string | undefined): number[] | null {
  const n = samplesOf(item).length;
  if (!p || !n) return null; // entière
  return decodeIdx(p, n);
}

/** Portions prédéfinies pour la saisie manuelle : tiers haut / milieu / bas selon l'altitude. */
export type Third = 'haut' | 'milieu' | 'bas';
export function thirdIndices(item: Item, third: Third): number[] {
  const s = samplesOf(item);
  // du plus haut au plus bas (ordre du tracé si l'altitude est inconnue)
  const order = s.map((x, i) => ({ i, z: Number.isFinite(x.z) ? x.z : -i })).sort((a, b) => b.z - a.z || a.i - b.i);
  const n = order.length, k = third === 'haut' ? 0 : third === 'milieu' ? 1 : 2;
  return order.slice(Math.floor((k * n) / 3), Math.floor(((k + 1) * n) / 3)).map((o) => o.i);
}

// Mesure de la part faite : la plupart des pistes ont plusieurs branches dans les tracés (×1,35
// en médiane par rapport à la longueur officielle). On mesure donc la part du DÉNIVELÉ couverte :
// chaque tronçon couvre l'intervalle d'altitude qui va jusqu'à mi-chemin de ses voisins ; la part
// faite = longueur de l'union des intervalles parcourus / celle de tous les tronçons. Une descente
// complète par n'importe quelle branche couvre ainsi ~100 %. Pour les pistes presque plates
// (< 40 m de dénivelé), on utilise la longueur parcourue rapportée à la longueur officielle.
interface Bands { iv: [number, number][]; total: number; flat: boolean; refLen: number }
const bandCache = new WeakMap<Item, Bands>();
function unionLen(iv: [number, number][]): number {
  const a = iv.slice().sort((x, y) => x[0] - y[0]); let tot = 0, cs = -Infinity, ce = -Infinity;
  for (const [s0, e0] of a) { if (s0 > ce) { if (ce > cs) tot += ce - cs; cs = s0; ce = e0; } else if (e0 > ce) ce = e0; }
  if (ce > cs) tot += ce - cs; return tot;
}
function bandsOf(item: Item): Bands {
  let b = bandCache.get(item); if (b) return b;
  const s = samplesOf(item);
  const zs = s.map((x) => x.z).filter(Number.isFinite); const lo = Math.min(...zs), hi = Math.max(...zs);
  const iv = s.map((x, k): [number, number] => {
    if (!Number.isFinite(x.z)) return [0, 0]; // altitude inconnue : ne compte pas dans le dénivelé
    let a = x.z - 1, c = x.z + 1;
    for (const j of [k - 1, k + 1]) { const n = s[j]; if (!n || n.line !== x.line || !Number.isFinite(n.z)) continue; const mid = (x.z + n.z) / 2; a = Math.min(a, mid); c = Math.max(c, mid); }
    return [a, c];
  });
  b = { iv, total: unionLen(iv), flat: !(hi - lo >= 40), refLen: item.length ?? s.length * SAMPLE_STEP };
  bandCache.set(item, b); return b;
}
/** Part (0 → 1) d'une piste couverte par un ensemble de tronçons. */
export function fracOf(item: Item, idx: Iterable<number>): number {
  const s = samplesOf(item); if (!s.length) return 1;
  const b = bandsOf(item); const ks = [...new Set(idx)];
  if (b.flat) return Math.min(1, (ks.length * SAMPLE_STEP) / Math.max(b.refLen, SAMPLE_STEP));
  return Math.min(1, unionLen(ks.map((k) => b.iv[k])) / b.total);
}

export interface Coverage { covered: Uint8Array | null; frac: number; complete: boolean }
/** Couverture cumulée d'une piste à partir des entrées du journal (dans l'ordre). */
export class CoverageTracker {
  private map = new Map<string, Coverage>();
  constructor(private index: DomainIndex) {}
  get(id: string): Coverage | undefined { return this.map.get(id); }
  entries() { return this.map.entries(); }
  /** Applique une entrée ; renvoie la fraction de l'entrée et la couverture avant/après. */
  add(id: string, p?: string): { entryFrac: number; before: number; after: number } {
    const it = this.index.byId.get(id)!;
    const prev = this.map.get(id) ?? { covered: null, frac: 0, complete: false };
    const n = samplesOf(it).length;
    const idx = it.kind === 'run' ? entryIndices(it, p) : null;
    if (!idx || !n) {
      this.map.set(id, { covered: null, frac: 1, complete: true });
      return { entryFrac: 1, before: prev.frac, after: 1 };
    }
    const entryFrac = fracOf(it, idx);
    if (prev.frac >= 1 && !prev.covered) return { entryFrac, before: 1, after: 1 };
    const cov = prev.covered ? prev.covered.slice() : new Uint8Array(n);
    for (const k of idx) cov[k] = 1;
    const all: number[] = []; cov.forEach((v, k) => v && all.push(k));
    const frac = fracOf(it, all);
    this.map.set(id, { covered: cov, frac, complete: frac >= COMPLETE });
    return { entryFrac, before: prev.frac, after: frac };
  }
}

/** Crédit de progression d'une couverture : 0 → 1 (1 atteint à COMPLETE). */
export const credit = (frac: number) => Math.min(1, frac / COMPLETE);

/** Morceaux de tracé couverts (pour dessiner les portions faites sur la carte). */
export function coveredPieces(item: Item, cov: Uint8Array): [number, number][][] {
  const s = samplesOf(item); const out: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (let k = 0; k < s.length; k++) {
    const ok = cov[k] && (cur.length === 0 || s[k - 1]?.line === s[k].line);
    if (ok) cur.push([s[k].lng, s[k].lat]);
    else { if (cur.length > 1) out.push(cur); cur = cov[k] ? [[s[k].lng, s[k].lat]] : []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
