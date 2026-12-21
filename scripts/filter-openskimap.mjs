// Extrait le domaine Paradiski des exports mondiaux OpenSkiMap (données © contributeurs OpenStreetMap, ODbL).
// Usage : node scripts/filter-openskimap.mjs <dossier contenant runs/lifts/ski_areas.geojson>
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import readline from 'node:readline';
const dir = process.argv[2];
const [S, W, N, E] = [45.43, 6.62, 45.65, 6.93];
const inBox = (c) => c[1] >= S && c[1] <= N && c[0] >= W && c[0] <= E;
function anyCoord(g, f) {
  const walk = (a) => (typeof a[0] === 'number' ? f(a) : a.some(walk));
  return g && walk(g.coordinates);
}
for (const name of ['ski_areas', 'lifts', 'runs']) {
  const out = [];
  const rl = readline.createInterface({ input: createReadStream(`${dir}/${name}.geojson`), crlfDelay: Infinity });
  for await (let line of rl) {
    line = line.trim().replace(/,$/, '');
    if (!line.startsWith('{"')) continue;
    if (line.startsWith('{"type": "FeatureCollection"')) continue;
    let feat; try { feat = JSON.parse(line); } catch { continue; }
    if (anyCoord(feat.geometry, inBox)) out.push(feat);
  }
  await writeFile(new URL(`../data/raw/${name}.geojson`, import.meta.url), JSON.stringify({ type: 'FeatureCollection', features: out }));
  console.log(name, out.length);
}
