// Carte du domaine : MapLibre, relief en ligne (mis en cache), pistes « à remplir ».
import { useEffect, useRef } from 'preact/hooks';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(workerUrl);
import type { DomainIndex } from './data';
import { LEVEL_COLORS } from './data';
import { doneSet, closedSet, selectedId, focusRegion } from './store';
import type { Route } from './routing';

export interface MapApi { map: MLMap; flyTo: (lng: number, lat: number, zoom?: number) => void; fitItem: (id: string) => void; fitRoute: (r: Route) => void }

interface Props {
  index: DomainIndex;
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
const hashId = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

export function DomainMap({ index, route, me, pick, onReady, plagneUnlocked, friendsDone, liveStatus }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const pickRef = useRef(pick); pickRef.current = pick;

  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current!,
      attributionControl: false,
      bounds: [[6.735, 45.535], [6.875, 45.605]], fitBoundsOptions: { padding: { top: 90, bottom: 80, left: 10, right: 10 } }, minZoom: 10.5, maxZoom: 17.5, pitch: 0,
      maxBounds: [[6.55, 45.40], [7.0, 45.68]],
      style: {
        version: 8,
        glyphs: `${location.origin}${base.startsWith('.') ? location.pathname.replace(/[^/]*$/, '') : base}fonts/{fontstack}/{range}.pbf`,
        sources: {
          dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13 },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#0e1630' } },
          { id: 'hill', type: 'hillshade', source: 'dem', paint: { 'hillshade-shadow-color': '#050814', 'hillshade-highlight-color': '#3a4a7a', 'hillshade-accent-color': '#101a3a', 'hillshade-exaggeration': 0.65 } },
        ],
      },
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© OpenStreetMap contributors · Données pistes : plan officiel Paradiski' }), 'bottom-left');
    mapRef.current = map;
    map.on('load', () => {
      map.fitBounds([[6.745, 45.54], [6.87, 45.60]], { padding: { top: 100, bottom: 90, left: 10, right: 10 }, duration: 0 });
      map.addSource('regions', { type: 'geojson', data: regionsGeoJSON(index) });
      map.addSource('items', { type: 'geojson', data: itemsGeoJSON(index, doneSet.value, closedSet.value, plagneUnlocked, friendsDone, liveStatus), promoteId: 'id' });
      map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('me', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'region-fill', type: 'fill', source: 'regions', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['==', ['get', 'resort'], 'plagne'], plagneUnlocked ? 0.04 : 0.1, 0.05] } });
      map.addLayer({ id: 'region-line', type: 'line', source: 'regions', paint: { 'line-color': ['get', 'color'], 'line-opacity': 0.45, 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      // Pistes non faites : fines et ternes (le « brouillard »)
      map.addLayer({ id: 'runs-todo', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['!', ['get', 'done']]], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': levelColorExpr, 'line-opacity': ['case', ['get', 'locked'], 0.18, 0.42], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 15, 3.5] } });
      map.addLayer({ id: 'runs-friend', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['get', 'friend']], layout: { 'line-cap': 'round' },
        paint: { 'line-color': '#ffd166', 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 2.5], 'line-dasharray': [1, 2] } });
      // Pistes faites : halo + trait vif
      map.addLayer({ id: 'runs-done-glow', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['get', 'done']], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': levelColorExpr, 'line-opacity': 0.35, 'line-blur': 4, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 6, 15, 14] } });
      map.addLayer({ id: 'runs-done', type: 'line', source: 'items', filter: ['all', ['==', ['get', 'kind'], 'run'], ['get', 'done']], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': levelColorExpr, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.4, 15, 6] } });
      map.addLayer({ id: 'closed', type: 'line', source: 'items', filter: ['get', 'closed'], paint: { 'line-color': '#ff9f1c', 'line-width': 2, 'line-dasharray': [0.5, 1.5] } });
      // Remontées : traits droits, pointillés si pas encore prises
      map.addLayer({ id: 'lifts', type: 'line', source: 'items', filter: ['==', ['get', 'kind'], 'lift'],
        paint: { 'line-color': ['case', ['get', 'done'], '#ffffff', '#9aa6c8'], 'line-opacity': ['case', ['get', 'locked'], 0.25, ['get', 'done'], 1, 0.6], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['case', ['get', 'done'], 1.8, 1], 15, ['case', ['get', 'done'], 3.5, 2]], 'line-dasharray': ['case', ['get', 'done'], ['literal', [1, 0]], ['literal', [2, 1.5]]] } });
      map.addLayer({ id: 'selected', type: 'line', source: 'items', filter: ['==', ['get', 'id'], ''], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.5, 'line-blur': 2 } });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-width': 9, 'line-opacity': 0.5 } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffd166', 'line-width': 5, 'line-dasharray': [1.5, 1] } });
      map.addLayer({ id: 'labels', type: 'symbol', source: 'items', minzoom: 13.2, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 11, 'text-max-angle': 35, 'symbol-spacing': 280 },
        paint: { 'text-color': ['case', ['==', ['get', 'kind'], 'lift'], '#ffffff', levelColorExpr], 'text-halo-color': '#0b1020', 'text-halo-width': 1.6, 'text-opacity': ['case', ['get', 'locked'], 0.4, 1] } });
      map.addSource('region-centers', { type: 'geojson', data: { type: 'FeatureCollection', features: index.domain.regions.filter((r) => r.center).map((r) => ({ type: 'Feature', properties: { name: r.name, color: r.color }, geometry: { type: 'Point', coordinates: r.center! } })) } });
      map.addLayer({ id: 'region-labels', type: 'symbol', source: 'region-centers', maxzoom: 13.2, layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-letter-spacing': 0.15 }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#0b1020', 'text-halo-width': 2 } });
      map.addLayer({ id: 'me-acc', type: 'circle', source: 'me', paint: { 'circle-radius': ['get', 'r'], 'circle-color': '#3fa9ff', 'circle-opacity': 0.15 } });
      map.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 7, 'circle-color': '#3fa9ff', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });

      map.on('click', (e: MapMouseEvent) => {
        const pad = 14;
        const feats = map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ['runs-todo', 'runs-done', 'lifts'] });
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
    if (map.isStyleLoaded()) apply(); else map.once('load', apply);
  }, [doneSet.value, closedSet.value, plagneUnlocked, friendsDone, liveStatus]);
  useEffect(() => {
    const map = mapRef.current; if (!map?.getLayer('selected')) return;
    map.setFilter('selected', ['==', ['get', 'id'], selectedId.value ?? '']);
  }, [selectedId.value]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const apply = () => (map.getSource('route') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: route ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coords } }] : [] });
    if (map.isStyleLoaded()) apply(); else map.once('load', apply);
  }, [route]);
  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    const apply = () => (map.getSource('me') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: me ? [{ type: 'Feature', properties: { r: Math.min(60, Math.max(8, me.acc / 4)) }, geometry: { type: 'Point', coordinates: [me.lng, me.lat] } }] : [] });
    if (map.isStyleLoaded()) apply(); else map.once('load', apply);
  }, [me]);
  useEffect(() => {
    const map = mapRef.current; const r = focusRegion.value && index.regionById.get(focusRegion.value);
    if (!map || !r || !r.hull) return;
    const b = new maplibregl.LngLatBounds(); r.hull.forEach((c) => b.extend(c)); map.fitBounds(b, { padding: 40, duration: 900 });
    focusRegion.value = null;
  }, [focusRegion.value]);

  return <div ref={el} class="map" />;
}
