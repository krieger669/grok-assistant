// Gmail (read-only) via Google Identity Services token client + Gmail REST API.
import { settings, get, set, del } from './store.js';

const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
export class GmailAuthError extends Error {}

let tokenClient = null, tokenClientFor = null, gisPromise = null;
let token = get('gmailToken', null); // { access, exp }

export const hasClientId = () => !!settings.googleClientId;
export const isConnected = () => !!(token && token.exp > Date.now() + 30000);
export const wasConnected = () => !!get('gmailEverConnected', false);

function loadGis() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  return (gisPromise ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => { gisPromise = null; rej(new Error('Could not load Google sign-in (are you offline?).')); };
    document.head.appendChild(s);
  }));
}

// Must be called from a user tap (popup). prompt: '' = silent if already granted, 'consent' = force dialog.
export async function connect({ prompt = '' } = {}) {
  if (!settings.googleClientId) throw new Error('Add your Google OAuth Client ID in Settings first.');
  await loadGis();
  return new Promise((resolve, reject) => {
    if (!tokenClient || tokenClientFor !== settings.googleClientId) {
      tokenClientFor = settings.googleClientId;
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: settings.googleClientId,
        scope: SCOPE,
        callback: () => {},
      });
    }
    tokenClient.callback = (resp) => {
      if (resp.error) { reject(new Error(resp.error_description || resp.error)); return; }
      token = { access: resp.access_token, exp: Date.now() + (Number(resp.expires_in) || 3600) * 1000 };
      set('gmailToken', token); set('gmailEverConnected', true);
      resolve(token);
    };
    tokenClient.error_callback = (err) => reject(new Error(err.type === 'popup_closed' ? 'Sign-in window was closed.' : (err.message || err.type || 'Sign-in failed.')));
    tokenClient.requestAccessToken({ prompt });
  });
}

export function disconnect() {
  const t = token && token.access;
  token = null; del('gmailToken'); del('gmailEverConnected'); del('mailCache'); del('seenMail');
  try { if (t && window.google) google.accounts.oauth2.revoke(t, () => {}); } catch {}
}

async function api(path) {
  if (!isConnected()) throw new GmailAuthError('Gmail is not connected (or the sign-in expired).');
  const res = await fetch(API + path, { headers: { Authorization: 'Bearer ' + token.access } });
  if (res.status === 401) { token = null; del('gmailToken'); throw new GmailAuthError('Gmail sign-in expired. Tap Reconnect.'); }
  if (!res.ok) {
    let m = ''; try { m = (await res.json()).error.message; } catch {}
    throw new Error('Gmail error ' + res.status + (m ? ': ' + m : ''));
  }
  return res.json();
}

const header = (msg, name) => ((msg.payload && msg.payload.headers) || []).find((h) => h.name.toLowerCase() === name)?.value || '';
const shape = (m) => ({
  id: m.id, threadId: m.threadId,
  from: header(m, 'from'), subject: header(m, 'subject') || '(no subject)',
  date: Number(m.internalDate) || Date.parse(header(m, 'date')) || 0,
  snippet: m.snippet || '', unread: (m.labelIds || []).includes('UNREAD'),
});

export async function listInbox({ unreadOnly = false, max = 20 } = {}) {
  const q = new URLSearchParams({ maxResults: String(max) });
  q.append('labelIds', 'INBOX'); if (unreadOnly) q.append('labelIds', 'UNREAD');
  const list = await api('/messages?' + q);
  const ids = (list.messages || []).map((m) => m.id);
  const msgs = await Promise.all(ids.map((id) => api('/messages/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date')));
  const out = msgs.map(shape).sort((a, b) => b.date - a.date);
  if (!unreadOnly) set('mailCache', out);
  return out;
}

export async function unreadCount() {
  const l = await api('/labels/UNREAD');
  return l.messagesUnread ?? l.threadsUnread ?? 0;
}

const b64 = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};
function bodyText(part) {
  if (!part) return '';
  const walk = (p, mime) => {
    if (p.mimeType === mime && p.body && p.body.data) return b64(p.body.data);
    for (const c of p.parts || []) { const r = walk(c, mime); if (r) return r; }
    return '';
  };
  let t = walk(part, 'text/plain');
  if (!t) t = walk(part, 'text/html').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return t.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

// Fetch short plain-text bodies for summarizing.
export async function withBodies(emails, { maxChars = 1200, limit = 8 } = {}) {
  const part = emails.slice(0, limit);
  const full = await Promise.all(part.map((e) => api('/messages/' + e.id + '?format=full').catch(() => null)));
  return part.map((e, i) => ({ ...e, body: full[i] ? bodyText(full[i].payload).slice(0, maxChars) : e.snippet }));
}
