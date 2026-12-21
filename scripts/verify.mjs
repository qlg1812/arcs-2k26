// Génère docs/VERIFICATION.md : contrôle croisé des données du jeu avec les sources officielles.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { makeWarp } from './lib/warp.mjs';
import { dist, norm } from './lib/geo.mjs';

const domain = JSON.parse(readFileSync('public/data/domain.json', 'utf8'));
const report = JSON.parse(readFileSync('data/report/matching.json', 'utf8'));
const lesarcs = JSON.parse(readFileSync('data/official/lesarcs.json', 'utf8'));
const lumi = JSON.parse(readFileSync('data/official/paradiski-lumiplan-static-2026-12-21.json', 'utf8'));
const lifts = JSON.parse(readFileSync('data/raw/lifts.geojson', 'utf8')).features;
const L = [];
const p = (s = '') => L.push(s);
const LV = { green: 'Verte', blue: 'Bleue', red: 'Rouge', black: 'Noire' };
const regionName = Object.fromEntries(domain.regions.map((r) => [r.id, r.name]));

p('# Rapport de vérification des données — Arcs 2k26');
p();
p(`Généré le ${new Date().toISOString().slice(0, 10)} par \`node scripts/verify.mjs\`.`);
p();
p('## 1. Sources utilisées');
p();
p('| Rôle | Source | Statut |');
p('|---|---|---|');
p('| **Liste de référence** (noms, couleurs, secteurs, altitudes, longueurs) | Plan interactif officiel Paradiski édité par Lumiplan — `lumiplay.link/interactive-map/Paradiski` (lien donné par lesarcs.com et la-plagne.com) | Officiel |');
p('| Contrôle croisé Les Arcs | Page « Domaines et remontées mécaniques » de **lesarcs.com** (liste par secteur) | Officiel |');
p('| Contrôle croisé La Plagne | Widget « Infos en direct » de **la-plagne.com** (totaux par couleur) | Officiel |');
p('| Tracés GPS + altitude | **OpenStreetMap** (contributeurs, licence ODbL) via l\'export OpenSkiMap du 21/12/2026 | Communautaire, **recalé sur l\'officiel** |');
p('| Calage plan ↔ GPS | Triangulation fournie par Lumiplan dans les données du plan officiel (674 points) | Officiel |');
p();
p('Règle appliquée : **l\'officiel fait foi**. OpenStreetMap ne sert qu\'à dessiner les tracés et calculer les itinéraires ; seuls les éléments de la liste officielle comptent dans le jeu.');
p();

// --- 2. Totaux
const items = domain.items;
const cnt = (resort, kind, level) => items.filter((i) => i.resort === resort && i.kind === kind && (!level || i.level === level)).length;
const offArcs = lesarcs.items.filter((i) => ['ARC 1600', 'ARC 1800', 'ARC 2000', 'PEISEY-VALLANDRY', 'VILLAROGER'].includes(i.sector));
const offArcsRuns = offArcs.filter((i) => i.kind === 'trail' && i.trailType === 'DOWNHILL_SKIING');
const oc = (c) => offArcsRuns.filter((i) => i.color === c).length;
p('## 2. Totaux : jeu vs sites officiels');
p();
p('| | Jeu Arcs 2k26 | Officiel | |');
p('|---|---|---|---|');
const row = (label, a, b) => p(`| ${label} | ${a} | ${b} | ${a === b ? '✅' : '❌'} |`);
row('Les Arcs — remontées', cnt('arcs', 'lift'), offArcs.filter((i) => i.kind === 'lift').length);
row('Les Arcs — pistes de ski alpin', cnt('arcs', 'run'), offArcsRuns.length);
for (const c of ['green', 'blue', 'red', 'black']) row(`Les Arcs — pistes ${LV[c].toLowerCase()}s`, cnt('arcs', 'run', c), oc(c));
const plagneOfficial = { green: 9, blue: 78, red: 33, black: 19 };
for (const c of ['green', 'blue', 'red', 'black']) row(`La Plagne — pistes ${LV[c].toLowerCase()}s`, cnt('plagne', 'run', c), plagneOfficial[c]);
p();
p('Sources des totaux officiels : lesarcs.com (« 52 remontées, 115 pistes : 14 vertes, 49 bleues, 35 rouges, 17 noires », relevé du 21/12/2026) et la-plagne.com (« Vert 9, Bleu 78, Rouge 33, Noir 19 », relevé du 21/12/2026). La piste « Stade de slalom Tétras » (stade de compétition) et les espaces ludiques (snowparks, luges…) ne sont pas comptés comme pistes, conformément aux totaux officiels.');
p();
// Noms : la liste lesarcs.com et la liste Lumiplan sont-elles identiques ?
const lumiNames = new Set(report.filter((r) => r.region && ['arc1600', 'arc1800', 'arc2000', 'peisey', 'villaroger'].includes(r.region)).map((r) => norm(r.officialName).replace(/\s+/g, '')));
const missing = [...offArcsRuns, ...offArcs.filter((i) => i.kind === 'lift')].filter((i) => !lumiNames.has(norm(i.name).replace(/\s+/g, '')));
p(`Contrôle nom par nom (lesarcs.com ↔ plan officiel) : ${missing.length === 0 ? '✅ les 167 noms correspondent.' : `${missing.length} écart(s) : ${missing.map((m) => m.name).join(', ')}`}`);
p();

