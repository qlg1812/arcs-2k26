// Fiche d'un point de vente (tournée des bars) : bière, vin chaud ou joker sans alcool.
import type { DomainIndex } from '../data';
import type { Router } from '../routing';
import { state, addDrink, undoDrink, selectedId, showToast, type DrinkKind } from '../store';
import { BAR_XP } from '../game';

export const GPS_RADIUS = 100; // m
export const DRINK_LABEL: Record<DrinkKind, string> = { beer: '🍺 Bière', wine: '🍷 Vin chaud', soft: '☕ Joker sans alcool' };
const distM = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => Math.hypot((a.lng - b.lng) * 78000, (a.lat - b.lat) * 111000);

export function BarSheet({ index, router, me, onGo }: { index: DomainIndex; router: Router; me: { lng: number; lat: number; acc: number } | null; onGo: (id: string) => void }) {
  const id = selectedId.value; const b = id ? index.barById.get(id) : null; if (!b) return null;
  const mine = (state.value.drinks ?? []).filter((d) => d.id === b.id);
  const d = me ? distM(me, b) : null;
  const near = d != null && d <= GPS_RADIUS + Math.min(me!.acc, 50);
  const drink = (kind: DrinkKind) => {
    if (!near && !confirm(me ? `Tu es à ${Math.round(d!)} m du ${b.name}. Valider quand même ? (marqué « sans GPS »)` : `GPS coupé : valider quand même ? (marqué « sans GPS »)`)) return;
    addDrink({ id: b.id, t: Date.now(), kind, gps: near });
    showToast(mine.length ? `${b.name} : à la tienne !` : `${b.name} validé !`, mine.length ? undefined : BAR_XP[b.cat]);
    if (navigator.vibrate) navigator.vibrate([40, 40, 80]);
  };
  const go = () => { const n = router.nearestNode(b.lng, b.lat, { maxMeters: 400 }); const ref = n ? router.nodeRef(n.node) : null; if (ref && index.byId.has(ref)) onGo(ref); else showToast('Pas de piste proche pour un itinéraire'); };
  return (
    <div class="sheet" onClick={(e) => e.stopPropagation()}>
      <div class="sheet-grip" onClick={() => (selectedId.value = null)} />
      <div class="sheet-head">
        <span class="big-ico">{b.cat === 'altitude' ? '⛰️' : '🏘️'}</span>
        <div class="grow">
          <div class="sheet-title">{b.name}</div>
          <div class="muted">{b.cat === 'altitude' ? 'Terrasse d\'altitude' : 'En station'} · {b.village}{d != null ? ` · à ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}` : ''}</div>
        </div>
        <button class="icon-btn" onClick={() => (selectedId.value = null)} aria-label="Fermer">✕</button>
      </div>
      {mine.length > 0
        ? <p class="partial-box">✓ Validé : {mine.map((m) => DRINK_LABEL[m.kind].split(' ')[0]).join(' ')} <span class="muted small">{mine.some((m) => m.gps) ? '· GPS ✓' : '· sans GPS'}</span></p>
        : <p class="muted small">Pas encore validé · +{BAR_XP[b.cat]} XP au premier verre.</p>}
      <div class="row gap wrap">
        {(['beer', 'wine'] as DrinkKind[]).map((k) => <button class="btn big grow primary" onClick={() => drink(k)}>{DRINK_LABEL[k]}</button>)}
      </div>
      <div class="row gap" style={{ marginTop: 8 }}>
        <button class="btn grow" onClick={() => drink('soft')}>{DRINK_LABEL.soft}</button>
        {mine.length > 0 && <button class="btn" onClick={() => undoDrink(b.id)} title="Annuler le dernier">↶</button>}
      </div>
      <p class="muted tiny" style={{ marginTop: 8 }}>{near ? '📍 Tu es sur place : validation GPS.' : `Validation GPS à moins de ${GPS_RADIUS} m du lieu ; sinon le lieu est marqué « sans GPS ».`} Avec modération : le joker ☕ compte autant, et on ne skie pas pompette 😉</p>
      <div class="row gap" style={{ marginTop: 8 }}>
        <button class="btn grow" onClick={go}>🧭 Y aller</button>
        <a class="btn grow" href={b.url} target="_blank" rel="noopener" style={{ textAlign: 'center', textDecoration: 'none' }}>Fiche officielle ↗</a>
      </div>
    </div>
  );
}
