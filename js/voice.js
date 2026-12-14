// Voice input (SpeechRecognition) and spoken replies (speechSynthesis).
import { settings } from './store.js';
import { stripMarkdown } from './md.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const sttSupported = !!SR;
export const ttsSupported = 'speechSynthesis' in window;

let rec = null;
export function isListening() { return !!rec; }

export function startListening({ onInterim, onFinal, onEnd, onError }) {
  if (!SR) { onError && onError('Voice input is not supported in this browser. Try Chrome on Android.'); return; }
  if (rec) return;
  rec = new SR();
  rec.lang = settings.lang || navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
    }
    onInterim && onInterim((finalText + interim).trim());
  };
  rec.onerror = (e) => {
    const map = { 'not-allowed': 'Microphone permission was denied. Allow it in the browser site settings.', 'service-not-allowed': 'Speech service is not allowed on this device.', 'no-speech': 'I did not hear anything. Try again.', 'network': 'Speech recognition needs an internet connection.', 'audio-capture': 'No microphone found.' };
    if (e.error !== 'aborted') onError && onError(map[e.error] || 'Voice error: ' + e.error);
  };
  rec.onend = () => { rec = null; onEnd && onEnd(finalText.trim()); };
  try { rec.start(); } catch (e) { rec = null; onError && onError('Could not start the microphone.'); onEnd && onEnd(''); }
}
export function stopListening() { if (rec) { try { rec.stop(); } catch {} } }

// Chrome on Android silently cuts long utterances, so speak in short chunks.
function chunks(text, max = 180) {
  const parts = text.match(/[^.!?\n]+[.!?]*\s*/g) || [text];
  const out = []; let cur = '';
  for (const p of parts) {
    if ((cur + p).length > max && cur) { out.push(cur.trim()); cur = ''; }
    if (p.length > max) { for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max).trim()); }
    else cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}
export function speak(markdown) {
  if (!ttsSupported) return;
  stopSpeaking();
  const text = stripMarkdown(markdown);
  if (!text) return;
  for (const c of chunks(text)) {
    const u = new SpeechSynthesisUtterance(c);
    if (settings.lang) u.lang = settings.lang;
    u.rate = Number(settings.rate) || 1;
    speechSynthesis.speak(u);
  }
}
export function stopSpeaking() { if (ttsSupported) speechSynthesis.cancel(); }
