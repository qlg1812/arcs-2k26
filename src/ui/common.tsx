import type { ComponentChildren } from 'preact';
import type { Item, Level } from '../data';
import { LEVEL_COLORS, LEVEL_NAMES } from '../data';

export function Ring({ pct, size = 56, stroke = 6, color = '#5ad1ff', children }: { pct: number; size?: number; stroke?: number; color?: string; children?: ComponentChildren }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  return (
    <div class="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.12)" stroke-width={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} stroke-width={stroke} fill="none" stroke-linecap="round"
          stroke-dasharray={`${(c * Math.min(100, pct)) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .6s ease' }} />
      </svg>
      <div class="ring-in">{children}</div>
    </div>
  );
}
export function Bar({ pct, color = '#5ad1ff' }: { pct: number; color?: string }) {
  return <div class="bar"><div style={{ width: `${Math.min(100, pct)}%`, background: color }} /></div>;
}
export function LevelDot({ level }: { level: Level | null }) {
  return <span class="dot" style={{ background: level ? LEVEL_COLORS[level] : '#fff', boxShadow: level === 'black' ? 'inset 0 0 0 2px #333' : undefined }} />;
}
export function ItemIcon({ item }: { item: Item }) {
  if (item.kind === 'run') return <LevelDot level={item.level} />;
  const t = item.liftType ?? '';
  const icon = /GONDOLA|FUNITEL|CABRIOLET/.test(t) ? '🚡' : /TRAM/.test(t) ? '🚠' : /FUNICULAR/.test(t) ? '🚞' : /CHAIRLIFT/.test(t) ? '💺' : '⤴️';
  return <span class="lift-ico">{icon}</span>;
}
export const itemSubtitle = (it: Item) => (it.kind === 'run' ? `Piste ${LEVEL_NAMES[it.level!].toLowerCase()}` : it.liftLabel ?? 'Remontée');
export const fmtMin = (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`);
export const fmtNum = (n: number) => Math.round(n).toLocaleString('fr-FR');
