import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { DomainIndex, Graph } from './data';
import { loadData } from './data';
import { Router, type Route } from './routing';
import { state, tab, selectedId, toast, createProfile, addLog, showToast, closedSet, markBadgesSeen, domainIndex, prefs, type Tab } from './store';
import { useAutoTrack } from './autotrack';
import { computeStats, buildBadges, levelFromXp, xpFor, type Badge } from './game';
import { DomainMap, type MapApi } from './map';
import { useGeolocation } from './geo';
import { ItemSheet } from './ui/ItemSheet';
import { BarSheet } from './ui/BarSheet';
import { RoutePanel, type RouteState } from './ui/RoutePanel';
import { Regions } from './ui/Regions';
import { Quests } from './ui/Quests';
import { Group } from './ui/Group';
import { Me, EMOJIS, COLORS } from './ui/Me';
import { Ring } from './ui/common';
import { startLive, live, liveClosed } from './live';
import { useAutoSync } from './sync';

export function App() {
  const [data, setData] = useState<{ index: DomainIndex; graph: Graph } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { loadData().then((d) => { domainIndex.value = d.index; setData(d); }).catch((e) => setErr(String(e))); }, []);
  useEffect(() => { document.documentElement.dataset.theme = prefs.value.theme; document.querySelector('meta[name=theme-color]')?.setAttribute('content', prefs.value.theme === 'dark' ? '#0b1020' : prefs.value.theme === 'game' ? '#241a52' : '#ffffff'); }, [prefs.value.theme]);
  if (err) return <div class="splash"><p>Impossible de charger les données : {err}</p></div>;
  if (!data) return <div class="splash"><div class="logo">ARCS<span>2K26</span></div><p class="muted">Préparation du domaine…</p></div>;
  if (!state.value.profile) return <Onboarding />;
  return <Game index={data.index} graph={data.graph} />;
}

function Onboarding() {
  const [name, setName] = useState(''); const [emoji, setEmoji] = useState(EMOJIS[0]); const [color, setColor] = useState(COLORS[4]);
  return (
    <div class="onboarding">
      <div class="logo">ARCS<span>2K26</span></div>
      <p class="lead">Remplis le domaine des Arcs piste après piste. La Plagne est en bonus.</p>
      <div class="card">
        <label class="muted small">Ton pseudo</label>
        <input class="name-input" placeholder="ex. Quentin" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value.slice(0, 20))} />
        <label class="muted small">Ton avatar</label>
        <div class="row gap wrap">{EMOJIS.map((e) => <button class={`chip ${emoji === e ? 'on' : ''}`} onClick={() => setEmoji(e)}>{e}</button>)}</div>
        <label class="muted small" style={{ marginTop: 8, display: 'block' }}>Ta couleur</label>
        <div class="row gap wrap">{COLORS.map((c) => <button class={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />)}</div>
      </div>
      <button class="btn primary big" disabled={!name.trim()} onClick={() => createProfile(name.trim(), emoji, color)}>C'est parti ! 🎿</button>
    </div>
  );
}

