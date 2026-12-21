// Géolocalisation : plugin Capacitor dans l'APK (gestion des permissions Android), API web sinon.
import { useEffect, useState } from 'preact/hooks';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

export interface Fix { lng: number; lat: number; acc: number; alt: number | null; t: number }

export function useGeolocation(enabled: boolean) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let stop = () => {};
    let cancelled = false;
    const onPos = (p: { coords: GeolocationCoordinates | { latitude: number; longitude: number; accuracy: number; altitude: number | null }; timestamp: number }) =>
      { setFix({ lng: p.coords.longitude, lat: p.coords.latitude, acc: p.coords.accuracy, alt: p.coords.altitude ?? null, t: p.timestamp }); setError(null); };
    const onErr = (e: { message?: string }) => setError(e?.message || 'Position indisponible');
    (async () => {
      try {
        if (Capacitor.isNativePlatform()) {
          const perm = await Geolocation.requestPermissions();
          if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') { setError('Autorise la localisation dans les réglages Android'); return; }
          const id = await Geolocation.watchPosition({ enableHighAccuracy: true, maximumAge: 5000 }, (p, err) => { if (p) onPos(p as any); else if (err) onErr(err); });
          stop = () => Geolocation.clearWatch({ id });
        } else if ('geolocation' in navigator) {
          const id = navigator.geolocation.watchPosition(onPos, (e) => onErr(e), { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
          stop = () => navigator.geolocation.clearWatch(id);
        } else setError('GPS non disponible');
        if (cancelled) stop();
      } catch (e: any) { onErr(e); }
    })();
    return () => { cancelled = true; stop(); };
  }, [enabled]);
  return { fix, error };
}
