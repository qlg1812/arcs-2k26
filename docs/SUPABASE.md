# Classement en ligne (Supabase, gratuit)

Sans cette étape, l'appli marche entièrement et le groupe se compare par **QR code**. Avec elle, le classement se met à jour tout seul dès qu'il y a du réseau : quelques secondes après chaque nouvelle piste, toutes les 5 minutes, et au retour du réseau.

## Ce qui est partagé
Pseudo, emoji, couleur, XP, % du domaine et la liste des pistes faites. **Jamais la position GPS ni la trace.**

## Sécurité
- La base est créée par [`supabase/schema.sql`](../supabase/schema.sql), qu'on peut rejouer sans risque.
- **Lecture** du classement : publique pour l'appli.
- **Écriture** : uniquement par la fonction `save_player`. Chaque téléphone tire au hasard une clé secrète au premier envoi, et la base n'en garde que l'empreinte SHA-256.
  - Personne ne peut modifier ou effacer le score d'un autre, même avec la clé « anon », qui est publique par nature.
  - La table des clés n'est lisible par personne.
- Droits explicites : le public n'a que la lecture. Les droits par défaut de Supabase autorisaient TRUNCATE, qui contourne la sécurité ligne à ligne : retiré.
- Testé sur PostgreSQL 16 et sur le serveur Supabase :
  - mise à jour refusée avec une mauvaise clé ;
  - écriture directe dans la table refusée ;
  - lecture des clés refusée ;
  - pseudo de plus de 20 caractères refusé.
- **Sauvegarde** : l'export de « Moi › Sauvegarde » contient la clé. Restaurer une sauvegarde sur un nouveau téléphone garde donc ta place dans le classement.

## État
**Activé le 21/12/2026** : projet Supabase `arcs-2k26` (région eu-west-1), groupe `arcs2k26`. Testé de bout en bout sur le vrai serveur : inscription, mise à jour, mauvaise clé refusée, écritures directes refusées, deux téléphones simulés qui se voient dans le classement.

## Mise en place (pour référence)
1. Crée un projet Supabase gratuit (région Europe), puis exécute `supabase/schema.sql` dans le **SQL Editor**.
2. Renseigne l'URL du projet et la clé **anon public** (*Project Settings › API*) dans `src/config.ts`. On peut aussi les passer en variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` au moment du build.
3. Pousse sur `main` : l'APK et la version web sont republiés avec le classement en ligne.

Un projet Supabase gratuit est mis en pause après 7 jours sans activité. Il se réveille depuis le tableau de bord Supabase.
