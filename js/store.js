// Tiny localStorage wrapper. Everything the app saves lives in this browser only.
const P = 'ga.';
export const get = (k, d) => {
  try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; }
};
export const set = (k, v) => {
  try { localStorage.setItem(P + k, JSON.stringify(v)); return true; }
  catch (e) { console.warn('Could not save', k, e); return false; }
};
export const del = (k) => localStorage.removeItem(P + k);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const DEFAULTS = {
  apiKey: '',                       // your xAI API key (stored only in this browser)
  baseUrl: 'https://api.x.ai/v1',   // change to your proxy URL if CORS ever blocks direct calls
  model: 'grok-4.7',
  yourName: '',
  instructions: '',                 // extra instructions appended to the system prompt
  googleClientId: '',
  pollMinutes: 2,
  notifyMail: true,
  speak: false,                     // speak replies aloud
  autoSend: true,                   // send automatically after voice input
  lang: '',                         // speech language, '' = browser default
  rate: 1,
};
export const settings = { ...DEFAULTS, ...get('settings', {}) };
export const saveSettings = () => set('settings', settings);
