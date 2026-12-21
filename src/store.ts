// État local persistant (localStorage) : profil, journal des pistes faites, amis, préférences.
import { signal, computed, effect } from '@preact/signals';
import type { DomainIndex, Level } from './data';
import { CoverageTracker } from './coverage';

// p : portion parcourue (indices de tronçons, cf. coverage.ts) ; absent = piste entière.
// src : 'gps' si enregistrée automatiquement par la trace.
export interface LogEntry { id: string; t: number; p?: string; src?: 'gps' | 'manual' }
export type Theme = 'light' | 'dark' | 'game';
export interface Prefs { theme: Theme; autoTrack: boolean }
// Trace GPS du jour : [lng, lat, altitude | null, temps ms, précision m]
export type TrackPoint = [number, number, number | null, number, number];
// Tournée des bars : une boisson prise dans un point de vente (gps : validée à moins de 100 m du lieu)
export type DrinkKind = 'beer' | 'wine' | 'soft';
export interface Drink { id: string; t: number; kind: DrinkKind; gps: boolean }
export interface Friend { id: string; name: string; emoji: string; color: string; done: string[]; xp: number; pct?: number; updated: number; source: 'qr' | 'online' }
// secret : clé propre à ce téléphone pour le classement en ligne (jamais partagée par QR code).
export interface Profile { id: string; name: string; emoji: string; color: string; allowed: Level[]; secret?: string }
export interface State {
  version: 1;
  profile: Profile | null;
  log: LogEntry[];
  closed: string[]; // pistes/remontées marquées fermées à la main (évitées par les itinéraires)
  friends: Record<string, Friend>;
  challengesDone: Record<string, number>; // id défi -> date
  seenBadges: string[];
  prefs?: Prefs;
  track?: { day: string; pts: TrackPoint[] };
  drinks?: Drink[];
}

const KEY = 'arcs2k26:v1';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.version === 1) return s;
  } catch { /* ignore */ }
  return { version: 1, profile: null, log: [], closed: [], friends: {}, challengesDone: {}, seenBadges: [] };
}

export const state = signal<State>(load());
effect(() => { localStorage.setItem(KEY, JSON.stringify(state.value)); });

export const update = (fn: (s: State) => State) => { state.value = fn(state.value); };

export const prefs = computed<Prefs>(() => ({ theme: 'light', autoTrack: false, ...state.value.prefs }));
export function setPrefs(p: Partial<Prefs>) { update((s) => ({ ...s, prefs: { ...prefs.value, ...p } })); }

// Index du domaine (fixé au chargement) : nécessaire pour calculer la couverture des pistes.
export const domainIndex = signal<DomainIndex | null>(null);
export const coverage = computed(() => {
  const idx = domainIndex.value; if (!idx) return null;
  const c = new CoverageTracker(idx);
  for (const e of [...state.value.log].sort((a, b) => a.t - b.t)) if (idx.byId.has(e.id)) c.add(e.id, e.p);
  return c;
});
/** Éléments terminés (pistes couvertes à 80 % ou plus, remontées prises). */
export const doneSet = computed(() => {
  const c = coverage.value; if (!c) return new Set(state.value.log.filter((l) => !l.p).map((l) => l.id));
  return new Set([...c.entries()].filter(([, v]) => v.complete).map(([k]) => k));
});
export const closedSet = computed(() => new Set(state.value.closed));

export function createProfile(name: string, emoji: string, color: string) {
  update((s) => ({ ...s, profile: { id: uuid(), name, emoji, color, allowed: ['green', 'blue', 'red', 'black'] } }));
}
export function setProfile(p: Partial<Profile>) {
  update((s) => ({ ...s, profile: { ...s.profile!, ...p } }));
}
export function addLog(ids: string[], t = Date.now(), extra: { p?: string; src?: 'gps' | 'manual' } = {}) {
  update((s) => ({ ...s, log: [...s.log, ...ids.map((id, k) => ({ id, t: t + k, ...(extra.p ? { p: extra.p } : {}), ...(extra.src ? { src: extra.src } : {}) }))] }));
}
export function appendTrack(pts: TrackPoint[], day: string) {
  update((s) => {
    const cur = s.track && s.track.day === day ? s.track.pts : [];
    const all = cur.concat(pts);
    return { ...s, track: { day, pts: all.length > 20000 ? all.slice(-20000) : all } };
  });
}
export function undoLast(id: string) {
  update((s) => {
    const idx = s.log.map((l) => l.id).lastIndexOf(id);
    if (idx < 0) return s;
    const log = s.log.slice(); log.splice(idx, 1); return { ...s, log };
  });
}
export function clearItem(id: string) {
  update((s) => ({ ...s, log: s.log.filter((l) => l.id !== id) }));
}
export function addDrink(d: Drink) { update((s) => ({ ...s, drinks: [...(s.drinks ?? []), d] })); }
export function undoDrink(id: string) {
  update((s) => { const list = s.drinks ?? []; const k = list.map((d) => d.id).lastIndexOf(id); if (k < 0) return s; const drinks = list.slice(); drinks.splice(k, 1); return { ...s, drinks }; });
}
export function toggleClosed(id: string) {
  update((s) => ({ ...s, closed: s.closed.includes(id) ? s.closed.filter((x) => x !== id) : [...s.closed, id] }));
}
export function upsertFriend(f: Friend) {
  update((s) => {
    const prev = s.friends[f.id];
    if (prev && prev.updated > f.updated) return s;
    return { ...s, friends: { ...s.friends, [f.id]: f } };
  });
}
export function removeFriend(id: string) {
  update((s) => { const friends = { ...s.friends }; delete friends[id]; return { ...s, friends }; });
}
export function markChallenge(id: string) {
  update((s) => (s.challengesDone[id] ? s : { ...s, challengesDone: { ...s.challengesDone, [id]: Date.now() } }));
}
export function markBadgesSeen(ids: string[]) {
  update((s) => ({ ...s, seenBadges: [...new Set([...s.seenBadges, ...ids])] }));
}
export function exportBackup() { return JSON.stringify(state.value); }
export function importBackup(json: string) { const s = JSON.parse(json); if (s.version !== 1) throw new Error('Format inconnu'); state.value = s; }

// UI éphémère
export type Tab = 'map' | 'regions' | 'quests' | 'group' | 'me';
export const tab = signal<Tab>('map');
export const selectedId = signal<string | null>(null);
export const toast = signal<{ text: string; xp?: number; key: number } | null>(null);
export function showToast(text: string, xp?: number) { toast.value = { text, xp, key: Date.now() }; }
export const focusRegion = signal<string | null>(null);
