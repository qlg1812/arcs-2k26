// Échange de progression entre skieurs : format compact (bitset) pour QR code et synchro en ligne.
import type { DomainIndex } from './data';
import type { Friend, Profile } from './store';

const PREFIX = 'A2K26';
const order = (idx: DomainIndex) => idx.domain.items.map((i) => i.id).sort();

export function encodeDone(idx: DomainIndex, done: Set<string>): string {
  const ids = order(idx); const bytes = new Uint8Array(Math.ceil(ids.length / 8));
  ids.forEach((id, k) => { if (done.has(id)) bytes[k >> 3] |= 1 << (k & 7); });
  let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeDone(idx: DomainIndex, b64: string): string[] {
  const ids = order(idx); const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const out: string[] = []; ids.forEach((id, k) => { if (k >> 3 < s.length && s.charCodeAt(k >> 3) & (1 << (k & 7))) out.push(id); });
  return out;
}
export function encodeCard(idx: DomainIndex, p: Profile, done: Set<string>, xp: number) {
  const clean = (x: string) => x.replace(/\|/g, ' ');
  return [PREFIX, p.id, clean(p.name), p.emoji, p.color, xp, encodeDone(idx, done), Date.now()].join('|');
}
export function decodeCard(idx: DomainIndex, text: string): Friend | null {
  const parts = text.split('|');
  if (parts[0] !== PREFIX || parts.length < 8) return null;
  const [, id, name, emoji, color, xp, bits, t] = parts;
  return { id, name, emoji, color, xp: Number(xp) || 0, done: decodeDone(idx, bits), updated: Number(t) || Date.now(), source: 'qr' };
}