function Game({ index, graph }: { index: DomainIndex; graph: Graph }) {
  const router = useMemo(() => new Router(graph, index), [graph, index]);
  const stats = useMemo(() => computeStats(index, state.value.log, state.value.drinks ?? []), [state.value.log, state.value.drinks]);
  const badges = useMemo(() => buildBadges(index), [index]);
  const lv = levelFromXp(stats.xp);
  useAutoSync(index, stats);
  const api = useRef<MapApi | null>(null);
  const [gpsOn, setGpsOn] = useState(false);
  const auto = useAutoTrack(index, prefs.value.autoTrack);
  const manual = useGeolocation(gpsOn && !prefs.value.autoTrack);
  const fix = prefs.value.autoTrack ? auto.fix : manual.fix;
  const gpsError = prefs.value.autoTrack ? auto.error : manual.error;
  const [routeOpen, setRouteOpen] = useState(false);
  const [rs, setRs] = useState<RouteState>({ from: null, to: null, picking: null });
  const [showFriends, setShowFriends] = useState(false);
  const [newBadge, setNewBadge] = useState<Badge | null>(null);
  useEffect(() => startLive(index), [index]);
  const avoid = useMemo(() => new Set([...closedSet.value, ...liveClosed()]), [closedSet.value, live.value]);
  const homeNode = useMemo(() => { const ch = index.domain.items.find((i) => i.kind === 'lift' && i.name === 'Transarc 1'); return ch ? router.entryOf(ch.id) : null; }, [router]);

  // Itinéraire recalculé quand départ/arrivée/couleurs/fermetures changent
  const route: Route | null = useMemo(() => {
    if (!routeOpen || !rs.from || !rs.to) return null;
    return router.route(rs.from.node, rs.to.ref, new Set(state.value.profile!.allowed), avoid);
  }, [routeOpen, rs.from, rs.to, state.value.profile!.allowed, avoid]);
  useEffect(() => { if (route) api.current?.fitRoute(route); }, [route]);
  useEffect(() => { const id = selectedId.value; if (id && !routeOpen) api.current?.fitItem(id); }, [selectedId.value]);

  // Nouveaux badges
  useEffect(() => {
    const seen = new Set(state.value.seenBadges);
    const fresh = badges.filter((b) => !seen.has(b.id) && b.test(stats, index));
    if (fresh.length) { if (state.value.log.length) setNewBadge(fresh[0]); markBadgesSeen(fresh.map((b) => b.id)); }
  }, [stats]);

  // Suggestion GPS : « tu es sur … ? »
  const onItem = useMemo(() => {
    if (!fix || fix.acc > 60 || prefs.value.autoTrack) return null;
    const n = router.nearestNode(fix.lng, fix.lat, { maxMeters: 35 }); if (!n) return null;
    const ref = router.nodeRef(n.node); return ref ? index.byId.get(ref) ?? null : null;
  }, [fix]);

  const pick = routeOpen && rs.picking ? (lng: number, lat: number, id: string | null) => {
    if (rs.picking === 'to') {
      if (!id) { showToast('Touche une piste ou une remontée'); return; }
      const it = index.byId.get(id)!; setRs({ ...rs, to: { label: `${it.kind === 'lift' ? '⤴️ ' : ''}${it.name}`, ref: id }, picking: rs.from ? null : 'from' });
    } else {
      const n = id ? router.nearestNode(lng, lat, { ref: id }) : router.nearestNode(lng, lat); if (!n) return;
      const ref = router.nodeRef(n.node); const it = ref ? index.byId.get(ref) : null;
      setRs({ ...rs, from: { label: it ? `${it.name}` : 'Point choisi', node: n.node }, picking: rs.to ? null : 'to' });
    }
  } : null;

  const openRouteTo = (id: string) => {
    const it = index.byId.get(id)!; selectedId.value = null;
    let from = rs.from;
    if (fix) { const n = router.nearestNode(fix.lng, fix.lat); if (n) from = { label: 'Ma position', node: n.node }; }
    else if (!from && homeNode != null) from = { label: "🏠 Jardin d'enfants · Transarc", node: homeNode };
    setRs({ from, to: { label: it.name, ref: id }, picking: from ? null : 'from' }); setRouteOpen(true);
  };

  const friendsDone = useMemo(() => (showFriends ? new Set(Object.values(state.value.friends).flatMap((f) => f.done)) : undefined), [showFriends, state.value.friends]);
  const t = tab.value;

  return (
    <div class="app">
      <DomainMap index={index} theme={prefs.value.theme} route={route} liveStatus={live.value?.status} me={fix} pick={pick} plagneUnlocked={stats.plagne.unlocked} friendsDone={friendsDone} onReady={(a) => (api.current = a)} />

      <header class="hud">
        <div class="hud-card" onClick={() => (tab.value = 'regions')}>
          <Ring pct={stats.arcs.pct} size={46} stroke={5}><b class="small">{Math.floor(stats.arcs.pct)}%</b></Ring>
          <span class="lvl-star" aria-hidden="true">{lv.level}</span>
          <div class="grow">
            <div class="hud-title">ARCS <span>2K26</span>{prefs.value.autoTrack && <span class="rec" title="Enregistrement GPS actif">● REC{auto.count ? ` · ${auto.count}` : ''}</span>}</div>
            <div class="xpbar"><div style={{ width: `${(100 * lv.into) / lv.need}%` }} /></div>
            <div class="muted tiny hud-sub">Niv. {lv.level} · {lv.title} · {stats.xp.toLocaleString('fr')} XP</div>
            <div class="hud-sub-game">{lv.title} · {lv.into.toLocaleString('fr')}/{lv.need.toLocaleString('fr')} XP</div>
          </div>
          <span class="avatar" style={{ background: state.value.profile!.color }} onClick={(e) => { e.stopPropagation(); tab.value = 'me'; }}>{state.value.profile!.emoji}</span>
        </div>
        {routeOpen && rs.picking && <div class="picking">👆 Touche la carte : {rs.picking === 'from' ? 'point de départ' : 'piste ou remontée d\'arrivée'}</div>}
      </header>

      {t === 'map' && !routeOpen && !selectedId.value && (
        <div class="fabs">
          {onItem && <button class="fab wide" onClick={() => { addLog([onItem.id]); showToast(`${onItem.name} cochée !`, xpFor(onItem)); }}>📍 Sur <b>{onItem.name}</b> ? ✓</button>}
          <button class="fab" onClick={() => api.current?.home()} aria-label="Retour à Transarc">🏠</button>
          <button class={`fab ${gpsOn || prefs.value.autoTrack ? 'on' : ''}`} onClick={() => { if ((gpsOn || prefs.value.autoTrack) && fix) api.current?.flyTo(fix.lng, fix.lat); else setGpsOn(true); }} aria-label="Ma position">◎</button>
          <button class="fab primary" onClick={() => { setRs({ from: rs.from, to: null, picking: rs.from ? 'to' : 'from' }); setRouteOpen(true); }} aria-label="Itinéraire">🧭</button>
        </div>
      )}
      {(gpsOn || prefs.value.autoTrack) && gpsError && t === 'map' && <div class="gps-err">{gpsError}</div>}

      {t === 'map' && routeOpen && <RoutePanel index={index} router={router} rs={rs} setRs={setRs} route={route} me={fix} homeNode={homeNode} onClose={() => { setRouteOpen(false); setRs({ ...rs, to: null, picking: null }); }} />}
      {t === 'map' && !routeOpen && <ItemSheet index={index} onGo={openRouteTo} plagneUnlocked={stats.plagne.unlocked} />}
      {t === 'map' && !routeOpen && <BarSheet index={index} router={router} me={fix} onGo={openRouteTo} />}

      {t !== 'map' && (
        <main class="panel">
          {t === 'regions' && <Regions index={index} stats={stats} />}
          {t === 'quests' && <Quests index={index} stats={stats} badges={badges} />}
          {t === 'group' && <Group index={index} stats={stats} showFriends={showFriends} setShowFriends={setShowFriends} />}
          {t === 'me' && <Me index={index} stats={stats} />}
        </main>
      )}

      <nav class="tabs">
        {([['map', '🗺️', 'Carte'], ['regions', '🧩', 'Régions'], ['quests', '🎯', 'Défis'], ['group', '👥', 'Groupe'], ['me', '⛷️', 'Moi']] as [Tab, string, string][]).map(([k, i, l]) => (
          <button class={t === k ? 'on' : ''} onClick={() => { tab.value = k; }}><span>{i}</span><small>{l}</small></button>
        ))}
      </nav>

      {toast.value && <Toast key={toast.value.key} text={toast.value.text} xp={toast.value.xp} />}
      {newBadge && (
        <div class="modal" onClick={() => setNewBadge(null)}>
          <Confetti />
          <div class="modal-card">
            <div class="badge-big">{newBadge.icon}</div>
            <div class="muted small">Nouveau badge</div>
            <h3>{newBadge.name}</h3>
            <p class="muted">{newBadge.desc}</p>
            <button class="btn primary">Trop fort 🙌</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Toast({ text, xp }: { text: string; xp?: number }) {
  const [on, setOn] = useState(true);
  useEffect(() => { const id = setTimeout(() => setOn(false), 2600); return () => clearTimeout(id); }, []);
  if (!on) return null;
  return <div class="toast">{xp ? <span class="xp-pop">+{xp} XP</span> : null}<span>{text}</span></div>;
}

function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext('2d')!; c.width = innerWidth; c.height = innerHeight;
    const cols = ['#ff4d6d', '#3fa9ff', '#18c964', '#ffd166', '#c49bff', '#fff'];
    const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight / 2.5, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, r: Math.random() * 6 + 3, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6 }));
    let raf = 0; let f = 0;
    const tick = () => { ctx.clearRect(0, 0, c.width, c.height); for (const p of ps) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += 0.2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); } if (++f < 160) raf = requestAnimationFrame(tick); };
    tick(); return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} class="confetti" />;
}
