// Onglet Défis : défi du jour (commun au groupe), défis de secteur, badges.
import { useMemo } from 'preact/hooks';
import type { DomainIndex } from '../data';
import type { Stats, Badge, Challenge } from '../game';
import { dailyChallenge, sectorChallenges, dayKey } from '../game';
import { selectedId, tab } from '../store';
import { Bar, Ring } from './common';
import { VILLAGES } from '../data';
import { DRINK_LABEL } from './BarSheet';

export function Quests({ index, stats, badges }: { index: DomainIndex; stats: Stats; badges: Badge[] }) {
  const today = dayKey(Date.now());
  const daily = useMemo(() => dailyChallenge(index, today), [today]);
  const sectors = useMemo(() => sectorChallenges(index), [index]);
  const earned = badges.filter((b) => b.test(stats, index));
  const row = (c: Challenge, highlight = false) => {
    const p = c.progress(stats); const ok = p.cur >= p.max;
    const region = c.region ? index.regionById.get(c.region) : null;
    const locked = region?.resort === 'plagne' && !stats.plagne.unlocked;
    const next = c.targets?.find((t) => !(c.bar ? stats.tour.done.has(t) : stats.done.has(t)));
    const nextName = next ? (c.bar ? index.barById.get(next)?.name : index.byId.get(next)?.lines.length ? index.byId.get(next)!.name : null) : null;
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
            {!ok && next && nextName ? <button class="chip" style={{ marginTop: 6 }} onClick={() => { selectedId.value = next; tab.value = 'map'; }}>{c.bar ? 'Prochain' : 'Prochaine'} : {nextName} →</button> : null}
          </div>
        </div>
      </div>
    );
  };
  const barSectors = sectors.filter((c) => c.bar);
  const arcsSectors = sectors.filter((c) => !c.bar && index.regionById.get(c.region!)?.resort === 'arcs');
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
      {index.bars.length > 0 && <Tour index={index} stats={stats} />}
      {barSectors.length > 0 && <><h2>🍻 Défis tournée</h2>{barSectors.map((c) => row(c))}</>}
      <h2>🗺️ Défis de secteur</h2>
      {arcsSectors.map((c) => row(c))}
      <h2>🎁 Défis bonus La Plagne</h2>
      {plagneSectors.map((c) => row(c))}
    </div>
  );
}

// Tournée des bars : jauges altitude / station, villages, liste des lieux
function Tour({ index, stats }: { index: DomainIndex; stats: Stats }) {
  const t = stats.tour;
  const open = (id: string) => { selectedId.value = id; tab.value = 'map'; };
  return (
    <>
      <h2>🍺 Tournée des bars <span class="muted">{t.done.size}/{t.total}</span></h2>
      <p class="muted small">Une bière ou un vin chaud dans chaque point de vente (le joker ☕ sans alcool compte aussi). Liste officielle lesarcs.com. Avec modération !</p>
      <div class="card row gap" style={{ justifyContent: 'space-around' }}>
        {(['altitude', 'station'] as const).map((k) => (
          <div style={{ textAlign: 'center' }}>
            <Ring pct={t.cat[k].total ? (100 * t.cat[k].done) / t.cat[k].total : 0} size={74} stroke={8} color={k === 'altitude' ? '#f5b301' : '#ea580c'}><b>{t.cat[k].done}/{t.cat[k].total}</b></Ring>
            <div class="small" style={{ marginTop: 4 }}>{k === 'altitude' ? '⛰️ Altitude' : '🏘️ Station'}</div>
          </div>
        ))}
        <div style={{ textAlign: 'center' }} class="small">
          <div>{DRINK_LABEL.beer.split(' ')[0]} {t.kinds.beer}</div><div>{DRINK_LABEL.wine.split(' ')[0]} {t.kinds.wine}</div><div>☕ {t.kinds.soft}</div>
        </div>
      </div>
      {VILLAGES.map((v) => {
        const p = t.villages.get(v)!; const list = index.bars.filter((b) => b.village === v);
        return (
          <details class="card">
            <summary class="row gap" style={{ listStyle: 'none', cursor: 'pointer' }}>
              <div class="grow"><div class="card-title">{v}</div><Bar pct={p.total ? (100 * p.done) / p.total : 0} color="#f5b301" /></div>
              <span class="muted small">{p.done}/{p.total}</span><span class="chev">▾</span>
            </summary>
            <ul class="checklist" style={{ marginTop: 8 }}>
              {list.map((b) => (
                <li class={t.done.has(b.id) ? 'done' : ''} onClick={() => open(b.id)}>
                  <span class={`check ${t.done.has(b.id) ? '' : ''}`} style={t.done.has(b.id) ? { background: '#f5b301', borderColor: '#f5b301' } : {}}>{t.done.has(b.id) ? '✓' : ''}</span>
                  <div class="grow"><div>{b.name}</div><div class="muted tiny">{b.cat === 'altitude' ? '⛰️ altitude' : '🏘️ station'}</div></div>
                  <span class="chev">›</span>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}
