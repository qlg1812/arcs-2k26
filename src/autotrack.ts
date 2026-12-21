// Enregistrement automatique des pistes et remontées à partir de la trace GPS (réglage activable).
// APK : plugin de géolocalisation en arrière-plan (service Android avec notification permanente),
//       l'enregistrement continue écran éteint, téléphone dans la poche.
// Navigateur / iPhone : API web, l'enregistrement ne fonctionne que tant que l'appli est ouverte.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import type { DomainIndex } from './data';
import { TrackMatcher } from './track';
import { addLog, appendTrack, showToast, type TrackPoint } from './store';
import { dayKey, xpFor } from './game';
import type { Fix } from './geo';

const BG = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');
export const backgroundCapable = Capacitor.isNativePlatform();

export function useAutoTrack(index: DomainIndex, enabled: boolean) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(0); // éléments enregistrés depuis l'activation
  const buf = useRef<TrackPoint[]>([]);

  useEffect(() => {
    if (!enabled) return;
    setError(null);
    const matcher = new TrackMatcher(index, (p) => {
      const it = index.byId.get(p.id); if (!it) return;
      addLog([p.id], p.t, { p: p.p, src: 'gps' });
      setCount((c) => c + 1);
      const portion = p.p ? ` (${Math.round(p.frac * 100)} %)` : '';
      showToast(`📡 ${it.kind === 'lift' ? '⤴️ ' : ''}${it.name}${portion} enregistrée`, p.p ? Math.round(xpFor(it) * p.frac) : xpFor(it));
      if (navigator.vibrate) navigator.vibrate([30, 30, 30]);
    });
    const flushBuf = () => { if (buf.current.length) { appendTrack(buf.current, dayKey(Date.now())); buf.current = []; } };
    const onLoc = (lng: number, lat: number, alt: number | null, t: number, acc: number) => {
      const pt: TrackPoint = [lng, lat, alt, t, Math.round(acc)];
      setFix({ lng, lat, alt, acc, t }); setError(null);
      matcher.push(pt);
      buf.current.push(pt); if (buf.current.length >= 20) flushBuf();
    };
    let stop = () => {};
    let cancelled = false;
    (async () => {
      try {
        if (backgroundCapable) {
          const id = await BG.addWatcher({
            backgroundTitle: 'Arcs 2k26 enregistre tes pistes',
            backgroundMessage: 'Désactivable dans l\'appli (onglet Moi). Touche pour ouvrir.',
            requestPermissions: true, stale: false, distanceFilter: 8,
          }, (loc, err) => {
            if (err) { setError(err.code === 'NOT_AUTHORIZED' ? 'Autorise la localisation « Toujours » dans les réglages Android' : err.message); return; }
            if (loc) onLoc(loc.longitude, loc.latitude, loc.altitude ?? null, loc.time ?? Date.now(), loc.accuracy);
          });
          stop = () => { BG.removeWatcher({ id }); };
        } else if ('geolocation' in navigator) {
          const id = navigator.geolocation.watchPosition(
            (p) => onLoc(p.coords.longitude, p.coords.latitude, p.coords.altitude ?? null, p.timestamp, p.coords.accuracy),
            (e) => { if (e.code !== e.TIMEOUT) setError(e.message || 'Position indisponible'); },
            { enableHighAccuracy: true, maximumAge: 3000 });
          stop = () => navigator.geolocation.clearWatch(id);
        } else setError('GPS non disponible');
        if (cancelled) stop();
      } catch (e: any) { setError(e?.message || String(e)); }
    })();
    return () => { cancelled = true; stop(); matcher.flush(); flushBuf(); };
  }, [enabled, index]);

  return { fix, error, count };
}
