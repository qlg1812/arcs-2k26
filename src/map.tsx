// Carte du domaine : MapLibre, relief en ligne (mis en cache), pistes « à remplir ».
import { useEffect, useRef } from 'preact/hooks';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(workerUrl);
import type { DomainIndex } from './data';
import { LEVEL_COLORS } from './data';
import { doneSet, closedSet, selectedId, focusRegion, coverage, type Theme } from './store';
import { coveredPieces } from './coverage';
import type { Route } from './routing';

export interface MapApi { map: MLMap; flyTo: (lng: number, lat: number, zoom?: number) => void; fitItem: (id: string) => void; fitRoute: (r: Route) => void }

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
      properties: { id: i.id, kind: i.kind, level: i.level ?? 'lift', name: i.name, done: done.has(i.id), closed: closed.has(i.id) || liveSt?.get(i.id) === 'closed' || liveSt?.get(i.id) === 'off', open: liveSt?.get(i.id) === 'open', locked: i.resort === 'plagne' && !plagneUnlocked, friend: !!friends?.has(i.id) && !done.has(i.id) },
      geometry: { type: 'MultiLineString' as const, coordinates: i.lines.map((l) => l.map((c) => [c[0], c[1]])) },
    })),
  };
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
// Couleurs de la carte selon le thème : [calque, propriété, clair, sombre]
const THEMED: [string, string, unknown, unknown][] = [
  ['bg', 'background-color', '#f4f7fb', '#0e1630'],
  ['hill', 'hillshade-shadow-color', '#5f7390', '#050814'],
  ['hill', 'hillshade-highlight-color', '#ffffff', '#3a4a7a'],
  ['hill', 'hillshade-accent-color', '#9fb1c9', '#101a3a'],
  ['runs-done-glow', 'line-color', '#ffffff', '#0b1020'],
  ['runs-part-casing', 'line-color', '#ffffff', '#0b1020'],
  ['lifts', 'line-color', ['case', ['get', 'done'], '#0f172a', '#475569'], ['case', ['get', 'done'], '#ffffff', '#9aa6c8']],
  ['lift-ends', 'circle-color', '#ffffff', '#0e1630'],
  ['lift-ends', 'circle-stroke-color', '#0f172a', '#cfd8ee'],
  ['labels', 'text-color', ['case', ['==', ['get', 'kind'], 'lift'], '#0f172a', ['==', ['get', 'level'], 'green'], '#15803d', ['==', ['get', 'level'], 'black'], '#111827', ['match', ['get', 'level'], 'blue', '#1e6fd9', 'red', '#e02424', '#111827']],
                       ['case', ['==', ['get', 'kind'], 'lift'], '#ffffff', ['match', ['get', 'level'], 'green', '#4ade80', 'blue', '#60a5fa', 'red', '#f87171', '#e5e7eb']]],
  ['labels', 'text-halo-color', '#ffffff', '#0b1020'],
  ['region-labels', 'text-color', '#334155', '#c7d2fe'],
  ['region-labels', 'text-halo-color', '#ffffff', '#0b1020'],
  ['home-label', 'text-halo-color', '#ffffff', '#0b1020'],
  ['route-casing', 'line-color', '#ffffff', '#000000'],
  ['runs-todo', 'line-color', levelColorExprFor('light'), levelColorExprFor('dark')],
  ['runs-done', 'line-color', levelColorExprFor('light'), levelColorExprFor('dark')],
  ['runs-part', 'line-color', levelColorExprFor('light'), levelColorExprFor('dark')],
];
// en sombre, les noires sont dessinées en gris clair pour rester visibles
function levelColorExprFor(theme: Theme): any { return ['match', ['get', 'level'], 'green', LEVEL_COLORS.green, 'blue', theme === 'dark' ? '#3fa9ff' : LEVEL_COLORS.blue, 'red', theme === 'dark' ? '#ff4d6d' : LEVEL_COLORS.red, 'black', theme === 'dark' ? '#e8e8f0' : LEVEL_COLORS.black, '#f59e0b']; }
function applyTheme(map: MLMap, theme: Theme) {
  for (const [layer, prop, light, dark] of THEMED) if (map.getLayer(layer)) map.setPaintProperty(layer, prop as any, theme === 'dark' ? dark : light);
}
function partialGeoJSON(index: DomainIndex) {
  const c = coverage.value; const features: any[] = [];
  if (c) for (const [id, v] of c.entries()) {
    if (v.complete || !v.covered) continue;
    const it = index.byId.get(id); if (!it) continue;
    for (const piece of coveredPieces(it, v.covered)) features.push({ type: 'Feature', properties: { id, level: it.level }, geometry: { type: 'LineString', coordinates: piece } });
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
      center: homeCenter(index), zoom: HOME_ZOOM, minZoom: 10.5, maxZoom: 17.5, pitch: 0,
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
      // La Plagne verrouillée : simple voile gris
      map.addLayer({ id: 'region-fill', type: 'fill', source: 'regions', filter: ['==', ['get', 'resort'], 'plagne'], paint: { 'fill-color': '#94a3b8', 'fill-opacity': plagneUnlocked ? 0 : 0.12 } });
      // Pistes non faites : fines et ternes (le « brouillard »)
      map.addLayer({ id: 'runs-todo', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['!', ['get', 'done']]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': levelColorExpr, 'line-opacity': ['case', ['get', 'locked'], 0.25, 0.7], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.3, 14, 2.4, 16, 4] } });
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
      map.addLayer({ id: 'closed', type: 'line', source: 'items', filter: ['get', 'closed'], paint: { 'line-color': '#ea580c', 'line-width': 2.5, 'line-dasharray': [0.5, 1.5] } });
      // Remontées : traits droits, pointillés si pas encore prises
      map.addLayer({ id: 'lifts', type: 'line', source: 'items', filter: ['==', ['get', 'kind'], 'lift'],
        paint: { 'line-color': ['case', ['get', 'done'], '#0f172a', '#475569'], 'line-opacity': ['case', ['get', 'locked'], 0.3, ['get', 'done'], 1, 0.75], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['case', ['get', 'done'], 2, 1.2], 15, ['case', ['get', 'done'], 3.5, 2]], 'line-dasharray': ['case', ['get', 'done'], ['literal', [1, 0]], ['literal', [3, 2]]] } });
      map.addLayer({ id: 'lift-ends', type: 'circle', source: 'lift-ends', minzoom: 13.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.5, 2.2, 16, 4.5], 'circle-color': '#ffffff', 'circle-stroke-color': '#0f172a', 'circle-stroke-width': 1.5 } });
      map.addLayer({ id: 'selected', type: 'line', source: 'items', filter: ['==', ['get', 'id'], ''], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#f59e0b', 'line-width': 12, 'line-opacity': 0.45 } });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': 1 } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7c3aed', 'line-width': 5.5, 'line-dasharray': [1.5, 1] } });
      map.addLayer({ id: 'labels', type: 'symbol', source: 'items', minzoom: 13.6, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13.6, 11, 16, 13], 'text-max-angle': 30, 'symbol-spacing': 350, 'text-padding': 6 },
        paint: { 'text-color': ['case', ['==', ['get', 'kind'], 'lift'], '#0f172a', ['==', ['get', 'level'], 'green'], '#15803d', levelColorExpr], 'text-halo-color': '#ffffff', 'text-halo-width': 2, 'text-opacity': ['case', ['get', 'locked'], 0.45, 1] } });
      map.addSource('region-centers', { type: 'geojson', data: { type: 'FeatureCollection', features: index.domain.regions.filter((r) => r.center).map((r) => ({ type: 'Feature', properties: { name: r.name, color: r.color }, geometry: { type: 'Point', coordinates: r.center! } })) } });
      map.addLayer({ id: 'region-labels', type: 'symbol', source: 'region-centers', maxzoom: 13.6, layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Medium'], 'text-size': 13, 'text-letter-spacing': 0.12 }, paint: { 'text-color': '#334155', 'text-halo-color': '#ffffff', 'text-halo-width': 2.2 } });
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
        const feats = map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ['runs-todo', 'runs-done', 'runs-part', 'lifts'] });
        let id: string | null = null;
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
      onReady({
        map,
        flyTo: (lng, lat, zoom = 14.5) => map.flyTo({ center: [lng, lat], zoom, duration: 900 }),
        fitItem: (id) => { const it = index.byId.get(id); if (!it?.lines.length) return; const b = new maplibregl.LngLatBounds(); it.lines.flat().forEach((c) => b.extend([c[0], c[1]])); map.fitBounds(b, { padding: { top: 90, bottom: 320, left: 50, right: 50 }, maxZoom: 15.5, duration: 900 }); },
        fitRoute: (r) => { const b = new maplibregl.LngLatBounds(); r.coords.forEach((c) => b.extend(c)); map.fitBounds(b, { padding: { top: 90, bottom: 360, left: 40, right: 40 }, maxZoom: 15, duration: 900 }); },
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
    const apply = () => (map.getSource('partial') as GeoJSONSource | undefined)?.setData(partialGeoJSON(index));
    whenReady(map, apply);
  }, [coverage.value]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    if (map.getLayer('bg')) applyTheme(map, theme);
  }, [theme]);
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
    const b = new maplibregl.LngLatBounds(); r.hull.forEach((c) => b.extend(c)); map.fitBounds(b, { padding: 40, duration: 900 });
    focusRegion.value = null;
  }, [focusRegion.value]);

  return <div ref={el} class="map" />;
}
