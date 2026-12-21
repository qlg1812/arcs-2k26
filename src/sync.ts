// Classement en ligne (optionnel) via Supabase. Inactif tant que l'URL et la clé « anon » ne sont pas
// renseignées (src/config.ts ou variables VITE_*). Données échangées : pseudo, emoji, couleur, XP, % du domaine
// et la liste compacte des pistes faites. Jamais la position GPS.
// Écriture via la fonction save_player (supabase/schema.sql) : chaque téléphone a sa clé secrète, personne
// d'autre ne peut modifier son score.
import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DomainIndex } from './data';
import type { Stats } from './game';
import { state, setProfile, upsertFriend, type Friend, type Profile } from './store';
import { encodeDone, decodeDone } from './share';
import * as cfg from './config';

const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || cfg.SUPABASE_URL;
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || cfg.SUPABASE_ANON_KEY;
export const GROUP = (import.meta.env.VITE_GROUP_CODE as string | undefined) || cfg.GROUP_CODE;
export const onlineAvailable = !!(URL && KEY);
let client: SupabaseClient | null = null;
const db = () => (client ??= createClient(URL!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } }));

export const syncStatus = signal<{ at: number | null; error: string | null; busy: boolean }>({ at: null, error: null, busy: false });

function secretOf(p: Profile): string {
  if (p.secret) return p.secret;
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  const s = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  setProfile({ secret: s });
  return s;
}
export async function pushMe(idx: DomainIndex, p: Profile, done: Set<string>, xp: number, pct: number) {
  if (!onlineAvailable) return;
  const { error } = await db().rpc('save_player', {
    p_id: p.id, p_secret: secretOf(p), p_group: GROUP, p_name: p.name, p_emoji: p.emoji, p_color: p.color,
    p_xp: Math.round(xp), p_pct: Math.round(pct * 100) / 100, p_done: encodeDone(idx, done),
  });
  if (error) throw new Error(error.message);
}
export async function pullGroup(idx: DomainIndex, myId: string): Promise<Friend[]> {
  if (!onlineAvailable) return [];
  const { data, error } = await db().from('players').select('id,name,emoji,color,xp,pct,done,updated_at').eq('group_code', GROUP).neq('id', myId).order('updated_at', { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ id: r.id, name: r.name, emoji: r.emoji, color: r.color, xp: r.xp, pct: r.pct, done: r.done ? decodeDone(idx, r.done) : [], updated: Date.parse(r.updated_at), source: 'online' as const }));
}
/** Envoie puis récupère le classement. Silencieux hors réseau. */
export async function syncNow(idx: DomainIndex, stats: Stats) {
  const p = state.value.profile; if (!onlineAvailable || !p || !navigator.onLine || syncStatus.value.busy) return 0;
  syncStatus.value = { ...syncStatus.value, busy: true };
  try {
    await pushMe(idx, p, stats.done, stats.xp, stats.arcs.pct);
    const fs = await pullGroup(idx, p.id); fs.forEach(upsertFriend);
    syncStatus.value = { at: Date.now(), error: null, busy: false };
    return fs.length;
  } catch (e: any) {
    syncStatus.value = { ...syncStatus.value, error: e?.message ?? String(e), busy: false };
    throw e;
  }
}
/** Synchro automatique : quelques secondes après chaque nouvelle piste, toutes les 5 min, et au retour du réseau. */
export function useAutoSync(idx: DomainIndex, stats: Stats) {
  useEffect(() => {
    if (!onlineAvailable) return;
    const id = setTimeout(() => syncNow(idx, stats).catch(() => {}), 4000);
    return () => clearTimeout(id);
  }, [stats.xp, stats.done.size, state.value.profile?.name, state.value.profile?.emoji, state.value.profile?.color]);
  useEffect(() => {
    if (!onlineAvailable) return;
    const run = () => syncNow(idx, latest.stats).catch(() => {});
    const id = setInterval(run, 5 * 60 * 1000);
    window.addEventListener('online', run);
    return () => { clearInterval(id); window.removeEventListener('online', run); };
  }, []);
  latest.stats = stats;
}
const latest: { stats: Stats } = { stats: null as any };
