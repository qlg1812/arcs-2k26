# Arcs 2k26 ⛷️

Le domaine **Les Arcs / Peisey-Vallandry** en mode jeu vidéo : chaque piste et chaque remontée prise se coche et « s'allume » sur la carte. Le but : remplir les 5 secteurs. **La Plagne** est un bonus, à débloquer en prenant le Vanoise Express.

## Fonctions
- **Carte** hors ligne des 167 pistes et remontées officielles des Arcs, plus les 215 de La Plagne en bonus. Les éléments non faits restent ternes, ceux qui sont faits s'illuminent. Relief en ligne, mis en cache.
- **Régions** : jauge de remplissage par secteur (Arc 1600, Arc 1800, Arc 2000, Peisey-Vallandry, Villaroger), total du domaine et bonus La Plagne.
- **XP, niveaux et badges** : une noire rapporte plus qu'une verte, avec des bonus de dénivelé, « Toutes les noires », « Grand tour », « Le toit des Arcs »…
- **Défis** : un défi du jour, le même pour tout le groupe, et des défis de secteur.
- **Itinéraires A → B** : départ depuis ta position GPS, le logement ou un point touché sur la carte. Arrivée sur une piste ou une remontée touchée. Tu coches les **couleurs autorisées**.
- **État officiel des pistes en direct**, quand il y a du réseau : les pistes fermées sont évitées par les itinéraires.
- **Enregistrement automatique** (activable dans *Moi*) : la trace GPS reconnaît toute seule les remontées prises et les pistes descendues, même en partie. Dans l'APK, ça marche écran éteint (notification permanente). Sur iPhone / navigateur, seulement appli ouverte.
- **Portions de pistes** : une piste compte comme faite quand 80 % de son dénivelé a été parcouru, en une ou plusieurs fois. Saisie manuelle possible (Haut / Milieu / Bas).
- **Thème clair ou sombre** au choix.
- **GPS** : propose de cocher la piste sur laquelle tu te trouves.
- **Stats et historique** jour par jour : descentes, dénivelé, km.
- **Groupe** : classement par **QR code**, sans réseau, ou **en ligne** via Supabase, synchronisé automatiquement et protégé par une clé par téléphone ([docs/SUPABASE.md](docs/SUPABASE.md)).
- **Affichage** : clair (plan des pistes), sombre ou **jeu vidéo**. Carte orientée comme le plan officiel (vue depuis la vallée). **La Plagne** reste sous un brouillard tant que le Vanoise Express n'a pas été pris.

## Installer
- **Android (APK)** : onglet *Releases* du dépôt → `apk-latest` → `arcs-2k26.apk`. Ouvre-le sur le téléphone et autorise l'installation. Les mises à jour s'installent par-dessus sans perdre la progression.
- **iPhone, et Android sans APK** : ouvre **https://qlg1812.github.io/arcs-2k26/** dans Safari (ou Chrome), puis *Partager → Sur l'écran d'accueil*. Elle fonctionne ensuite hors ligne.

## Données et vérification
L'**officiel fait foi** : la liste du plan interactif officiel Paradiski, recoupée avec lesarcs.com et la-plagne.com. Les tracés GPS viennent d'OpenStreetMap (ODbL). Voir le **[rapport de vérification](docs/VERIFICATION.md)**. Les copies brutes des sources officielles ne sont pas publiées : voir [data/official/README.md](data/official/README.md) pour les retélécharger.

```
npm run data:osm -- <dossier des exports OpenSkiMap>   # extrait Paradiski des exports mondiaux
npm run data:official                                  # liste officielle lesarcs.com (contrôle)
npm run data:build                                     # fusion officiel + OSM, graphe d'itinéraires
npm run data:verify                                    # régénère docs/VERIFICATION.md
```

## Développement
```
npm install
npm run dev        # http://localhost:5173
npm test           # tests (dont totaux officiels et itinéraires)
npm run build && npx cap sync android   # APK : voir .github/workflows/android.yml
```

**Signature de l'APK** : la clé est dans le dépôt uniquement sous forme chiffrée (`android/app/arcs2k26.keystore.enc`, AES-256 + PBKDF2). La CI la déchiffre avec le secret GitHub `ANDROID_KEYSTORE_KEY` (mot de passe aléatoire de 32 caractères) et lit `ANDROID_KEYSTORE_PASSWORD`. En local : `openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 -in android/app/arcs2k26.keystore.enc -out android/app/arcs2k26.keystore` puis exporter `ANDROID_KEYSTORE_PASSWORD`.

Carte : © contributeurs OpenStreetMap (ODbL), via OpenSkiMap. Relief : Terrarium / AWS Open Data.

Arcs 2k26 n'est pas une application officielle des stations. Itinéraires indicatifs : le balisage et les pisteurs priment toujours.
