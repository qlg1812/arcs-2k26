# Rapport de vérification des données — Arcs 2k26

Généré le 2026-12-21 par `node scripts/verify.mjs`.

## 1. Sources utilisées

| Rôle | Source | Statut |
|---|---|---|
| **Liste de référence** (noms, couleurs, secteurs, altitudes, longueurs) | Plan interactif officiel Paradiski édité par Lumiplan — `lumiplay.link/interactive-map/Paradiski` (lien donné par lesarcs.com et la-plagne.com) | Officiel |
| Contrôle croisé Les Arcs | Page « Domaines et remontées mécaniques » de **lesarcs.com** (liste par secteur) | Officiel |
| Contrôle croisé La Plagne | Widget « Infos en direct » de **la-plagne.com** (totaux par couleur) | Officiel |
| Tracés GPS + altitude | **OpenStreetMap** (contributeurs, licence ODbL) via l'export OpenSkiMap du 21/12/2026 | Communautaire, **recalé sur l'officiel** |
| Calage plan ↔ GPS | Triangulation fournie par Lumiplan dans les données du plan officiel (674 points) | Officiel |

Règle appliquée : **l'officiel fait foi**. OpenStreetMap ne sert qu'à dessiner les tracés et calculer les itinéraires ; seuls les éléments de la liste officielle comptent dans le jeu.

## 2. Totaux : jeu vs sites officiels

| | Jeu Arcs 2k26 | Officiel | |
|---|---|---|---|
| Les Arcs — remontées | 52 | 52 | ✅ |
| Les Arcs — pistes de ski alpin | 115 | 115 | ✅ |
| Les Arcs — pistes vertes | 14 | 14 | ✅ |
| Les Arcs — pistes bleues | 49 | 49 | ✅ |
| Les Arcs — pistes rouges | 35 | 35 | ✅ |
| Les Arcs — pistes noires | 17 | 17 | ✅ |
| La Plagne — pistes vertes | 9 | 9 | ✅ |
| La Plagne — pistes bleues | 78 | 78 | ✅ |
| La Plagne — pistes rouges | 33 | 33 | ✅ |
| La Plagne — pistes noires | 19 | 19 | ✅ |

Sources des totaux officiels : lesarcs.com (« 52 remontées, 115 pistes : 14 vertes, 49 bleues, 35 rouges, 17 noires », relevé du 21/12/2026) et la-plagne.com (« Vert 9, Bleu 78, Rouge 33, Noir 19 », relevé du 21/12/2026). La piste « Stade de slalom Tétras » (stade de compétition) et les espaces ludiques (snowparks, luges…) ne sont pas comptés comme pistes, conformément aux totaux officiels.

Contrôle nom par nom (lesarcs.com ↔ plan officiel) : ✅ les 167 noms correspondent.

## 3. Précision du calage plan officiel ↔ GPS

Mesurée sur 83 remontées situées dans la zone couverte par la triangulation officielle présentes sans ambiguïté dans les deux sources (écart entre les gares du plan officiel recalé et les gares OpenStreetMap) : **médiane 20 m**, 75 % sous 35 m, 90 % sous 53 m, max 437 m.

10 remontées sont hors de la zone de triangulation (volet **Champagny / Carella** du panorama de La Plagne) : le recalage y est faux de plusieurs kilomètres, il est donc **désactivé** pour le secteur Champagny et ces éléments. Leurs tracés viennent uniquement d'OpenStreetMap, associés par nom exact. Aucun secteur des Arcs n'est concerné.

## 4. Origine du tracé de chaque élément

