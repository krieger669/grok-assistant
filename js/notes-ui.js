// Notes screen.
import { $, toast, bus, timeAgo } from './ui.js';
import * as notes from './notes.js';
import { esc } from './md.js';

let editingId = null;
function render() {
  const q = $('#noteSearch').value;
  const list = notes.searchNotes(q);
  const box = $('#noteList'); box.innerHTML = '';
  $('#notesEmpty').hidden = list.length > 0;
  $('#notesEmpty').textContent = q ? 'No notes match "' + q + '".' : 'No notes yet. Tap + or tell Grok "save a note: ..."';
  for (const n of list) {
    const b = document.createElement('button'); b.className = 'card note';
    b.innerHTML = '<div class="row"><b>' + esc(notes.noteTitle(n)) + '</b>' + (n.source === 'grok' ? '<span class="tag">Grok</span>' : '') + '</div><p>' + esc(n.content.slice(0, 160)) + '</p><small>' + timeAgo(n.updated) + '</small>';
    b.onclick = () => openEditor(n.id);
    box.appendChild(b);
  }
}
function openEditor(id) {
  editingId = id;
  const n = id ? notes.getNotes().find((x) => x.id === id) : null;
  $('#noteTitle').value = n ? n.title : ''; $('#noteBody').value = n ? n.content : '';
  $('#noteDelete').hidden = !n; $('#noteDialog').showModal();
  if (!n) $('#noteBody').focus();
}
export function initNotes() {
  $('#noteSearch').addEventListener('input', render);
  $('#newNote').onclick = () => openEditor(null);
  $('#noteCancel').onclick = () => $('#noteDialog').close();
  $('#noteSave').onclick = () => {
    const title = $('#noteTitle').value, content = $('#noteBody').value;
    if (!title.trim() && !content.trim()) { $('#noteDialog').close(); return; }
    if (editingId) notes.updateNote(editingId, { title: title.trim(), content }); else notes.addNote({ title, content });
    $('#noteDialog').close(); toast('Note saved');
  };
  $('#noteDelete').onclick = () => { if (confirm('Delete this note?')) { notes.deleteNote(editingId); $('#noteDialog').close(); toast('Note deleted'); } };
  $('#noteDialog').addEventListener('click', (e) => { if (e.target === $('#noteDialog')) $('#noteDialog').close(); });
  bus.addEventListener('notes', render);
  render();
}