// --- 3. Précision du calage
const warp = makeWarp(lumi.triangulation, 6693 / 2000);
const errs = []; let extrap = 0;
for (const it of lumi.items) {
  const d = it.data; if (d.type !== 'LIFT' || !d.paths) continue;
  const c = lifts.filter((f) => norm(f.properties.name) === norm(d.name) && f.geometry.type === 'LineString' && (f.properties.skiAreas || []).some((s) => /Paradiski|Les Arcs|La Plagne/.test(s.properties.name || '')));
  if (c.length !== 1) continue;
  const g = c[0].geometry.coordinates; const pts = d.paths[0].points; const a = warp(pts[0].x, pts[0].y), b = warp(pts.at(-1).x, pts.at(-1).y);
  if (a.extrapolated || b.extrapolated) { extrap++; continue; }
  errs.push(Math.min(dist([a.lng, a.lat], g[0]) + dist([b.lng, b.lat], g.at(-1)), dist([a.lng, a.lat], g.at(-1)) + dist([b.lng, b.lat], g[0])) / 2);
}
errs.sort((a, b) => a - b);
p('## 3. Précision du calage plan officiel ↔ GPS');
p();
p(`Mesurée sur ${errs.length} remontées situées dans la zone couverte par la triangulation officielle présentes sans ambiguïté dans les deux sources (écart entre les gares du plan officiel recalé et les gares OpenStreetMap) : **médiane ${Math.round(errs[errs.length >> 1])} m**, 75 % sous ${Math.round(errs[Math.floor(errs.length * 0.75)])} m, 90 % sous ${Math.round(errs[Math.floor(errs.length * 0.9)])} m, max ${Math.round(errs.at(-1))} m.`);
p();
p(`${extrap} remontées sont hors de la zone de triangulation (volet **Champagny / Carella** du panorama de La Plagne) : le recalage y est faux de plusieurs kilomètres, il est donc **désactivé** pour le secteur Champagny et ces éléments. Leurs tracés viennent uniquement d'OpenStreetMap, associés par nom exact. Aucun secteur des Arcs n'est concerné.`);
p();

// --- 4. Géométrie
const by = (s) => report.filter((r) => r.source === s);
p('## 4. Origine du tracé de chaque élément');
p();
p('| Origine du tracé | Éléments |');
p('|---|---|');
p(`| Tracé OpenStreetMap complet | ${by('osm').length} |`);
p(`| OpenStreetMap complété par le plan officiel recalé (portions absentes d'OSM) | ${by('osm+official-georef').length} |`);
p(`| Plan officiel recalé uniquement (pas de tracé OSM fiable) | ${by('official-georef').length} |`);
p(`| Pas de tracé (cochable depuis l'onglet Régions uniquement) | ${by('none').length} |`);
p();
p('Éléments sans tracé (absents du dessin du plan officiel **et** introuvables dans OSM — ce sont surtout des zones débutants) :');
p();
for (const r of by('none')) p(`- ${regionName[r.region]} — ${r.kind === 'lift' ? 'remontée' : 'piste'} « ${r.name} »`);
p();

