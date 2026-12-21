// Onglet Régions : chaque secteur se remplit, total des Arcs + bonus La Plagne.
import { useState } from 'preact/hooks';
import type { DomainIndex } from '../data';
import type { Stats } from '../game';
import { xpFor } from '../game';
import { addLog, clearItem, selectedId, tab, focusRegion, showToast } from '../store';
import { Ring, Bar, ItemIcon, itemSubtitle } from './common';

export function Regions({ index, stats }: { index: DomainIndex; stats: Stats }) {
  const [open, setOpen] = useState<string | null>(null);
  const card = (rid: string) => {
    const r = index.regionById.get(rid)!; const p = stats.regions.get(rid)!;
    const locked = r.resort === 'plagne' && !stats.plagne.unlocked;
    const items = index.itemsByRegion.get(rid)!;
    return (
      <div class={`card region ${locked ? 'locked' : ''}`} key={rid}>
        <div class="row gap" onClick={() => setOpen(open === rid ? null : rid)}>
          <Ring pct={p.pct} color={r.color} size={58}><b>{Math.floor(p.pct)}%</b></Ring>
          <div class="grow">
            <div class="card-title">{locked ? '🔒 ' : ''}{r.name}</div>
            <div class="muted">{p.runsDone}/{p.runs} pistes · {p.liftsDone}/{p.lifts} remontées</div>
            <Bar pct={p.pct} color={r.color} />
          </div>
          <span class="chev">{open === rid ? '▾' : '▸'}</span>
        </div>
        {open === rid && (
          <>
            <div class="row gap" style={{ margin: '10px 0' }}>
              <button class="chip" onClick={() => { focusRegion.value = rid; tab.value = 'map'; }}>🗺️ Voir sur la carte</button>
            </div>
            <ul class="checklist">
              {items.map((it) => {
                const done = stats.done.has(it.id); const part = stats.partial.get(it.id);
                return (
                  <li class={done ? 'done' : ''}>
                    <button class={`check ${part ? 'part' : ''}`} aria-label="Cocher" onClick={() => { if (done) { if (confirm(`Décocher ${it.name} ?`)) clearItem(it.id); } else { addLog([it.id]); showToast(`${it.name} débloquée !`, xpFor(it)); } }}>{done ? '✓' : part ? `${Math.round(part * 100)}` : ''}</button>
                    <ItemIcon item={it} />
                    <div class="grow" onClick={() => { if (it.lines.length) { selectedId.value = it.id; tab.value = 'map'; } }}>
                      <div>{it.name}</div><div class="muted small">{itemSubtitle(it)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    );
  };
  const arcs = index.domain.regions.filter((r) => r.resort === 'arcs');
  const plagne = index.domain.regions.filter((r) => r.resort === 'plagne');
  return (
    <div class="page">
      <div class="hero">
        <Ring pct={stats.arcs.pct} size={120} stroke={10} color="#1e6fd9"><div><b class="xl">{stats.arcs.pct.toFixed(1)}%</b><div class="muted small">Les Arcs</div></div></Ring>
        <div>
          <div class="muted">Domaine Les Arcs / Peisey-Vallandry</div>
          <div class="big-num">{stats.arcs.done}<span class="muted">/{stats.arcs.total}</span></div>
          <div class="muted small">pistes et remontées officielles</div>
          <div class="pill" style={{ marginTop: 8 }}>🎁 Bonus La Plagne : {stats.plagne.unlocked ? `${stats.plagne.pct.toFixed(1)} %` : 'verrouillé'}</div>
        </div>
      </div>
      <h2>Les Arcs</h2>
      {arcs.map((r) => card(r.id))}
      <h2>🎁 Bonus La Plagne {stats.plagne.unlocked ? '' : '🔒'}</h2>
      {!stats.plagne.unlocked && <p class="hint">Prends le Vanoise Express (ou coche n'importe quoi à La Plagne) pour débloquer le bonus. La Plagne ne compte pas dans ton pourcentage principal.</p>}
      {plagne.map((r) => card(r.id))}
    </div>
  );
}
