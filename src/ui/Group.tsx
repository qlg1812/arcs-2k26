// Onglet Groupe : classement, échange par QR code (hors ligne) et synchro en ligne (si configurée).
import { useEffect, useRef, useState } from 'preact/hooks';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import type { DomainIndex } from '../data';
import type { Stats } from '../game';
import { computeStats, levelFromXp } from '../game';
import { state, upsertFriend, removeFriend, showToast } from '../store';
import { encodeCard, decodeCard } from '../share';
import { onlineAvailable, syncNow, syncStatus, GROUP } from '../sync';
import { Bar } from './common';

export function Group({ index, stats, showFriends, setShowFriends }: { index: DomainIndex; stats: Stats; showFriends: boolean; setShowFriends: (b: boolean) => void }) {
  const p = state.value.profile!;
  const [qr, setQr] = useState<string | null>(null);
  const [scan, setScan] = useState(false);

  const showQr = async () => setQr(await QRCode.toDataURL(encodeCard(index, p, stats.done, stats.xp), { margin: 1, width: 640, errorCorrectionLevel: 'M', color: { dark: '#0b1020', light: '#ffffff' } }));
  const sync = async () => {
    if (!navigator.onLine) { showToast('Pas de réseau : réessaie plus tard'); return; }
    try { const n = await syncNow(index, stats); showToast(`Synchronisé : ${n} ami(s)`); } catch { /* affiché ci-dessous */ }
  };
  useEffect(() => { if (onlineAvailable && navigator.onLine) syncNow(index, stats).catch(() => {}); }, []);
  const ss = syncStatus.value;

  const friends = Object.values(state.value.friends);
  const board = [
    { id: p.id, name: p.name, emoji: p.emoji, color: p.color, xp: stats.xp, pct: stats.arcs.pct, me: true, updated: Date.now(), source: '' },
    ...friends.map((f) => { const s = computeStats(index, f.done.map((id) => ({ id, t: 0 }))); return { id: f.id, name: f.name, emoji: f.emoji, color: f.color, xp: f.xp, pct: f.pct ?? s.arcs.pct, me: false, updated: f.updated, source: f.source }; }),
  ].sort((a, b) => b.pct - a.pct || b.xp - a.xp);

  return (
    <div class="page">
      <h2>🏆 Classement</h2>
      <div class="card">
        {board.map((b, k) => (
          <div class={`lb-row ${b.me ? 'me' : ''}`}>
            <span class="rank">{k === 0 ? '🥇' : k === 1 ? '🥈' : k === 2 ? '🥉' : k + 1}</span>
            <span class="avatar" style={{ background: b.color }}>{b.emoji}</span>
            <div class="grow">
              <div><b>{b.name}</b>{b.me ? ' (moi)' : ''} <span class="muted small">niv. {levelFromXp(b.xp).level}</span></div>
              <Bar pct={b.pct} color={b.color} />
              {!b.me && <div class="muted tiny">{b.source === 'qr' ? 'via QR' : 'en ligne'} · maj {new Date(b.updated).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</div>}
            </div>
            <div class="right"><b>{b.pct.toFixed(1)}%</b><div class="muted tiny">{b.xp.toLocaleString('fr')} XP</div></div>
            {!b.me && <button class="icon-btn small" onClick={() => confirm(`Retirer ${b.name} ?`) && removeFriend(b.id)}>✕</button>}
          </div>
        ))}
        {friends.length === 0 && <p class="hint">Personne pour l'instant : échangez vos QR codes ce soir au chalet !</p>}
      </div>
      <label class="row gap toggle"><input type="checkbox" checked={showFriends} onChange={(e) => setShowFriends((e.target as HTMLInputElement).checked)} /> Afficher sur la carte les pistes faites par les autres (pointillés jaunes)</label>

      <h2>📲 Échange par QR code</h2>
      <p class="muted small">Sans réseau : montre ton code, l'autre le scanne (et inversement).</p>
      <div class="row gap">
        <button class="btn grow" onClick={showQr}>Mon QR code</button>
        <button class="btn grow primary" onClick={() => setScan(true)}>📷 Scanner</button>
      </div>
      {qr && <div class="qr" onClick={() => setQr(null)}><img src={qr} alt="QR code" /><p class="muted small">Touche pour fermer</p></div>}
      {scan && <Scanner onClose={() => setScan(false)} onText={(t) => { const f = decodeCard(index, t); if (f && f.id !== p.id) { upsertFriend(f); showToast(`${f.emoji} ${f.name} ajouté·e !`); setScan(false); } }} />}

      <h2>🌐 Classement en ligne</h2>
      {onlineAvailable ? (
        <>
          <p class="muted small">Groupe « {GROUP} ». Le classement se met à jour tout seul dès qu'il y a du réseau. Seuls ton pseudo, ton XP et tes pistes faites sont partagés (jamais ta position).</p>
          <button class="btn" disabled={ss.busy} onClick={sync}>{ss.busy ? 'Synchro…' : '🔄 Synchroniser maintenant'}</button>
          {ss.at && <p class="muted tiny">Dernière synchro : {new Date(ss.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>}
          {ss.error && <p class="warn">Synchro impossible : {ss.error}</p>}
        </>
      ) : <p class="hint">Pas encore activé : il faut brancher la base en ligne (gratuite). En attendant, le QR code fait le travail.</p>}
    </div>
  );
}

function Scanner({ onClose, onText }: { onClose: () => void; onText: (t: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('Vise le QR code…');
  useEffect(() => {
    let stream: MediaStream | null = null; let raf = 0; let stopped = false;
    const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = stream; await video.current!.play();
        const tick = () => {
          const v = video.current; if (!v || stopped) return;
          if (v.readyState >= 2) {
            canvas.width = v.videoWidth; canvas.height = v.videoHeight; ctx.drawImage(v, 0, 0);
            const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (code?.data) { if (code.data.startsWith('A2K26|')) { onText(code.data); return; } setMsg('Ce QR code ne vient pas d\'Arcs 2k26'); }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch { setMsg('Caméra indisponible : autorise l\'accès à la caméra.'); }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div class="scanner">
      <video ref={video} playsInline muted />
      <div class="scan-frame" />
      <p>{msg}</p>
      <button class="btn" onClick={onClose}>Annuler</button>
    </div>
  );
}
