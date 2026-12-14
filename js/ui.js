// Small UI helpers shared by all screens.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const bus = new EventTarget();

export function toast(msg, ms = 3200) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg; el.setAttribute('role', 'status');
  $('#toasts').appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); }, ms);
}

export function timeAgo(ts) {
  const d = Date.now() - ts, m = Math.round(d / 60000);
  if (m < 1) return 'now';
  if (m < 60) return m + 'm';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h';
  const days = Math.round(h / 24);
  if (days < 7) return days + 'd';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function showView(name) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.tabs button').forEach((b) => { const on = b.dataset.view === name; b.classList.toggle('active', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
  bus.dispatchEvent(new CustomEvent('view', { detail: name }));
}

export function setBadge(id, n) {
  const el = $('#' + id); if (!el) return;
  el.textContent = n > 99 ? '99+' : String(n); el.hidden = !n;
}
