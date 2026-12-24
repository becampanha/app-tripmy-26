import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import './index.css';
import 'leaflet/dist/leaflet.css';

// Procura versão nova ao abrir, a cada 60s e sempre que o app volta pra tela
// (no iOS os timers param em segundo plano). Achou, o sw.js assume sozinho e a
// página recarrega (registerType 'autoUpdate').
registerSW({
  immediate: true,
  onRegisteredSW(swUrl, registration) {
    if (!registration) return;
    const check = () => registration.update().catch(() => {});
    setInterval(check, 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Remove a barra de progresso de boot (ver index.html) assim que o app
// montou de verdade — fade rápido em vez de sumir seco.
const bootProgress = document.getElementById('boot-progress');
if (bootProgress) {
  requestAnimationFrame(() => {
    bootProgress.style.transition = 'opacity 0.25s ease';
    bootProgress.style.opacity = '0';
    setTimeout(() => bootProgress.remove(), 250);
  });
}

// Confirma pro watchdog de boot (ver script inline em index.html) que o app
// montou de verdade nesta sessão — sem isso, a trava de "só tenta uma vez"
// ficaria presa para sempre depois de um recovery bem-sucedido, impedindo um
// novo recovery automático numa sessão futura legítima.
sessionStorage.removeItem('bootWatchdogRetried');
