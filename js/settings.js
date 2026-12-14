// Settings screen.
import { $, $$, toast, bus } from './ui.js';
import { settings, DEFAULTS, saveSettings, get, set } from './store.js';
import { listModels } from './grok.js';
import * as gmail from './gmail.js';
import { restartPolling, enableNotifications, connectGmail, renderMail } from './mail-ui.js';
import { clearAllChats, reloadChats } from './chat.js';
import { sttSupported, ttsSupported } from './voice.js';

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; paint(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Installed!'); paint(); });

function paint() {
  $$('[data-key]').forEach((el) => {
    const v = settings[el.dataset.key];
    if (el.type === 'checkbox') el.checked = !!v; else if (document.activeElement !== el) el.value = v ?? '';
  });
  $('#origin').textContent = location.origin;
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  $('#notifState').textContent = notif === 'granted' ? 'Notifications: enabled' : notif === 'denied' ? 'Notifications: blocked in browser settings' : notif === 'unsupported' ? 'Notifications: not supported' : 'Notifications: not enabled yet';
  $('#gmailState').textContent = gmail.isConnected() ? 'Gmail: connected (token valid for up to 1 hour)' : gmail.wasConnected() ? 'Gmail: sign-in expired, reconnect' : 'Gmail: not connected';
  $('#gmailDisconnect').hidden = !gmail.wasConnected();
  $('#installBtn').hidden = !installEvt;
  $('#voiceSupport').textContent = (sttSupported ? 'Voice input: supported' : 'Voice input: not supported in this browser (use Chrome on Android)') + ' · ' + (ttsSupported ? 'Spoken replies: supported' : 'Spoken replies: not supported');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#installState').textContent = standalone ? 'Running as an installed app.' : 'Tip: Chrome menu (⋮) → Add to Home screen / Install app.';
}

export function initSettings() {
  $$('[data-key]').forEach((el) => {
    const handler = () => {
      const k = el.dataset.key;
      let v = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.tagName === 'SELECT' && el.dataset.num ? Number(el.value) : el.value.trim();
      if (k === 'baseUrl' && !v) v = DEFAULTS.baseUrl;
      if (k === 'model' && !v) v = DEFAULTS.model;
      settings[k] = v; saveSettings();
      if (k === 'pollMinutes') restartPolling();
      if (k === 'googleClientId') renderMail();
      bus.dispatchEvent(new Event('settings'));
    };
    el.addEventListener('change', handler);
    if (el.type !== 'checkbox' && el.tagName !== 'SELECT') el.addEventListener('input', handler);
  });
  bus.addEventListener('settings', paint);

  $('#toggleKey').onclick = () => { const k = $('#apiKey'); k.type = k.type === 'password' ? 'text' : 'password'; $('#toggleKey').textContent = k.type === 'password' ? 'Show' : 'Hide'; };
  $('#testKey').onclick = async () => {
    if (!settings.apiKey) { toast('Enter your API key first.'); return; }
    $('#testKey').disabled = true; $('#testResult').textContent = 'Testing…';
    try {
      const models = await listModels();
      $('#modelList').innerHTML = models.map((m) => '<option value="' + m.replace(/"/g, '') + '">').join('');
      $('#testResult').textContent = '✓ Connected. ' + models.length + ' models available' + (models.includes(settings.model) ? '' : ' (note: "' + settings.model + '" was not in the list)') + '.';
    } catch (e) { $('#testResult').textContent = '✗ ' + e.message; }
    finally { $('#testKey').disabled = false; }
  };
  $('#gmailConnect').onclick = async () => { await connectGmail(); paint(); };
  $('#gmailDisconnect').onclick = () => { gmail.disconnect(); renderMail(); paint(); toast('Gmail disconnected'); };
  $('#notifBtn').onclick = async () => { await enableNotifications(); paint(); };
  $('#testNotif').onclick = async () => {
    if (!(await enableNotifications())) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const o = { body: 'Notifications are working while the app is open.', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'test' };
    reg ? reg.showNotification('Grok Assistant', o) : new Notification('Grok Assistant', o);
  };
  $('#installBtn').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; paint(); };

  $('#exportBtn').onclick = () => {
    const data = { app: 'grok-assistant', exported: new Date().toISOString(), notes: get('notes', []), conversations: get('convs', []) };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'grok-assistant-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#importFile').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (d.app !== 'grok-assistant') throw new Error('Not a Grok Assistant backup');
      const mergeById = (a, b) => { const m = new Map(a.map((x) => [x.id, x])); b.forEach((x) => m.has(x.id) || m.set(x.id, x)); return [...m.values()]; };
      set('notes', mergeById(get('notes', []), d.notes || []));
      set('convs', mergeById(get('convs', []), d.conversations || []));
      bus.dispatchEvent(new Event('notes')); reloadChats();
      toast('Backup imported');
    } catch (err) { toast('Import failed: ' + err.message, 4500); }
    e.target.value = '';
  };
  $('#clearChats').onclick = () => { if (confirm('Delete all conversations? Notes are kept.')) { clearAllChats(); toast('Conversations deleted'); } };
  $('#resetAll').onclick = () => {
    if (!confirm('Erase EVERYTHING stored by this app in this browser (API key, notes, chats, Gmail sign-in)?')) return;
    Object.keys(localStorage).filter((k) => k.startsWith('ga.')).forEach((k) => localStorage.removeItem(k));
    location.reload();
  };
  paint();
}