| Origine du tracé | Éléments |
|---|---|
| Tracé OpenStreetMap complet | 212 |
| OpenStreetMap complété par le plan officiel recalé (portions absentes d'OSM) | 123 |
| Plan officiel recalé uniquement (pas de tracé OSM fiable) | 26 |
| Pas de tracé (cochable depuis l'onglet Régions uniquement) | 21 |

Éléments sans tracé (absents du dessin du plan officiel **et** introuvables dans OSM — ce sont surtout des zones débutants) :

- Champagny — piste « Bergerie »
- Champagny — piste « Levasset Bas »
- Champagny — piste « Rossa »
- Champagny — piste « Roc »
- Champagny — piste « Tetras »
- Champagny — remontée « Borseliers Iii »
- Champagny — remontée « Eterlou »
- Glacier (Live 3000) — remontée « Glaciers 1 - Retour Roche de Mio »
- Glacier (Live 3000) — remontée « Glaciers 1 - Vers Live3000 »
- Montchavin-Les Coches — piste « Plan Bois »
- Montchavin-Les Coches — piste « Retour Lac Noir »
- Plagne Aime 2000 — piste « Edmond Blanchoz Bas »
- Plagne Centre — piste « Mira Bas »
- Montalbert — piste « Fornelet Bas »
- Arc 1800 — piste « 1ere Glisse 1800 »
- Arc 1800 — piste « 1ers Virages 1800 »
- Arc 1800 — piste « Maitaz »
- Arc 2000 — piste « 1ere Glisse 2000 »
- Arc 2000 — piste « Bosse de la Flamme »
- Peisey-Vallandry — remontée « 1er Virages »
- Villaroger — piste « 1ere Glisse Villaroger »

## 5. Divergences relevées et arbitrage

### Couleurs : OpenStreetMap ≠ officiel (l'officiel est retenu)

| Secteur | Piste | Couleur officielle (retenue) | Couleur dans OSM |
|---|---|---|---|
| Montchavin-Les Coches | Pelees | Noire | Bleue |
| Plagne Aime 2000 | Emile Allais | Rouge | Bleue |
| Plagne Aime 2000 | Crete Cote | Noire | Bleue |
| Montalbert | Bovet | Rouge | Bleue |
| Arc 1600 | Jardin Millerette | Verte | Bleue |
| Arc 1600 | Fond Blanc | Noire | Bleue |
| Arc 1800 | Grands Melezes | Rouge | Bleue |
| Arc 2000 | Chalets | Verte | Bleue |
| Arc 2000 | Muguet | Rouge | Noire |
| Peisey-Vallandry | Myrtilles | Rouge | Bleue |
| Peisey-Vallandry | Ours | Rouge | Bleue |
| Peisey-Vallandry | Ecureuils | Noire | Bleue |
| Villaroger | Aiguille Rouge | Rouge | Noire |

Ces écarts viennent d'erreurs ou de données anciennes dans OpenStreetMap ; ils n'ont aucun effet dans le jeu (couleur et XP officielles) ni dans les itinéraires (filtre de couleur sur la couleur officielle).

### Autres points

- **Vanoise Express** : la liste officielle le compte deux fois (une ligne par cabine, « Vanoise Express Montchavin » et « Vanoise Express Peisey »). Dans le jeu, c'est **une seule** remontée, rattachée au bonus La Plagne et utilisable dans les deux sens.
- **Funiculaire (Bourg-Saint-Maurice ↔ Arc 1600)** et **Télévillage (Peisey)** : remontées de vallée, considérées comme utilisables à la descente dans les itinéraires.
- **Remontée « Jardin Alpin » (Arc 1800)** : non reliée au reste du réseau dans les tracés (zone débutants) ; elle reste cochable.
- **Homonymes** : « Maitaz » (Arc 1800 et Peisey) et « Aiguille Rouge » (noire à Arc 2000, rouge à Villaroger) sont distinguées par secteur, comme sur la liste officielle.
- **Altitudes / longueurs** : celles de la liste officielle quand elles existent ; sinon calculées à partir du relief OSM.
- **Homonymes entre stations** : « Mont Blanc » existe à Arc 1600 et à Montchavin (La Plagne). Un tronçon de Montchavin était rattaché par erreur à la piste d'Arc 1600 (corrigé le 21/12/2026) : un tracé officiel recalé loin de son secteur est désormais écarté, et un tronçon OSM n'est associé par son nom qu'à une piste de son secteur. Même contrôle appliqué partout : seuls « Mont Blanc » (Arc 1600), « Mira » et « Verdons » (Plagne Centre) étaient concernés.
- **La Plagne verrouillée** : la zone grisée de la carte (« brouillard ») est construite autour des pistes de La Plagne ; contrôle automatique : aucun point d'une piste des Arcs / Peisey-Vallandry n'est dedans.

## 6. Point de départ : Transarc

Le groupe loge à Archeboc (Arc 1800) et **choisit lui-même** son point de départ : le **jardin d'enfants du front de neige d'Arc 1800, à côté du départ de la télécabine Transarc**. Le point « 🏠 » des itinéraires est donc le **départ de la télécabine officielle « Transarc 1 »** (secteur Arc 1800, départ 1707 m, arrivée 2108 m), qui est aussi la remontée de base du groupe. Le jardin d'enfants lui-même n'a pas de tracé dans les données officielles (zone « Espace ESF 1800 » sans géométrie) : il n'est pas cochable comme piste, seule sa position de départ sert de repère.

## 7. Ce qui n'est PAS garanti

- Les **itinéraires** sont calculés sur les tracés OSM + le plan recalé : ils sont indicatifs. Le balisage sur place et les consignes des pisteurs priment toujours.
- L'**état d'ouverture** affiché provient en direct du plan officiel (rafraîchi toutes les 5 min quand il y a du réseau) ; hors réseau, l'appli garde le dernier état connu du jour.
- Les **temps de parcours** sont des estimations (vitesse moyenne prudente selon la couleur + 2 min d'attente par remontée).
