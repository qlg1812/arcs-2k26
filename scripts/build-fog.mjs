// « Brouillard » de La Plagne (zone bonus verrouillée) : contour organique autour de toutes les pistes et
// remontées de La Plagne, sans jamais recouvrir une piste des Arcs / Peisey-Vallandry.
// Entrée : public/data/domain.json — Sortie : public/data/plagne-fog.json
import fs from 'fs';
import * as turf from '@turf/turf';

const d = JSON.parse(fs.readFileSync('public/data/domain.json', 'utf8'));
const lines = (pred) => d.items.filter(pred).flatMap((i) => i.lines.map((l) => turf.lineString(l.map((c) => [c[0], c[1]]))));
const plagne = lines((i) => i.resort === 'plagne' && !/vanoise express/i.test(i.name));
const arcs = lines((i) => i.resort === 'arcs');

let fog = turf.union(turf.featureCollection(plagne.map((l) => turf.buffer(l, 0.45, { units: 'kilometers', steps: 6 }))));
// remplir les trous intérieurs (vallons entre deux pistes)
const fill = (g) => g.geometry.type === 'Polygon' ? turf.polygon([g.geometry.coordinates[0]]) : turf.multiPolygon(g.geometry.coordinates.map((p) => [p[0]]));
fog = fill(fog);
const keepOut = turf.union(turf.featureCollection(arcs.map((l) => turf.buffer(l, 0.12, { units: 'kilometers', steps: 4 }))));
fog = turf.difference(turf.featureCollection([fog, keepOut])) ?? fog;
fog = turf.simplify(fog, { tolerance: 0.0004, highQuality: true });
fog.properties = { name: 'La Plagne' };
// étiquette « zone verrouillée » : à l'entrée de la zone, côté arrivée du Vanoise Express (visible depuis les Arcs)
const ve = d.items.find((i) => /vanoise express/i.test(i.name))?.lines[0];
let label = turf.pointOnFeature(fog).geometry.coordinates;
if (ve) {
  const ends = [ve[0], ve.at(-1)].map((c) => [c[0], c[1]]);
  const inside = ends.find((c) => turf.booleanPointInPolygon(c, fog)) ?? ends.sort((a, b) => turf.distance(a, turf.center(fog)) - turf.distance(b, turf.center(fog)))[0];
  const cand = turf.destination(inside, 0.8, turf.bearing(inside, turf.centerOfMass(fog))).geometry.coordinates;
  if (turf.booleanPointInPolygon(cand, fog)) label = cand;
}
const out = { fog, label: label.map((x) => +x.toFixed(5)) };
const round = (g) => JSON.parse(JSON.stringify(g, (k, v) => (typeof v === 'number' ? +v.toFixed(5) : v)));
fs.writeFileSync('public/data/plagne-fog.json', JSON.stringify(round(out)));
// contrôle : aucun point des Arcs dans le brouillard
let bad = 0; for (const l of arcs) for (const c of l.geometry.coordinates) if (turf.booleanPointInPolygon(c, fog)) bad++;
let inPl = 0, totPl = 0; for (const l of plagne) for (const c of l.geometry.coordinates) { totPl++; if (turf.booleanPointInPolygon(c, fog)) inPl++; }
console.log(`brouillard : ${fog.geometry.type}, ${JSON.stringify(fog).length} o · points Arcs dedans : ${bad} · points Plagne couverts : ${inPl}/${totPl}`);
if (bad) process.exit(1);
