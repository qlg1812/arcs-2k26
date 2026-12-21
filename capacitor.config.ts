import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'fr.arcs2k26.app',
  appName: 'Arcs 2k26',
  webDir: 'dist',
  // useLegacyBridge : évite l'arrêt des positions après 5 min en arrière-plan (plugin background-geolocation)
  android: { backgroundColor: '#f3f6fa', useLegacyBridge: true },
};
export default config;
