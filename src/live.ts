// État d'ouverture officiel en direct (plan interactif Paradiski / Lumiplan), rafraîchi toutes les 5 min
// quand il y a du réseau. Hors ligne : on garde le dernier état connu du jour.
import { signal } from '@preact/signals';
import type { DomainIndex } from './data';
import { dayKey } from './game';

export type LiveState = 'open' | 'closed' | 'soon' | 'off';
export interface Live { at: number; status: Map<string, LiveState> }
export const live = signal<Live | null>(null);
export const LIVE_LABEL: Record<LiveState, string> = { open: 'Ouverte', closed: 'Fermée', soon: 'Ouverture prévue', off: 'Hors saison' };

const KEY = 'arcs2k26:live';
const map = (s: string | null | undefined): LiveState => (s === 'OPEN' ? 'open' : s === 'FORECAST' ? 'soon' : s === 'OUT_OF_PERIOD' ? 'off' : 'closed');

function apply(idx: DomainIndex, raw: { items: { id: number; openingStatus?: string }[] }, at: number) {
  const byOid = new Map(raw.items.map((i) => [i.id, i.openingStatus]));
  const status = new Map<string, LiveState>();
  for (const it of idx.domain.items) {
    const st = it.oid.map((o) => byOid.get(o)).find((x) => x);
    if (st) status.set(it.id, map(st));
  }
  live.value = { at, status };
}
export function startLive(idx: DomainIndex) {
  try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && dayKey(c.at) === dayKey(Date.now())) apply(idx, c.raw, c.at); } catch { /* ignore */ }
  const load = async () => {
    if (!navigator.onLine) return;
    try {
      const res = await fetch(idx.domain.meta.liveStatus.url, { cache: 'no-store' });
      if (!res.ok) return;
      const raw = await res.json(); const at = Date.now();
      localStorage.setItem(KEY, JSON.stringify({ at, raw: { items: raw.items.map((i: any) => ({ id: i.id, openingStatus: i.openingStatus })) } }));
      apply(idx, raw, at);
    } catch { /* hors réseau : on garde l'état précédent */ }
  };
  load();
  const id = setInterval(load, 5 * 60 * 1000);
  window.addEventListener('online', load);
  return () => { clearInterval(id); window.removeEventListener('online', load); };
}
/** Éléments à éviter dans les itinéraires : fermés selon l'officiel (données du jour). */
export function liveClosed(): Set<string> {
  const l = live.value; const out = new Set<string>();
  if (!l || dayKey(l.at) !== dayKey(Date.now())) return out;
  // Avant l'ouverture (ou domaine fermé), tout est « fermé » : on n'évite rien dans ce cas.
  const open = [...l.status.values()].filter((s) => s === 'open').length;
  if (open < 10) return out;
  for (const [id, s] of l.status) if (s === 'closed' || s === 'off') out.add(id);
  return out;
}