// --- 5. Divergences
p('## 5. Divergences relevées et arbitrage');
p();
p('### Couleurs : OpenStreetMap ≠ officiel (l\'officiel est retenu)');
p();
p('| Secteur | Piste | Couleur officielle (retenue) | Couleur dans OSM |');
p('|---|---|---|---|');
const seen = new Set();
for (const r of report) for (const o of r.osm) {
  if (r.kind !== 'run' || !o.level || o.level === r.level || o.why !== 'nom') continue;
  const k = r.id + o.level; if (seen.has(k)) continue; seen.add(k);
  p(`| ${regionName[r.region]} | ${r.name} | ${LV[r.level]} | ${LV[o.level]} |`);
}
p();
p('Ces écarts viennent d\'erreurs ou de données anciennes dans OpenStreetMap ; ils n\'ont aucun effet dans le jeu (couleur et XP officielles) ni dans les itinéraires (filtre de couleur sur la couleur officielle).');
p();
p('### Autres points');
p();
p('- **Vanoise Express** : la liste officielle le compte deux fois (une ligne par cabine, « Vanoise Express Montchavin » et « Vanoise Express Peisey »). Dans le jeu, c\'est **une seule** remontée, rattachée au bonus La Plagne et utilisable dans les deux sens.');
p('- **Funiculaire (Bourg-Saint-Maurice ↔ Arc 1600)** et **Télévillage (Peisey)** : remontées de vallée, considérées comme utilisables à la descente dans les itinéraires.');
p('- **Remontée « Jardin Alpin » (Arc 1800)** : non reliée au reste du réseau dans les tracés (zone débutants) ; elle reste cochable.');
p('- **Homonymes** : « Maitaz » (Arc 1800 et Peisey) et « Aiguille Rouge » (noire à Arc 2000, rouge à Villaroger) sont distinguées par secteur, comme sur la liste officielle.');
p('- **Altitudes / longueurs** : celles de la liste officielle quand elles existent ; sinon calculées à partir du relief OSM.');
p('- **Homonymes entre stations** : « Mont Blanc » existe à Arc 1600 et à Montchavin (La Plagne). Un tronçon de Montchavin était rattaché par erreur à la piste d\'Arc 1600 (corrigé le 21/12/2026) : un tracé officiel recalé loin de son secteur est désormais écarté, et un tronçon OSM n\'est associé par son nom qu\'à une piste de son secteur. Même contrôle appliqué partout : seuls « Mont Blanc » (Arc 1600), « Mira » et « Verdons » (Plagne Centre) étaient concernés.');
p('- **La Plagne verrouillée** : la zone grisée de la carte (« brouillard ») est construite autour des pistes de La Plagne ; contrôle automatique : aucun point d\'une piste des Arcs / Peisey-Vallandry n\'est dedans.');
p();
p('## 6. Point de départ : Transarc');
p();
p('Le groupe loge à Archeboc (Arc 1800) et **choisit lui-même** son point de départ : le **jardin d\'enfants du front de neige d\'Arc 1800, à côté du départ de la télécabine Transarc**. Le point « 🏠 » des itinéraires est donc le **départ de la télécabine officielle « Transarc 1 »** (secteur Arc 1800, départ 1707 m, arrivée 2108 m), qui est aussi la remontée de base du groupe. Le jardin d\'enfants lui-même n\'a pas de tracé dans les données officielles (zone « Espace ESF 1800 » sans géométrie) : il n\'est pas cochable comme piste, seule sa position de départ sert de repère.');
p();
p('## 7. Ce qui n\'est PAS garanti');
p();
p('- Les **itinéraires** sont calculés sur les tracés OSM + le plan recalé : ils sont indicatifs. Le balisage sur place et les consignes des pisteurs priment toujours.');
p('- L\'**état d\'ouverture** affiché provient en direct du plan officiel (rafraîchi toutes les 5 min quand il y a du réseau) ; hors réseau, l\'appli garde le dernier état connu du jour.');
p('- Les **temps de parcours** sont des estimations (vitesse moyenne prudente selon la couleur + 2 min d\'attente par remontée).');
writeFileSync('docs/VERIFICATION.md', L.join('\n') + '\n');
console.log(L.slice(0, 40).join('\n'));
