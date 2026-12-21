// Onglet Défis : défi du jour (commun au groupe), défis de secteur, badges.
import { useMemo } from 'preact/hooks';
import type { DomainIndex } from '../data';
import type { Stats, Badge, Challenge } from '../game';
import { dailyChallenge, sectorChallenges, dayKey } from '../game';
import { selectedId, tab } from '../store';
import { Bar } from './common';

export function Quests({ index, stats, badges }: { index: DomainIndex; stats: Stats; badges: Badge[] }) {
  const today = dayKey(Date.now());
  const daily = useMemo(() => dailyChallenge(index, today), [today]);
  const sectors = useMemo(() => sectorChallenges(index), [index]);
  const earned = badges.filter((b) => b.test(stats, index));
  const row = (c: Challenge, highlight = false) => {
    const p = c.progress(stats); const ok = p.cur >= p.max;
    const region = c.region ? index.regionById.get(c.region) : null;
    const locked = region?.resort === 'plagne' && !stats.plagne.unlocked;
    const next = c.targets?.find((t) => !stats.done.has(t));
    return (
      <div class={`card quest ${ok ? 'ok' : ''} ${highlight ? 'daily' : ''} ${locked ? 'locked' : ''}`}>
        <div class="row gap">
          <span class="big-ico">{ok ? '🏆' : c.icon}</span>
          <div class="grow">
            <div class="card-title">{c.title}</div>
            <div class="muted small">{c.desc}{region ? ` · ${region.name}` : ''}</div>
            <Bar pct={(100 * p.cur) / p.max} color={ok ? '#18c964' : region?.color ?? '#ffd166'} />
            <div class="row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <span class="muted small">{Math.round(p.cur).toLocaleString('fr')}/{p.max.toLocaleString('fr')}</span>
              <span class="pill small">+{Math.round(c.xp)} XP</span>
            </div>
            {!ok && next && index.byId.get(next)?.lines.length ? <button class="chip" style={{ marginTop: 6 }} onClick={() => { selectedId.value = next; tab.value = 'map'; }}>Prochaine : {index.byId.get(next)!.name} →</button> : null}
          </div>
        </div>
      </div>
    );
  };
  const arcsSectors = sectors.filter((c) => index.regionById.get(c.region!)?.resort === 'arcs');
  const plagneSectors = sectors.filter((c) => index.regionById.get(c.region!)?.resort === 'plagne');
  return (
    <div class="page">
      <h2>☀️ Défi du jour</h2>
      <p class="muted small">Le même pour toute la bande, renouvelé chaque matin.</p>
      {row(daily, true)}
      <h2>🏅 Badges <span class="muted">{earned.length}/{badges.filter((b) => !b.secret || b.test(stats, index)).length}</span></h2>
      <div class="badges">
        {badges.filter((b) => !b.secret || b.test(stats, index)).map((b) => {
          const ok = b.test(stats, index);
          return <div class={`badge ${ok ? 'ok' : ''}`} title={b.desc}><div class="badge-ico">{ok ? b.icon : '❔'}</div><div class="small">{b.name}</div><div class="muted tiny">{b.desc}</div></div>;
        })}
      </div>
      <h2>🗺️ Défis de secteur</h2>
      {arcsSectors.map((c) => row(c))}
      <h2>🎁 Défis bonus La Plagne</h2>
      {plagneSectors.map((c) => row(c))}
    </div>
  );
}
