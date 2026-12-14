// App bootstrap.
import { $, $$, showView, bus } from './ui.js';
import { initChat } from './chat.js';
import { initNotes } from './notes-ui.js';
import { initMail } from './mail-ui.js';
import { initSettings } from './settings.js';
import { settings } from './store.js';

$$('.tabs button').forEach((b) => (b.onclick = () => showView(b.dataset.view)));
initChat(); initNotes(); initSettings(); initMail();

const qs = new URLSearchParams(location.search).get('view');
const first = ['chat', 'notes', 'mail', 'settings'].includes(qs) ? qs : (settings.apiKey ? 'chat' : 'settings');
showView(first);
if (!settings.apiKey) $('#welcome').hidden = false;
bus.addEventListener('settings', () => { $('#welcome').hidden = !!settings.apiKey; });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'open-view') showView(e.data.view); });
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) w.postMessage('SKIP_WAITING'); });
      });
    } catch (e) { console.warn('Service worker failed', e); }
  });
}
