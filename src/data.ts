// Chargement et indexation des données du domaine (générées par scripts/build-domain.mjs).
export type Level = 'green' | 'blue' | 'red' | 'black';
export type Coord = [number, number, number | null];

export interface Item {
  id: string;
  oid: number[]; // identifiants du plan officiel (état d'ouverture en direct)
  kind: 'run' | 'lift';
  name: string;
  region: string;
  resort: 'arcs' | 'plagne';
  level: Level | null;
  liftType: string | null;
  liftLabel: string | null;
  top: number | null;
  bottom: number | null;
  length: number | null;
  source: string;
  lines: Coord[][];
}
export interface Region {
  id: string;
  name: string;
  resort: 'arcs' | 'plagne';
  color: string;
  hull: [number, number][] | null;
  center: [number, number] | null;
}
export interface Connector { id: string; name: string; level: Level; lines: Coord[][] }
export interface Domain {
  meta: { generated: string; sources: Record<string, string>; home: { name: string; note: string }; liveStatus: { url: string } };
  regions: Region[];
  items: Item[];
  connectors: Connector[];
}
// edges : [from, to, secondes, ref élément | null, mètres, dénivelé négatif]
export interface Graph { nodes: Coord[]; edges: [number, number, number, string | null, number, number][] }

export const LEVEL_COLORS: Record<Level, string> = { green: '#1f9d4c', blue: '#1e6fd9', red: '#e02424', black: '#111827' };
export const LEVEL_NAMES: Record<Level, string> = { green: 'Verte', blue: 'Bleue', red: 'Rouge', black: 'Noire' };
export const LEVELS: Level[] = ['green', 'blue', 'red', 'black'];

// Tournée des bars : points de vente officiels (lesarcs.com), cf. scripts/build-bars.mjs
export interface BarPlace { id: string; name: string; village: string; cat: 'altitude' | 'station'; lng: number; lat: number; url: string; bar: boolean }
export const VILLAGES = ['Arc 1600', 'Arc 1800', 'Arc 1950', 'Arc 2000'];

export interface DomainIndex {
  domain: Domain;
  bars: BarPlace[];
  barById: Map<string, BarPlace>;
  byId: Map<string, Item>;
  regionById: Map<string, Region>;
  itemsByRegion: Map<string, Item[]>;
  connectorById: Map<string, Connector>;
}

export function indexDomain(domain: Domain, bars: BarPlace[] = []): DomainIndex {
  const byId = new Map(domain.items.map((i) => [i.id, i]));
  const regionById = new Map(domain.regions.map((r) => [r.id, r]));
  const itemsByRegion = new Map<string, Item[]>();
  for (const r of domain.regions) itemsByRegion.set(r.id, []);
  for (const i of domain.items) itemsByRegion.get(i.region)!.push(i);
  for (const list of itemsByRegion.values()) list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'lift' ? -1 : 1) || levelRank(a) - levelRank(b) || a.name.localeCompare(b.name, 'fr'));
  const connectorById = new Map(domain.connectors.map((c) => [c.id, c]));
  return { domain, byId, regionById, itemsByRegion, connectorById, bars, barById: new Map(bars.map((b) => [b.id, b])) };
}
export const levelRank = (i: { level: Level | null }) => (i.level ? LEVELS.indexOf(i.level) : -1);

export async function loadData(): Promise<{ index: DomainIndex; graph: Graph }> {
  const base = import.meta.env.BASE_URL;
  const [d, g, b] = await Promise.all([
    fetch(`${base}data/domain.json`).then((r) => r.json()), fetch(`${base}data/graph.json`).then((r) => r.json()),
    fetch(`${base}data/bars.json`).then((r) => r.json()).catch(() => ({ places: [] })),
  ]);
  return { index: indexDomain(d, b.places ?? []), graph: g };
}
