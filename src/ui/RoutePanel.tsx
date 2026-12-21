// Planificateur d'itinéraire A -> B : départ (ma position / logement / point sur la carte),
// arrivée (piste ou remontée touchée sur la carte), couleurs autorisées.
import { useMemo } from 'preact/hooks';
import type { DomainIndex, Level } from '../data';
import { LEVELS, LEVEL_COLORS, LEVEL_NAMES } from '../data';
import type { Route, Router } from '../routing';
import { state, setProfile, closedSet, addLog, showToast } from '../store';
import { fmtMin, fmtNum, LevelDot } from './common';
import { xpFor, REPEAT_XP } from '../game';
import { liveClosed } from '../live';

export type Endpoint = { label: string; node: number } | null;
export interface RouteState { from: Endpoint; to: { label: string; ref: string } | null; picking: 'from' | 'to' | null }

interface Props {
  index: DomainIndex; router: Router; rs: RouteState; setRs: (r: RouteState) => void;
  route: Route | null; me: { lng: number; lat: number } | null; onClose: () => void; homeNode: number | null;
}

export function RoutePanel({ index, router, rs, setRs, route, me, onClose, homeNode }: Props) {
  const allowed = new Set(state.value.profile?.allowed ?? LEVELS);
  const toggle = (l: Level) => { const a = new Set(allowed); if (a.has(l)) a.delete(l); else a.add(l); setProfile({ allowed: LEVELS.filter((x) => a.has(x)) }); };
  const useMe = () => {
    if (!me) return;
    const n = router.nearestNode(me.lng, me.lat); if (!n) return;
    const ref = router.nodeRef(n.node); const name = ref ? index.byId.get(ref)?.name ?? index.connectorById.get(ref)?.name : null;
    setRs({ ...rs, from: { label: `Ma position${name ? ` (${name})` : ''}`, node: n.node }, picking: rs.to ? null : 'to' });
  };
  const useHome = () => homeNode != null && setRs({ ...rs, from: { label: "🏠 Jardin d'enfants · Transarc", node: homeNode }, picking: rs.to ? null : 'to' });
  const doneAll = () => {
    if (!route) return;
    const ids = route.steps.filter((s) => s.kind !== 'connector').map((s) => s.ref);
    const seen = new Set(state.value.log.map((l) => l.id));
    const xp = ids.reduce((a, id, k) => a + (seen.has(id) || ids.indexOf(id) < k ? REPEAT_XP : xpFor(index.byId.get(id)!)), 0);
    addLog(ids); showToast(`Itinéraire terminé : ${ids.length} éléments cochés`, xp); onClose();
  };
  const blocked = useMemo(() => (rs.from && rs.to && !route ? true : false), [rs, route]);

  return (
    <div class="sheet route" onClick={(e) => e.stopPropagation()}>
      <div class="sheet-head">
        <span class="big-ico">🧭</span>
        <div class="grow"><div class="sheet-title">Itinéraire</div><div class="muted">Touche la carte pour choisir</div></div>
        <button class="icon-btn" onClick={onClose} aria-label="Fermer">✕</button>
      </div>
      <div class={`field ${rs.picking === 'from' ? 'active' : ''}`} onClick={() => setRs({ ...rs, picking: 'from' })}>
        <span class="tag">A</span><span class="grow">{rs.from?.label ?? 'Départ : touche la carte…'}</span>
      </div>
      <div class="row gap wrap" style={{ margin: '6px 0 10px' }}>
        <button class="chip" disabled={!me} onClick={useMe}>📍 Ma position</button>
        <button class="chip" disabled={homeNode == null} onClick={useHome}>🏠 Logement</button>
      </div>
      <div class={`field ${rs.picking === 'to' ? 'active' : ''}`} onClick={() => setRs({ ...rs, picking: 'to' })}>
        <span class="tag b">B</span><span class="grow">{rs.to?.label ?? 'Arrivée : touche une piste ou une remontée…'}</span>
      </div>
      <div class="row gap wrap" style={{ marginTop: 10 }}>
        {LEVELS.map((l) => (
          <button class={`chip lvl ${allowed.has(l) ? 'on' : ''}`} style={{ '--c': LEVEL_COLORS[l] } as any} onClick={() => toggle(l)}>
            <LevelDot level={l} /> {LEVEL_NAMES[l]}s
          </button>
        ))}
      </div>
      {blocked && <p class="warn">Aucun itinéraire avec ces couleurs. Autorise une couleur de plus ou change de départ.</p>}
      {route && (
        <>
          <div class="facts">
            <div><b>{fmtMin(route.seconds)}</b><span>estimé</span></div>
            <div><b>{fmtNum(route.drop)} m</b><span>descente</span></div>
            <div><b>{route.steps.filter((s) => s.kind === 'lift').length}</b><span>remontées</span></div>
          </div>
          <ol class="steps">
            {route.steps.map((s) => (
              <li class={s.kind}>
                {s.kind === 'lift' ? <span class="lift-ico">⤴️</span> : <LevelDot level={s.level} />}
                <div class="grow"><b>{s.kind === 'connector' ? `Liaison ${s.name === 'Liaison' ? '' : s.name}` : s.name}</b><div class="muted">{s.label}{s.kind !== 'lift' ? ` · ${fmtNum(s.meters)} m` : ''}</div></div>
                <span class="muted">{fmtMin(s.seconds)}</span>
              </li>
            ))}
          </ol>
          <p class="hint">Itinéraire indicatif, calculé sur les tracés OpenStreetMap et la liste officielle. Suis toujours le balisage et l'état des pistes du jour.</p>
          <button class="btn primary big" style={{ width: '100%' }} onClick={doneAll}>🏁 Fait ! Tout cocher</button>
        </>
      )}
      {liveClosed().size > 0 && <p class="hint">🟢 État officiel du jour pris en compte : {liveClosed().size} piste(s)/remontée(s) fermée(s) évitée(s).</p>}
      {closedSet.value.size > 0 && <p class="hint">🚧 {closedSet.value.size} élément(s) que tu as marqué(s) fermé(s) évité(s).</p>}
    </div>
  );
}
