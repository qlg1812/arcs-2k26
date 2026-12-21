// Calcul d'itinéraires A -> B sur le graphe du domaine (Dijkstra), filtré par couleurs autorisées.
import type { DomainIndex, Graph, Level } from './data';

export interface RouteStep { ref: string; kind: 'run' | 'lift' | 'connector'; name: string; level: Level | null; seconds: number; meters: number; drop: number; label: string }
export interface Route { steps: RouteStep[]; seconds: number; meters: number; drop: number; coords: [number, number][]; nodes: number[] }

export class Router {
  private adj: number[][] = []; // indices d'arêtes sortantes
  private grid = new Map<string, number[]>();
  constructor(private g: Graph, private idx: DomainIndex) {
    g.nodes.forEach(() => this.adj.push([]));
    g.edges.forEach((e, k) => this.adj[e[0]].push(k));
    g.nodes.forEach((n, i) => { const key = this.cell(n[0], n[1]); if (!this.grid.has(key)) this.grid.set(key, []); this.grid.get(key)!.push(i); });
  }
  private cell(lng: number, lat: number) { return `${Math.floor(lng * 200)},${Math.floor(lat * 200)}`; }
  private refLevel(ref: string | null): Level | null {
    if (!ref) return null;
    const it = this.idx.byId.get(ref); if (it) return it.level;
    return this.idx.connectorById.get(ref)?.level ?? null;
  }
  /** Nœud du graphe le plus proche d'un point (optionnellement restreint à un élément). */
  nearestNode(lng: number, lat: number, opts: { ref?: string; maxMeters?: number; preferRun?: boolean } = {}): { node: number; meters: number } | null {
    let best = -1, bd = Infinity;
    const scan = (ids: Iterable<number>) => { for (const i of ids) { const n = this.g.nodes[i]; if (opts.ref && this.nodeRef(i) !== opts.ref) continue; const d = meters(lng, lat, n[0], n[1]); if (d < bd) { bd = d; best = i; } } };
    if (opts.ref) scan(this.nodesOf(opts.ref));
    else { const cx = Math.floor(lng * 200), cy = Math.floor(lat * 200); for (let r = 1; r <= 6 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) scan(this.grid.get(`${cx + dx},${cy + dy}`) ?? []); }
    if (best < 0 || (opts.maxMeters && bd > opts.maxMeters)) return null;
    return { node: best, meters: bd };
  }
  private nodeRefCache: (string | null)[] | null = null;
  nodeRef(i: number): string | null {
    if (!this.nodeRefCache) {
      this.nodeRefCache = new Array(this.g.nodes.length).fill(null);
      for (const e of this.g.edges) if (e[3]) { this.nodeRefCache[e[0]] = e[3]; this.nodeRefCache[e[1]] = e[3]; }
    }
    return this.nodeRefCache[i];
  }
  nodesOf(ref: string): number[] { const out: number[] = []; for (const e of this.g.edges) if (e[3] === ref) out.push(e[0], e[1]); return [...new Set(out)]; }
  /** Point d'entrée d'un élément : départ d'une remontée, haut d'une piste. */
  entryOf(ref: string): number | null {
    const es = this.g.edges.filter((e) => e[3] === ref); if (!es.length) return null;
    const tos = new Set(es.map((e) => e[1]));
    const starts = es.map((e) => e[0]).filter((n) => !tos.has(n));
    const pick = starts.length ? starts : [es[0][0]];
    return pick.reduce((a, b) => ((this.g.nodes[a][2] ?? 0) >= (this.g.nodes[b][2] ?? 0) === (this.idx.byId.get(ref)?.kind === 'run') ? a : b));
  }

