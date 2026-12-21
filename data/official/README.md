# Sources officielles (non versionnées)

Les copies brutes des sources officielles ne sont **pas** publiées dans ce dépôt (contenus appartenant aux stations).
Pour régénérer les données (`npm run data` / `node scripts/build-domain.mjs`), les télécharger ici :

| Fichier | Source |
|---|---|
| `paradiski-lumiplan-static-AAAA-MM-JJ.json` | `https://lumiplay.link/interactive-map/v1/map/name/Paradiski` → `/staticPoiData?lang=fr` (plan interactif officiel Paradiski) |
| `paradiski-lumiplan-dynamic-AAAA-MM-JJ.json` | même API → `/dynamicPoiData?lang=fr` |
| `lesarcs-domaines-AAAA-MM-JJ.html` | `https://www.lesarcs.com/fr/guide-pratique-les-arcs/domaines-et-remontees-mecaniques` |
| `lesarcs.json` | produit par `node scripts/parse-official-lesarcs.mjs` à partir de la page ci-dessus |

Seules les données **dérivées** (noms, couleurs, altitudes, tracés recalés) sont publiées dans `public/data/`, avec le rapport de contrôle `docs/VERIFICATION.md`.
