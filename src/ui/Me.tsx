// Onglet Moi : profil, niveau, statistiques, historique jour par jour, sauvegarde, sources.
import type { DomainIndex } from '../data';
import { LEVELS, LEVEL_COLORS } from '../data';
import type { Stats } from '../game';
import { levelFromXp } from '../game';
import { state, setProfile, exportBackup, importBackup, showToast } from '../store';
import { Bar, fmtNum } from './common';

export const EMOJIS = ['⛷️', '🏂', '🦊', '🐻', '🦅', '🐐', '🐧', '🦌', '🐺', '🦄', '🤖', '👽'];
export const COLORS = ['#ff4d6d', '#ff9f1c', '#ffd166', '#18c964', '#3fa9ff', '#5ad1ff', '#c49bff', '#f78fb3'];

export function Me({ index, stats }: { index: DomainIndex; stats: Stats }) {
  const p = state.value.profile!; const lv = levelFromXp(stats.xp);
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' })); a.download = `arcs2k26-${p.name}.json`; a.click(); };
  const upload = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json'; i.onchange = async () => { try { importBackup(await i.files![0].text()); showToast('Sauvegarde restaurée'); } catch (e: any) { alert(e.message); } }; i.click(); };
  return (
    <div class="page">
      <div class="card profile">
        <span class="avatar xl" style={{ background: p.color }}>{p.emoji}</span>
        <div class="grow">
          <input class="name-input" value={p.name} onChange={(e) => setProfile({ name: (e.target as HTMLInputElement).value.slice(0, 20) || p.name })} />
          <div class="muted">Niveau {lv.level} · {lv.title}</div>
          <Bar pct={(100 * lv.into) / lv.need} color="#ffd166" />
          <div class="muted tiny">{fmtNum(stats.xp)} XP · encore {fmtNum(lv.need - lv.into)} XP pour le niveau {lv.level + 1}</div>
        </div>
      </div>
      <div class="row gap wrap">{EMOJIS.map((e) => <button class={`chip ${p.emoji === e ? 'on' : ''}`} onClick={() => setProfile({ emoji: e })}>{e}</button>)}</div>
      <div class="row gap wrap" style={{ marginTop: 8 }}>{COLORS.map((c) => <button class={`swatch ${p.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setProfile({ color: c })} />)}</div>

      <h2>📊 Ma saison</h2>
      <div class="facts">
        <div><b>{fmtNum(stats.totalDrop)} m</b><span>dénivelé</span></div>
        <div><b>{stats.totalKm.toFixed(1)} km</b><span>de pistes</span></div>
        <div><b>{stats.days.length}</b><span>jours</span></div>
      </div>
      <div class="card">
        {LEVELS.map((l) => { const b = stats.byLevel[l]; return <div class="row gap" style={{ margin: '6px 0' }}><span class="dot" style={{ background: LEVEL_COLORS[l] }} /><div class="grow"><Bar pct={b.total ? (100 * b.done) / b.total : 0} color={LEVEL_COLORS[l]} /></div><span class="muted small">{b.done}/{b.total}</span></div>; })}
        <p class="muted tiny">Pistes des Arcs par couleur (liste officielle).</p>
      </div>

      <h2>📅 Jour par jour</h2>
      {stats.days.length === 0 && <p class="hint">Ton historique apparaîtra ici dès ta première piste.</p>}
      {stats.days.map((d) => (
        <details class="card day">
          <summary class="row gap">
            <div class="grow"><b>{new Date(d.day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
              <div class="muted small">{d.runs} descentes · {d.lifts} remontées · {fmtNum(d.drop)} m · {d.newItems} nouveautés</div></div>
            <span class="pill small">+{fmtNum(d.xp)} XP</span>
          </summary>
          <ol class="day-list">{d.items.map((id) => { const it = index.byId.get(id); return it ? <li><span class="dot" style={{ background: it.level ? LEVEL_COLORS[it.level] : '#fff' }} /> {it.kind === 'lift' ? '⤴️ ' : ''}{it.name}</li> : null; })}</ol>
        </details>
      ))}

      <h2>💾 Sauvegarde</h2>
      <p class="muted small">Tout est stocké sur ton téléphone. Exporte de temps en temps pour ne rien perdre.</p>
      <div class="row gap"><button class="btn grow" onClick={download}>Exporter</button><button class="btn grow" onClick={upload}>Importer</button></div>

      <h2>ℹ️ Sources</h2>
      <p class="muted small">Pistes, remontées, couleurs et secteurs : {index.domain.meta.sources.official}.<br />Tracés : {index.domain.meta.sources.geometry}.<br />Relief : Mapzen / AWS Terrain Tiles. Arcs 2k26 n'est pas une application officielle des stations.</p>
    </div>
  );
}
