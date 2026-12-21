-- Arcs 2k26 : classement en ligne (Supabase). Idempotent : peut être rejoué sans risque.
-- Lecture publique du classement (pseudo, emoji, couleur, XP, % et pistes faites ; JAMAIS de position GPS).
-- Écriture uniquement via la fonction save_player, protégée par une clé secrète propre à chaque téléphone :
-- personne ne peut modifier ou effacer le score d'un autre, même avec la clé « anon » publique.

create table if not exists public.players (
  id uuid primary key,
  group_code text not null check (char_length(group_code) between 1 and 40),
  name text not null check (char_length(name) between 1 and 20),
  emoji text check (char_length(emoji) <= 16),
  color text check (char_length(color) <= 16),
  xp integer not null default 0 check (xp >= 0),
  pct real not null default 0 check (pct between 0 and 100),
  done text check (char_length(done) <= 200),
  updated_at timestamptz not null default now()
);
create index if not exists players_group on public.players (group_code);

-- Clés des joueurs (empreinte SHA-256) : aucune politique => illisible et non modifiable depuis l'appli.
create table if not exists public.player_keys (
  id uuid primary key references public.players (id) on delete cascade,
  key_hash text not null
);

alter table public.players enable row level security;
alter table public.player_keys enable row level security;

-- Anciennes politiques (version précédente de la doc) : écriture directe interdite désormais.
drop policy if exists "inscription" on public.players;
drop policy if exists "mise à jour" on public.players;
drop policy if exists "lecture du groupe" on public.players;
create policy "lecture du groupe" on public.players for select to anon, authenticated using (true);

-- Droits explicites : on retire tout (y compris TRUNCATE, qui contourne la sécurité ligne à ligne) puis on
-- n'accorde que la lecture. Les droits par défaut d'un projet Supabase varient selon sa date de création.
revoke all on public.players from anon, authenticated;
grant select on public.players to anon, authenticated;
revoke all on public.player_keys from anon, authenticated;

create or replace function public.save_player(
  p_id uuid, p_secret text, p_group text, p_name text, p_emoji text, p_color text, p_xp integer, p_pct real, p_done text
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h text := encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex');
  known text;
begin
  if char_length(coalesce(p_secret, '')) < 16 then raise exception 'clé invalide'; end if;
  select key_hash into known from player_keys where id = p_id;
  if known is null then
    -- premier envoi de ce joueur : on enregistre sa clé
    if exists (select 1 from players where id = p_id) then raise exception 'joueur déjà enregistré'; end if;
    insert into players (id, group_code, name, emoji, color, xp, pct, done, updated_at)
      values (p_id, p_group, p_name, p_emoji, p_color, p_xp, p_pct, p_done, now());
    insert into player_keys (id, key_hash) values (p_id, h);
  elsif known <> h then
    raise exception 'clé incorrecte';
  else
    update players set group_code = p_group, name = p_name, emoji = p_emoji, color = p_color,
      xp = p_xp, pct = p_pct, done = p_done, updated_at = now() where id = p_id;
  end if;
end $$;

revoke all on function public.save_player(uuid, text, text, text, text, text, integer, real, text) from public;
grant execute on function public.save_player(uuid, text, text, text, text, text, integer, real, text) to anon, authenticated;
