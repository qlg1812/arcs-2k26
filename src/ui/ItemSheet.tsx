// Fiche d'une piste / remontée sélectionnée sur la carte.
import type { DomainIndex } from '../data';
import { state, addLog, undoLast, toggleClosed, selectedId, showToast, closedSet } from '../store';
import { xpFor, REPEAT_XP } from '../game';
import { ItemIcon, itemSubtitle, fmtNum } from './common';
import { live, LIVE_LABEL } from '../live';

export function ItemSheet({ index, onGo, plagneUnlocked }: { index: DomainIndex; onGo: (id: string) => void; plagneUnlocked: boolean }) {
  const id = selectedId.value; if (!id) return null;
  const it = index.byId.get(id); if (!it) return null;
  const count = state.value.log.filter((l) => l.id === id).length;
  const region = index.regionById.get(it.region)!;
  const locked = it.resort === 'plagne' && !plagneUnlocked;
  const check = () => {
    const gain = count ? REPEAT_XP : xpFor(it);
    addLog([id]);
    showToast(count ? `${it.name} : encore une !` : `${it.name} débloquée !`, gain);
    if (navigator.vibrate) navigator.vibrate(count ? 30 : [40, 40, 80]);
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
        <div><b>+{count ? REPEAT_XP : xpFor(it)}</b><span>XP</span></div>
      </div>
      {live.value?.status.get(id) && <p class={`live ${live.value.status.get(id)}`}>● Officiel : {LIVE_LABEL[live.value.status.get(id)!]} <span class="muted tiny">(maj {new Date(live.value.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})</span></p>}
      {!it.lines.length && <p class="hint">Tracé non disponible sur la carte : cette piste existe sur la liste officielle, tu peux la cocher ici.</p>}
      <div class="row gap">
        <button class={`btn big grow ${count ? 'done' : 'primary'}`} onClick={check}>{count ? `✓ Faite ×${count} · encore !` : it.kind === 'lift' ? '✓ Je l\'ai prise' : '✓ Je l\'ai descendue'}</button>
        {count > 0 && <button class="btn" onClick={() => undoLast(id)} title="Annuler la dernière">↶</button>}
      </div>
      <div class="row gap" style={{ marginTop: 8 }}>
        {it.lines.length > 0 && <button class="btn grow" onClick={() => onGo(id)}>🧭 Y aller</button>}
        <button class="btn grow" onClick={() => toggleClosed(id)}>{closedSet.value.has(id) ? '🔓 Rouverte' : '🚧 Fermée aujourd\'hui'}</button>
      </div>
    </div>
  );
}
