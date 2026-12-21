// Fiche d'une piste / remontée sélectionnée sur la carte.
import type { DomainIndex } from '../data';
import { state, addLog, undoLast, toggleClosed, selectedId, showToast, closedSet, coverage } from '../store';
import { samplesOf, thirdIndices, encodeIdx, credit, COMPLETE, type Third } from '../coverage';
import { Bar } from './common';
import { xpFor, REPEAT_XP } from '../game';
import { ItemIcon, itemSubtitle, fmtNum } from './common';
import { live, LIVE_LABEL } from '../live';

export function ItemSheet({ index, onGo, plagneUnlocked }: { index: DomainIndex; onGo: (id: string) => void; plagneUnlocked: boolean }) {
  const id = selectedId.value; if (!id) return null;
  const it = index.byId.get(id); if (!it) return null;
  const count = state.value.log.filter((l) => l.id === id).length;
  const region = index.regionById.get(it.region)!;
  const locked = it.resort === 'plagne' && !plagneUnlocked;
  const cov = coverage.value?.get(id);
  const frac = cov?.frac ?? 0, complete = !!cov?.complete;
  const canPortion = it.kind === 'run' && samplesOf(it).length >= 6;
  const portion = (t: Third) => {
    const before = credit(frac);
    addLog([id], Date.now(), { p: encodeIdx(thirdIndices(it, t)) });
    const after = credit(coverage.value?.get(id)?.frac ?? 0);
    const gain = after > before ? Math.round(xpFor(it) * (after - before)) : 1;
    showToast(`${it.name} : portion ${t} ✓`, gain);
    if (navigator.vibrate) navigator.vibrate(30);
  };
  const check = () => {
    const gain = complete ? REPEAT_XP : Math.round(xpFor(it) * (1 - credit(frac)));
    addLog([id]);
    showToast(complete ? `${it.name} : encore une !` : `${it.name} débloquée !`, gain);
    if (navigator.vibrate) navigator.vibrate(complete ? 30 : [40, 40, 80]);
  };
  return (
    <div class="sheet" onClick={(e) => e.stopPropagation()}>
      <div class="sheet-grip" onClick={() => (selectedId.value = null)} />
      <div class="sheet-head">
        <ItemIcon item={it} />
        <div class="grow">
          <div class="sheet-title">{it.name}</div>
          <div class="muted">{itemSubtitle(it)} · <span style={{ color: region.color }}>{region.name}</span>{locked ? ' · 🔒 bonus' : ''}</div>
        </div>
        <button class="icon-btn" onClick={() => (selectedId.value = null)} aria-label="Fermer">✕</button>
      </div>
      <div class="facts">
        {it.top != null && <div><b>{fmtNum(it.top)} m</b><span>haut</span></div>}
        {it.bottom != null && <div><b>{fmtNum(it.bottom)} m</b><span>bas</span></div>}
        {it.length != null && <div><b>{it.length >= 1000 ? (it.length / 1000).toFixed(1) + ' km' : fmtNum(it.length) + ' m'}</b><span>longueur</span></div>}
        <div><b>+{complete ? REPEAT_XP : Math.round(xpFor(it) * (1 - credit(frac)))}</b><span>XP</span></div>
      </div>
      {live.value?.status.get(id) && <p class={`live ${live.value.status.get(id)}`}>● Officiel : {LIVE_LABEL[live.value.status.get(id)!]} <span class="muted tiny">(maj {new Date(live.value.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})</span></p>}
      {it.kind === 'run' && frac > 0 && !complete && (
        <div class="partial-box">
          <div class="row gap"><b class="grow">Déjà faite à {Math.round(frac * 100)} %</b><span class="muted small">terminée à {Math.round(COMPLETE * 100)} %</span></div>
          <Bar pct={100 * credit(frac)} color="#16a34a" />
        </div>
      )}
      {!it.lines.length && <p class="hint">Tracé non disponible sur la carte : cette piste existe sur la liste officielle, tu peux la cocher ici.</p>}
      <div class="row gap">
        <button class={`btn big grow ${complete ? 'done' : 'primary'}`} onClick={check}>{complete ? `✓ Faite ×${count} · encore !` : it.kind === 'lift' ? '✓ Je l\'ai prise' : frac > 0 ? '✓ Je l\'ai descendue en entier' : '✓ Je l\'ai descendue'}</button>
        {count > 0 && <button class="btn" onClick={() => undoLast(id)} title="Annuler la dernière">↶</button>}
      </div>
      {canPortion && (
        <div class="row gap portion" style={{ marginTop: 8 }}>
          <span class="muted small">Juste une portion :</span>
          {(['haut', 'milieu', 'bas'] as Third[]).map((t) => <button class="chip" onClick={() => portion(t)}>{t === 'haut' ? '⬆️ Haut' : t === 'milieu' ? '↔️ Milieu' : '⬇️ Bas'}</button>)}
        </div>
      )}
      <div class="row gap" style={{ marginTop: 8 }}>
        {it.lines.length > 0 && <button class="btn grow" onClick={() => onGo(id)}>🧭 Y aller</button>}
        <button class="btn grow" onClick={() => toggleClosed(id)}>{closedSet.value.has(id) ? '🔓 Rouverte' : '🚧 Fermée aujourd\'hui'}</button>
      </div>
    </div>
  );
}
