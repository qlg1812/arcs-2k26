// Carte du domaine : MapLibre, relief en ligne (mis en cache), pistes « à remplir ».
import { useEffect, useRef } from 'preact/hooks';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(workerUrl);
import type { DomainIndex } from './data';
import { LEVEL_COLORS } from './data';
import { doneSet, closedSet, selectedId, focusRegion, coverage, state, type Theme } from './store';
import { coveredPieces } from './coverage';
import type { Route } from './routing';

export interface MapApi { map: MLMap; flyTo: (lng: number, lat: number, zoom?: number) => void; home: () => void; fitItem: (id: string) => void; fitRoute: (r: Route) => void }

interface Props {
  index: DomainIndex;
  theme: Theme;
  route: Route | null;
  me: { lng: number; lat: number; acc: number } | null;
  pick: ((lng: number, lat: number, id: string | null) => void) | null; // mode sélection (itinéraire)
  onReady: (api: MapApi) => void;
  plagneUnlocked: boolean;
  friendsDone?: Set<string>;
  liveStatus?: Map<string, string>;
}

const base = import.meta.env.BASE_URL;
const levelColorExpr: any = ['match', ['get', 'level'], 'green', LEVEL_COLORS.green, 'blue', LEVEL_COLORS.blue, 'red', LEVEL_COLORS.red, 'black', LEVEL_COLORS.black, '#ffd166'];

