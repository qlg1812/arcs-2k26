# Activer le classement en ligne (Supabase, gratuit)

Sans cette étape, l'appli marche entièrement, et le groupe se compare par **QR code**. Avec elle, le classement se met à jour tout seul dès qu'il y a du réseau.

## 1. Créer la base (5 min)
1. Crée un compte sur https://supabase.com (gratuit), puis **New project** (région : Europe).
2. Menu **SQL Editor** → colle et exécute :

```sql
create table if not exists players (
  id uuid primary key,
  group_code text not null,
  name text not null,
  emoji text,
  color text,
  xp integer default 0,
  done text,                -- pistes cochées, format compact
  updated_at timestamptz default now()
);
create index if not exists players_group on players (group_code);
alter table players enable row level security;
create policy "lecture du groupe" on players for select using (true);
create policy "inscription" on players for insert with check (true);
create policy "mise à jour" on players for update using (true);
```

3. Menu **Project Settings → API** : note l'**URL** du projet et la clé **anon public**.

## 2. Brancher l'appli
Dans le dépôt GitHub : **Settings → Secrets and variables → Actions**
- onglet *Secrets* : `VITE_SUPABASE_URL` = l'URL, `VITE_SUPABASE_ANON_KEY` = la clé anon ;
- onglet *Variables* (facultatif) : `VITE_GROUP_CODE` = un code de groupe (par défaut `arcs2k26`).

Relance ensuite les workflows (onglet **Actions**) : le nouvel APK et la web app intègrent le classement en ligne.

## Ce qui est partagé
Pseudo, emoji, couleur, XP et la liste des pistes cochées. **Jamais la position GPS.** La clé « anon » est publique par nature : ne mets rien de confidentiel dans les pseudos.
