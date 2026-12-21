// Classement en ligne (optionnel) via Supabase. Inactif tant que VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
// ne sont pas fournis au build (voir docs/SUPABASE.md). Les données échangées : pseudo, emoji, couleur, XP,
// et la liste compacte des pistes faites. Rien d'autre (pas de position GPS).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DomainIndex } from './data';
import type { Friend, Profile } from './store';
import { encodeDone, decodeDone } from './share';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const GROUP = (import.meta.env.VITE_GROUP_CODE as string | undefined) ?? 'arcs2k26';
export const onlineAvailable = !!(URL && KEY);
let client: SupabaseClient | null = null;
const db = () => (client ??= createClient(URL!, KEY!, { auth: { persistSession: false } }));

export async function pushMe(idx: DomainIndex, p: Profile, done: Set<string>, xp: number) {
  if (!onlineAvailable) return;
  const { error } = await db().from('players').upsert({ id: p.id, group_code: GROUP, name: p.name, emoji: p.emoji, color: p.color, xp, done: encodeDone(idx, done), updated_at: new Date().toISOString() });
  if (error) throw error;
}
export async function pullGroup(idx: DomainIndex, myId: string): Promise<Friend[]> {
  if (!onlineAvailable) return [];
  const { data, error } = await db().from('players').select('id,name,emoji,color,xp,done,updated_at').eq('group_code', GROUP).neq('id', myId).limit(50);
  if (error) throw error;
  return (data ?? []).map((r: any) => ({ id: r.id, name: r.name, emoji: r.emoji, color: r.color, xp: r.xp, done: decodeDone(idx, r.done), updated: Date.parse(r.updated_at), source: 'online' as const }));
}