  route(from: number, toRef: string | number, allowed: Set<Level>, closed: Set<string>): Route | null {
    const N = this.g.nodes.length;
    const targets = new Set<number>(typeof toRef === 'number' ? [toRef] : this.nodesOf(toRef));
    if (typeof toRef === 'string' && this.idx.byId.get(toRef)?.kind === 'lift') { const e = this.entryOf(toRef); targets.clear(); if (e != null) targets.add(e); }
    const dist = new Float64Array(N).fill(Infinity); const prev = new Int32Array(N).fill(-1);
    dist[from] = 0; const heap = new MinHeap(); heap.push(0, from);
    let reached = -1;
    while (heap.size) {
      const [d, u] = heap.pop()!;
      if (d > dist[u]) continue;
      if (targets.has(u)) { reached = u; break; }
      for (const k of this.adj[u]) {
        const e = this.g.edges[k]; const ref = e[3];
        if (ref) {
          if (closed.has(ref)) continue;
          const lvl = this.refLevel(ref); if (lvl && !allowed.has(lvl)) continue;
        }
        const nd = d + e[2];
        if (nd < dist[e[1]]) { dist[e[1]] = nd; prev[e[1]] = k; heap.push(nd, e[1]); }
      }
    }
    if (reached < 0) return null;
    const edgeIdx: number[] = []; for (let v = reached; prev[v] >= 0; v = this.g.edges[prev[v]][0]) edgeIdx.push(prev[v]);
    edgeIdx.reverse();
    const steps: RouteStep[] = []; const coords: [number, number][] = []; const nodes: number[] = [from];
    let seconds = 0, metersTot = 0, drop = 0;
    const startN = this.g.nodes[from]; coords.push([startN[0], startN[1]]);
    for (const k of edgeIdx) {
      const e = this.g.edges[k]; seconds += e[2]; metersTot += e[4]; drop += e[5];
      const n = this.g.nodes[e[1]]; coords.push([n[0], n[1]]); nodes.push(e[1]);
      if (!e[3]) continue; // transfert à pied : fusionné dans l'étape suivante
      const last = steps[steps.length - 1];
      if (last && last.ref === e[3]) { last.seconds += e[2]; last.meters += e[4]; last.drop += e[5]; continue; }
      const it = this.idx.byId.get(e[3]); const c = it ? null : this.idx.connectorById.get(e[3]);
      steps.push({
        ref: e[3], kind: it ? it.kind : 'connector', name: it?.name ?? c?.name ?? 'Liaison', level: it?.level ?? c?.level ?? null,
        seconds: e[2], meters: e[4], drop: e[5], label: it ? (it.kind === 'lift' ? it.liftLabel ?? 'Remontée' : 'Piste') : 'Liaison',
      });
    }
    // Fusionne les liaisons courtes consécutives
    const merged = steps.filter((s, i) => !(s.kind === 'connector' && s.meters < 60 && i > 0 && i < steps.length - 1));
    return { steps: merged, seconds, meters: metersTot, drop, coords, nodes };
  }
}

export function meters(lng1: number, lat1: number, lng2: number, lat2: number) {
  const x = ((lng2 - lng1) * Math.PI) / 180 * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const y = ((lat2 - lat1) * Math.PI) / 180;
  return Math.sqrt(x * x + y * y) * 6371008.8;
}

class MinHeap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) { this.k.push(key); this.v.push(val); let i = this.k.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= this.k[i]) break; this.swap(i, p); i = p; } }
  pop(): [number, number] | undefined {
    if (!this.k.length) return undefined;
    const top: [number, number] = [this.k[0], this.v[0]]; const lk = this.k.pop()!, lv = this.v.pop()!;
    if (this.k.length) { this.k[0] = lk; this.v[0] = lv; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < this.k.length && this.k[l] < this.k[m]) m = l; if (r < this.k.length && this.k[r] < this.k[m]) m = r; if (m === i) break; this.swap(i, m); i = m; } }
    return top;
  }
  private swap(a: number, b: number) { [this.k[a], this.k[b]] = [this.k[b], this.k[a]]; [this.v[a], this.v[b]] = [this.v[b], this.v[a]]; }
}
