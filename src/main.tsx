import { render } from 'preact';
import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import '@fontsource/lilita-one/latin-400.css'; // police du mode « jeu vidéo » (SIL OFL)
import './style.css';

// Hors ligne sur le web (iPhone / Android via navigateur). Dans l'APK, les fichiers sont déjà embarqués.
if (!Capacitor.isNativePlatform()) registerSW({ immediate: true });

render(<App />, document.getElementById('app')!);