function itemsGeoJSON(index: DomainIndex, done: Set<string>, closed: Set<string>, plagneUnlocked: boolean, friends?: Set<string>, liveSt?: Map<string, string>) {
  return {
    type: 'FeatureCollection' as const,
    features: index.domain.items.filter((i) => i.lines.length).map((i) => ({
      type: 'Feature' as const,
      id: hashId(i.id),
      properties: { id: i.id, kind: i.kind, level: i.level ?? 'lift', name: i.name, done: done.has(i.id), closed: closed.has(i.id) || liveSt?.get(i.id) === 'closed' || liveSt?.get(i.id) === 'off', open: liveSt?.get(i.id) === 'open', locked: i.resort === 'plagne' && !plagneUnlocked, gate: /vanoise express/i.test(i.name), friend: !!friends?.has(i.id) && !done.has(i.id) },
      geometry: { type: 'MultiLineString' as const, coordinates: i.lines.map((l) => l.map((c) => [c[0], c[1]])) },
    })),
  };
}
function barsGeoJSON(index: DomainIndex) {
  const done = new Set((state.value.drinks ?? []).map((d) => d.id));
  return { type: 'FeatureCollection' as const, features: index.bars.map((b) => ({ type: 'Feature' as const, properties: { id: b.id, name: b.name, cat: b.cat, done: done.has(b.id) }, geometry: { type: 'Point' as const, coordinates: [b.lng, b.lat] } })) };
}
// Pastille 🍺 dessinée en canvas (les polices de la carte n'ont pas d'emoji)
function barIcon(done: boolean, alt: boolean) {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, Math.PI * 2);
  g.fillStyle = done ? '#f5b301' : '#ffffff'; g.fill(); g.lineWidth = 5; g.strokeStyle = alt ? '#7c2d12' : '#92400e'; g.stroke();
  g.font = `${S * 0.5}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (!done) g.globalAlpha = 0.75; g.fillText(alt ? '🍷' : '🍺', S / 2, S / 2 + 3);
  return g.getImageData(0, 0, S, S);
}
function regionsGeoJSON(index: DomainIndex) {
  return {
    type: 'FeatureCollection' as const,
    features: index.domain.regions.filter((r) => r.hull).map((r) => ({ type: 'Feature' as const, properties: { id: r.id, name: r.name, color: r.color, resort: r.resort }, geometry: { type: 'Polygon' as const, coordinates: [r.hull!] } })),
  };
}
// Centre de départ : la télécabine Transarc 1 (remontée de base du groupe, Arc 1800).
export const HOME_LIFT = 'Transarc 1';
export const HOME_ZOOM = 14.2;
// Orientation « plan des pistes » : vue depuis la vallée de l'Isère, Arc 1800 en bas, Arc 2000 en haut à gauche,
// comme sur le plan officiel des Arcs (et la capture fournie par le groupe).
export const HOME_BEARING = 110;
export function homeCenter(index: DomainIndex): [number, number] {
  const t = index.domain.items.find((i) => i.kind === 'lift' && i.name === HOME_LIFT);
  const pts = t?.lines.flat() ?? [];
  if (!pts.length) return [6.7792, 45.5714];
  // gare de départ (point le plus bas) et d'arrivée : on centre entre les deux, côté départ,
  // pour voir le front de neige (jardin d'enfants) ET toute la télécabine.
  const ends = [pts[0], pts[pts.length - 1]].sort((p, q) => (p[2] ?? 0) - (q[2] ?? 0));
  const [a, b] = ends;
  return [a[0] * 0.78 + b[0] * 0.22, a[1] * 0.78 + b[1] * 0.22];
}
// Couleurs de la carte selon le thème : [calque, propriété, clair, sombre, jeu vidéo]
const GREY = '#9ca3af';
const unlessLocked = (expr: any, grey = GREY): any => ['case', ['==', ['get', 'locked'], true], grey, expr];
const THEMED: [string, string, unknown, unknown, unknown][] = [
  ['bg', 'background-color', '#f4f7fb', '#0e1630', '#eef0ff'],
  ['hill', 'hillshade-shadow-color', '#5f7390', '#050814', '#7a6ad8'],
  ['hill', 'hillshade-highlight-color', '#ffffff', '#3a4a7a', '#ffffff'],
  ['hill', 'hillshade-accent-color', '#9fb1c9', '#101a3a', '#b7adf5'],
  ['hill', 'hillshade-exaggeration', 0.7, 0.7, 0.75],
  ['runs-done-glow', 'line-color', '#ffffff', '#0b1020', '#ffffff'],
  ['runs-part-casing', 'line-color', '#ffffff', '#0b1020', '#ffffff'],
  ['runs-todo-casing', 'line-opacity', 0, 0, ['case', ['get', 'locked'], 0, 0.75]],
  ['runs-todo', 'line-opacity', ['case', ['get', 'locked'], 0.45, 0.7], ['case', ['get', 'locked'], 0.35, 0.7], ['case', ['get', 'locked'], 0.4, 0.95]],
  ['lifts', 'line-color', unlessLocked(['case', ['get', 'done'], '#e6a700', '#475569']), unlessLocked(['case', ['get', 'done'], '#ffc933', '#9aa6c8'], '#5b6478'), unlessLocked(['case', ['get', 'done'], '#ffd23f', '#5b4b8a'])],
  ['lifts-done-inner', 'line-color', '#ffffff', '#5a3b00', '#7a3cff'],
  ['lift-ends', 'circle-color', '#ffffff', '#0e1630', '#ffd23f'],
  ['lift-ends', 'circle-stroke-color', '#0f172a', '#cfd8ee', '#1a1033'],
  ['labels', 'text-color', unlessLocked(['case', ['==', ['get', 'kind'], 'lift'], '#0f172a', ['==', ['get', 'level'], 'green'], '#15803d', ['==', ['get', 'level'], 'black'], '#111827', ['match', ['get', 'level'], 'blue', '#1e6fd9', 'red', '#e02424', '#111827']]),
                       unlessLocked(['case', ['==', ['get', 'kind'], 'lift'], '#ffffff', ['match', ['get', 'level'], 'green', '#4ade80', 'blue', '#60a5fa', 'red', '#f87171', '#e5e7eb']]),
                       '#ffffff'],
  ['labels', 'text-halo-color', '#ffffff', '#0b1020', unlessLocked(['case', ['==', ['get', 'kind'], 'lift'], '#1a1033', ['match', ['get', 'level'], 'green', '#0f7a3a', 'blue', '#1554b8', 'red', '#b3121f', '#1a1033']], '#4b5563')],
  ['region-labels', 'text-color', '#334155', '#c7d2fe', '#ffffff'],
  ['region-labels', 'text-halo-color', '#ffffff', '#0b1020', '#1a1033'],
  ['home-label', 'text-halo-color', '#ffffff', '#0b1020', '#ffffff'],
  ['bars', 'text-color', '#7c2d12', '#fcd34d', '#ffffff'],
  ['bars', 'text-halo-color', '#ffffff', '#0b1020', '#1a1033'],
  ['route-casing', 'line-color', '#ffffff', '#000000', '#1a1033'],
  // mode jeu : pistes à découvrir en couleurs pâles (« pas encore peintes »), pistes faites en couleurs vives
  ['runs-todo', 'line-color', levelColorExprFor('light'), levelColorExprFor('dark'), unlessLocked(['match', ['get', 'level'], 'green', '#9be8b8', 'blue', '#9cc4ff', 'red', '#ffa3b3', 'black', '#8c84a8', '#f59e0b'])],
  ['runs-done', 'line-color', levelColorExprFor('light'), levelColorExprFor('dark'), levelColorExprFor('game')],
  ['runs-part', 'line-color', levelColorExprFor('light'), levelColorExprFor('dark'), levelColorExprFor('game')],
  ['fog', 'fill-color', '#e2e8f0', '#1b2240', '#2a1f55'],
  ['fog-edge', 'line-color', '#94a3b8', '#56608a', '#ffd23f'],
  ['fog-label', 'text-color', '#475569', '#c7d2fe', '#ffd23f'],
  ['fog-label', 'text-halo-color', '#ffffff', '#0b1020', '#1a1033'],
];
// en sombre, les noires sont dessinées en gris clair pour rester visibles ; La Plagne verrouillée est grise.
function levelColorExprFor(theme: Theme): any {
  const pal = theme === 'game'
    ? { green: '#2bd96b', blue: '#2f8bff', red: '#ff3b5c', black: '#2a2340' }
    : { green: LEVEL_COLORS.green, blue: theme === 'dark' ? '#3fa9ff' : LEVEL_COLORS.blue, red: theme === 'dark' ? '#ff4d6d' : LEVEL_COLORS.red, black: theme === 'dark' ? '#e8e8f0' : LEVEL_COLORS.black };
  return unlessLocked(['match', ['get', 'level'], 'green', pal.green, 'blue', pal.blue, 'red', pal.red, 'black', pal.black, '#f59e0b'], theme === 'dark' ? '#5b6478' : GREY);
}
function applyTheme(map: MLMap, theme: Theme) {
  const k = theme === 'dark' ? 3 : theme === 'game' ? 4 : 2;
  for (const row of THEMED) if (map.getLayer(row[0])) map.setPaintProperty(row[0], row[1] as any, row[k]);
}
function partialGeoJSON(index: DomainIndex) {
  const c = coverage.value; const features: any[] = [];
  if (c) for (const [id, v] of c.entries()) {
    if (v.complete || !v.covered) continue;
    const it = index.byId.get(id); if (!it) continue;
    for (const piece of coveredPieces(it, v.covered)) features.push({ type: 'Feature', properties: { id, level: it.level, locked: false }, geometry: { type: 'LineString', coordinates: piece } });
  }
  return { type: 'FeatureCollection' as const, features };
}
// Applique une mise à jour dès que les sources existent. (isStyleLoaded() est faux pendant le
// chargement des tuiles de relief : attendre 'load' perdrait la mise à jour, qui n'a lieu qu'une fois.)
function whenReady(map: MLMap, fn: () => void) { if (map.getSource('items')) fn(); else map.once('load', fn); }
const hashId = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

export function DomainMap({ index, theme, route, me, pick, onReady, plagneUnlocked, friendsDone, liveStatus }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const pickRef = useRef(pick); pickRef.current = pick;
  const themeRef = useRef(theme); themeRef.current = theme;

  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current!,
      attributionControl: false,
      center: homeCenter(index), zoom: HOME_ZOOM, bearing: HOME_BEARING, minZoom: 10.5, maxZoom: 17.5, pitch: 0,
      maxBounds: [[6.55, 45.40], [7.0, 45.68]],
      style: {
        version: 8,
        glyphs: `${location.origin}${base.startsWith('.') ? location.pathname.replace(/[^/]*$/, '') : base}fonts/{fontstack}/{range}.pbf`,
        sources: {
          dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13 },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#f4f7fb' } },
          { id: 'hill', type: 'hillshade', source: 'dem', paint: { 'hillshade-shadow-color': '#5f7390', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#9fb1c9', 'hillshade-exaggeration': 0.7, 'hillshade-illumination-direction': 315 } },
        ],
      },
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© OpenStreetMap contributors · Données pistes : plan officiel Paradiski' }), 'bottom-left');
    mapRef.current = map;
    map.on('load', () => {
      map.addSource('regions', { type: 'geojson', data: regionsGeoJSON(index) });
      map.addSource('items', { type: 'geojson', data: itemsGeoJSON(index, doneSet.value, closedSet.value, plagneUnlocked, friendsDone, liveStatus), promoteId: 'id' });
      map.addSource('lift-ends', { type: 'geojson', data: { type: 'FeatureCollection', features: index.domain.items.filter((i) => i.kind === 'lift' && i.lines.length).flatMap((i) => { const l = i.lines[0]; return [l[0], l[l.length - 1]].map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [c[0], c[1]] } })); }) } });
      map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('me', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      // Contour sombre des pistes à découvrir (mode jeu vidéo uniquement)
      map.addLayer({ id: 'runs-todo-casing', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['!', ['get', 'done']]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#1a1033', 'line-opacity': 0, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 14, 4.2, 16, 6.5] } });
      // Pistes non faites : fines et ternes (le « brouillard »)
      map.addLayer({ id: 'runs-todo', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['!', ['get', 'done']]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': levelColorExpr, 'line-opacity': ['case', ['get', 'locked'], 0.45, 0.7], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.3, 14, 2.4, 16, 4] } });
      map.addLayer({ id: 'runs-friend', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['get', 'friend']], layout: { 'line-cap': 'round' },
        paint: { 'line-color': '#f59e0b', 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 2.5], 'line-dasharray': [1, 2] } });
      // Pistes faites : halo + trait vif
      map.addLayer({ id: 'runs-done-glow', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['get', 'done']], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-opacity': 1, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4.5, 14, 7.5, 16, 11] } });
      map.addLayer({ id: 'runs-done', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['get', 'done']], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': levelColorExpr, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 14, 4.5, 16, 7] } });
      // Portions de pistes déjà faites (pistes pas encore terminées)
      map.addSource('partial', { type: 'geojson', data: partialGeoJSON(index) });
      map.addLayer({ id: 'runs-part-casing', type: 'line', source: 'partial', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4.5, 14, 7.5, 16, 11] } });
      map.addLayer({ id: 'runs-part', type: 'line', source: 'partial', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': levelColorExpr, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 14, 4.5, 16, 7] } });
      map.addLayer({ id: 'closed', type: 'line', source: 'items', filter: ['all', ['get', 'closed'], ['!', ['get', 'locked']]], paint: { 'line-color': '#ea580c', 'line-width': 2.5, 'line-dasharray': [0.5, 1.5] } });
      // Remontées : traits droits, pointillés si pas encore prises
      map.addLayer({ id: 'lifts', type: 'line', source: 'items', filter: ['==', ['get', 'kind'], 'lift'],
        paint: { 'line-color': ['case', ['get', 'done'], '#e6a700', '#475569'], 'line-opacity': ['case', ['get', 'locked'], 0.3, ['get', 'done'], 1, 0.75], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['case', ['get', 'done'], 3.2, 1.2], 15, ['case', ['get', 'done'], 6.5, 2]], 'line-dasharray': ['case', ['get', 'done'], ['literal', [1, 0]], ['literal', [3, 2]]] } });
      // Remontée prise : rail doré à tirets clairs (aucune couleur de piste, surtout pas le noir)
      map.addLayer({ id: 'lifts-done-inner', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'lift'], ['get', 'done'], ['!', ['get', 'locked']]],
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 2.2], 'line-dasharray': [2, 1.5] } });
      map.addLayer({ id: 'lift-ends', type: 'circle', source: 'lift-ends', minzoom: 13.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.5, 2.2, 16, 4.5], 'circle-color': '#ffffff', 'circle-stroke-color': '#0f172a', 'circle-stroke-width': 1.5 } });
      // La Plagne verrouillée : zone « pas encore découverte » sous un brouillard, comme sur la carte d'un jeu.
      // Seul le Vanoise Express (la porte d'entrée) reste visible et doré.
      map.addSource('fog', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('fog-label', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'fog', type: 'fill', source: 'fog', paint: { 'fill-color': '#e2e8f0', 'fill-opacity': plagneUnlocked ? 0 : 0.78, 'fill-opacity-transition': { duration: 1500 } } });
      map.addLayer({ id: 'fog-edge', type: 'line', source: 'fog', paint: { 'line-color': '#94a3b8', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': plagneUnlocked ? 0 : 0.9, 'line-opacity-transition': { duration: 1500 } } });
      map.addLayer({ id: 'gate-glow', type: 'line', source: 'items', filter: ['all', ['get', 'locked'], ['==', ['get', 'gate'], true]], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffd23f', 'line-width': 9, 'line-opacity': 0.55, 'line-blur': 3 } });
      map.addLayer({ id: 'gate', type: 'line', source: 'items', filter: ['all', ['get', 'locked'], ['==', ['get', 'gate'], true]], paint: { 'line-color': '#b45309', 'line-width': 3, 'line-dasharray': [2, 1] } });
      map.addLayer({ id: 'fog-label', type: 'symbol', source: 'fog-label', layout: { 'text-field': 'LA PLAGNE · ZONE BONUS\nVerrouillée : prends le\nVanoise Express pour l\'ouvrir', 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 12, 13, 15], 'text-letter-spacing': 0.04, 'text-max-width': 30, 'text-allow-overlap': true }, paint: { 'text-color': '#475569', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2, 'text-opacity': plagneUnlocked ? 0 : 1, 'text-opacity-transition': { duration: 1500 } } });
      fetch(`${base}data/plagne-fog.json`).then((r) => r.json()).then((f) => {
        (map.getSource('fog') as GeoJSONSource).setData(f.fog);
        (map.getSource('fog-label') as GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: f.label } });
      }).catch(() => { /* hors ligne au premier lancement : pas de brouillard */ });
      map.addLayer({ id: 'selected', type: 'line', source: 'items', filter: ['==', ['get', 'id'], ''], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#f59e0b', 'line-width': 12, 'line-opacity': 0.45 } });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': 1 } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7c3aed', 'line-width': 5.5, 'line-dasharray': [1.5, 1] } });
      map.addLayer({ id: 'labels', type: 'symbol', source: 'items', minzoom: 13.6, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13.6, 11, 16, 13], 'text-max-angle': 30, 'symbol-spacing': 350, 'text-padding': 6 },
        paint: { 'text-color': ['case', ['==', ['get', 'kind'], 'lift'], '#0f172a', ['==', ['get', 'level'], 'green'], '#15803d', levelColorExpr], 'text-halo-color': '#ffffff', 'text-halo-width': 2, 'text-opacity': ['case', ['get', 'locked'], ['case', ['get', 'gate'], 1, 0], 1] } });
      map.addSource('region-centers', { type: 'geojson', data: { type: 'FeatureCollection', features: index.domain.regions.filter((r) => r.center).map((r) => ({ type: 'Feature', properties: { name: r.name, color: r.color, resort: r.resort }, geometry: { type: 'Point', coordinates: r.center! } })) } });
      map.addLayer({ id: 'region-labels', type: 'symbol', source: 'region-centers', maxzoom: 13.6, layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Medium'], 'text-size': 13, 'text-letter-spacing': 0.12 }, paint: { 'text-color': '#334155', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2, 'text-opacity': plagneUnlocked ? 1 : ['case', ['==', ['get', 'resort'], 'plagne'], 0, 1] } });
      // Tournée des bars
      for (const done of [false, true]) for (const alt of [false, true]) map.addImage(`bar-${done ? 1 : 0}${alt ? 1 : 0}`, barIcon(done, alt), { pixelRatio: 2 });
      map.addSource('bars', { type: 'geojson', data: barsGeoJSON(index) });
      map.addLayer({ id: 'bars', type: 'symbol', source: 'bars', minzoom: 12.8, layout: { 'icon-image': ['concat', 'bar-', ['case', ['get', 'done'], '1', '0'], ['case', ['==', ['get', 'cat'], 'altitude'], '1', '0']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 12.8, 0.6, 15, 1], 'icon-allow-overlap': true,
        'text-field': ['step', ['zoom'], '', 15, ['get', 'name']], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': '#7c2d12', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } });
      const t = index.domain.items.find((i) => i.kind === 'lift' && i.name === HOME_LIFT);
      if (t?.lines.length) {
        const st = [t.lines[0][0], t.lines[0][t.lines[0].length - 1]].sort((p, q) => (p[2] ?? 0) - (q[2] ?? 0))[0];
        map.addSource('home', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [st[0], st[1]] } } });
        map.addLayer({ id: 'home', type: 'circle', source: 'home', paint: { 'circle-radius': 8, 'circle-color': '#7c3aed', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });
        map.addLayer({ id: 'home-label', type: 'symbol', source: 'home', layout: { 'text-field': 'DÉPART · TRANSARC', 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': 'left', 'text-offset': [1.1, 0], 'text-letter-spacing': 0.05, 'text-allow-overlap': true, 'text-max-width': 20 }, paint: { 'text-color': '#7c3aed', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 } });
      }
      map.addLayer({ id: 'me-acc', type: 'circle', source: 'me', paint: { 'circle-radius': ['get', 'r'], 'circle-color': '#2563eb', 'circle-opacity': 0.15 } });
      map.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 7, 'circle-color': '#2563eb', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });

      applyTheme(map, themeRef.current);
      map.on('click', (e: MapMouseEvent) => {
        const pad = 14;
        const feats = map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ['runs-todo', 'runs-done', 'runs-part', 'lifts', 'lifts-done-inner'] });
        let id: string | null = null;
        const bar = !pickRef.current && map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ['bars'] })[0];
        if (bar) { selectedId.value = bar.properties!.id; return; }
        if (feats.length) {
          // l'élément le plus proche du doigt
          let best = Infinity;
          for (const f of feats) {
            const g = f.geometry as any; const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
            for (const l of lines) for (const c of l) { const p = map.project(c as [number, number]); const d = Math.hypot(p.x - e.point.x, p.y - e.point.y); if (d < best) { best = d; id = f.properties!.id; } }
          }
        }
        if (pickRef.current) pickRef.current(e.lngLat.lng, e.lngLat.lat, id);
        else selectedId.value = id;
      });
      (window as any).__arcsMap = map; // accès de débogage (tests de rendu)
      onReady({
        map,
        flyTo: (lng, lat, zoom = 14.5) => map.flyTo({ center: [lng, lat], zoom, duration: 900 }),
        home: () => map.flyTo({ center: homeCenter(index), zoom: HOME_ZOOM, bearing: HOME_BEARING, pitch: 0, duration: 900 }),
        fitItem: (id) => { const bb = index.barById.get(id); if (bb) { map.flyTo({ center: [bb.lng, bb.lat], zoom: Math.max(map.getZoom(), 15), duration: 900, offset: [0, -120] }); return; } const it = index.byId.get(id); if (!it?.lines.length) return; const b = new maplibregl.LngLatBounds(); it.lines.flat().forEach((c) => b.extend([c[0], c[1]])); map.fitBounds(b, { padding: { top: 90, bottom: 320, left: 50, right: 50 }, maxZoom: 15.5, duration: 900, bearing: map.getBearing() }); },
        fitRoute: (r) => { const b = new maplibregl.LngLatBounds(); r.coords.forEach((c) => b.extend(c)); map.fitBounds(b, { padding: { top: 90, bottom: 360, left: 40, right: 40 }, maxZoom: 15, duration: 900, bearing: map.getBearing() }); },
      });
    });
    return () => map.remove();
  }, []);

  // Mises à jour réactives
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const apply = () => (map.getSource('items') as GeoJSONSource | undefined)?.setData(itemsGeoJSON(index, doneSet.value, closedSet.value, plagneUnlocked, friendsDone, liveStatus));
    whenReady(map, apply);
  }, [doneSet.value, closedSet.value, plagneUnlocked, friendsDone, liveStatus]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    whenReady(map, () => (map.getSource('bars') as GeoJSONSource | undefined)?.setData(barsGeoJSON(index)));
  }, [state.value.drinks]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const apply = () => (map.getSource('partial') as GeoJSONSource | undefined)?.setData(partialGeoJSON(index));
    whenReady(map, apply);
  }, [coverage.value]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    if (map.getLayer('bg')) applyTheme(map, theme);
  }, [theme]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    whenReady(map, () => {
      map.setPaintProperty('fog', 'fill-opacity', plagneUnlocked ? 0 : theme === 'game' ? 0.86 : 0.78);
      map.setPaintProperty('fog-edge', 'line-opacity', plagneUnlocked ? 0 : 0.9);
      map.setPaintProperty('fog-label', 'text-opacity', plagneUnlocked ? 0 : 1);
      map.setPaintProperty('region-labels', 'text-opacity', plagneUnlocked ? 1 : ['case', ['==', ['get', 'resort'], 'plagne'], 0, 1]);
    });
  }, [plagneUnlocked, theme]);
  useEffect(() => {
    const map = mapRef.current; if (!map?.getLayer('selected')) return;
    map.setFilter('selected', ['==', ['get', 'id'], selectedId.value ?? '']);
  }, [selectedId.value]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const apply = () => (map.getSource('route') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: route ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coords } }] : [] });
    whenReady(map, apply);
  }, [route]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const apply = () => (map.getSource('me') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: me ? [{ type: 'Feature', properties: { r: Math.min(60, Math.max(8, me.acc / 4)) }, geometry: { type: 'Point', coordinates: [me.lng, me.lat] } }] : [] });
    whenReady(map, apply);
  }, [me]);
  useEffect(() => {
    const map = mapRef.current; const r = focusRegion.value && index.regionById.get(focusRegion.value);
    if (!map || !r || !r.hull) return;
    const b = new maplibregl.LngLatBounds(); r.hull.forEach((c) => b.extend(c)); map.fitBounds(b, { padding: 40, duration: 900, bearing: map.getBearing() });
    focusRegion.value = null;
  }, [focusRegion.value]);

  return <div ref={el} class="map" />;
}
