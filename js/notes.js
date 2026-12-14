// Notes stored in localStorage.
import { get, set, uid } from './store.js';
import { bus } from './ui.js';

const load = () => get('notes', []);
const save = (n) => { set('notes', n); bus.dispatchEvent(new Event('notes')); };

export const getNotes = () => load().sort((a, b) => b.updated - a.updated);
export function addNote({ title = '', content = '', source = 'you' }) {
  const notes = load();
  const now = Date.now();
  const note = { id: uid(), title: (title || '').trim(), content: content || '', source, created: now, updated: now };
  notes.push(note); save(notes);
  return note;
}
export function updateNote(id, patch) {
  const notes = load(); const n = notes.find((x) => x.id === id);
  if (!n) return null;
  Object.assign(n, patch, { updated: Date.now() }); save(notes); return n;
}
export function deleteNote(id) { save(load().filter((n) => n.id !== id)); }
export function searchNotes(q) {
  const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const all = getNotes();
  if (!terms.length) return all;
  return all.filter((n) => { const hay = (n.title + ' ' + n.content).toLowerCase(); return terms.every((t) => hay.includes(t)); });
}
export const noteTitle = (n) => n.title || (n.content.split('\n')[0] || 'Untitled').slice(0, 60);
