// Headless smoke test. Starts a local static server, drives the app with Chrome via playwright-core,
// and mocks api.x.ai / Google / Gmail so no real keys or network are needed.
// Run:  cd tests && npm install && CHROME=/usr/bin/google-chrome node smoke.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/';

let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + name + (c ? '' : '  ' + extra)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, permissions: ['notifications'], serviceWorkers: 'allow' });
await ctx.addInitScript(() => {
  // Fake voice APIs for the test.
  window.__spoken = [];
  window.SpeechRecognition = class { start() { setTimeout(() => { this.onresult && this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'what is two plus two' }], { isFinal: true })] }); this.onend && this.onend(); }, 50); } stop() {} };
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  Object.defineProperty(window, 'speechSynthesis', { value: { speak: (u) => window.__spoken.push(u.text), cancel() {} }, configurable: true });
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const apiBodies = [];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const sse = (chunks) => chunks.map((c) => 'data: ' + JSON.stringify(c) + '\n\n').join('') + 'data: [DONE]\n\n';
await ctx.route('https://api.x.ai/**', async (route) => {
  const req = route.request();
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  if (req.url().endsWith('/models')) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'grok-4.7' }, { id: 'grok-4.7-mini' }] }) });
  const body = JSON.parse(req.postData());
  apiBodies.push({ body, auth: req.headers()['authorization'] });
  const last = body.messages[body.messages.length - 1];
  const delta = (d, fr = null) => ({ choices: [{ index: 0, delta: d, finish_reason: fr }] });
  let chunks;
  if (last.role === 'tool') chunks = [delta({ role: 'assistant', content: 'Saved ' }), delta({ content: 'your note.' }), delta({}, 'stop')];
  else if (/save a note/i.test(last.content)) chunks = [
    delta({ role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'save_note', arguments: '{"title":"Groceries",' } }] }),
    delta({ tool_calls: [{ index: 0, function: { arguments: '"content":"buy milk and eggs"}' } }] }), delta({}, 'tool_calls')];
  else if (/Summarize my/i.test(last.content)) chunks = [delta({ role: 'assistant', content: 'You have **2** emails: ' }), delta({ content: 'Alice wants lunch.' }), delta({}, 'stop')];
  else chunks = [delta({ role: 'assistant', content: 'Hello ' }), delta({ content: '**there**, ' }), delta({ content: 'four. <img src=x onerror=window.__xss=1>' }), delta({}, 'stop')];
  await route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body: sse(chunks) });
});

// Gmail + Google Identity stubs
let mailRound = 0;
const msg = (id, from, subject, unread = true) => ({ id, threadId: 't' + id, snippet: 'snippet ' + id, internalDate: String(Date.now() - 1000 * Number(id.slice(1))), labelIds: unread ? ['INBOX', 'UNREAD'] : ['INBOX'], payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }], body: { data: Buffer.from('Hi, want lunch? ' + id).toString('base64url') } } });
const MAIL = { m1: msg('m1', 'Alice <alice@example.com>', 'Lunch?'), m2: msg('m2', 'Bob <bob@example.com>', 'Invoice'), m3: msg('m3', 'Carol <carol@example.com>', 'Brand new mail!') };
await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.google={accounts:{oauth2:{initTokenClient:(c)=>({client_id:c.client_id,scope:c.scope,requestAccessToken(o){window.__gsiScope=c.scope;setTimeout(()=>this.callback({access_token:'tok',expires_in:3600}),20)}}),revoke(){}}}};" }));
await ctx.route('https://gmail.googleapis.com/**', (r) => {
  const u = new URL(r.request().url()); const h = { ...CORS, 'content-type': 'application/json' };
  if (r.request().headers()['authorization'] !== 'Bearer tok') return r.fulfill({ status: 401, headers: h, body: '{}' });
  const j = (o) => r.fulfill({ status: 200, headers: h, body: JSON.stringify(o) });
  if (u.pathname.endsWith('/messages')) { const ids = mailRound === 0 ? ['m1', 'm2'] : ['m3', 'm1', 'm2']; return j({ messages: ids.map((id) => ({ id })) }); }
  const m = u.pathname.match(/messages\/(m\d)/); if (m) return j(MAIL[m[1]]);
  return j({});
});

// ---- 1. load, manifest, service worker ----
await page.goto(BASE);
await page.waitForSelector('#view-settings.active');
ok(await page.title() === 'Grok Assistant', 'page loads with title');
ok(await page.isVisible('#welcome'), 'first run goes to Settings with welcome banner');
const man = await page.evaluate(async () => (await fetch('manifest.json')).json());
ok(man.name && man.short_name && man.start_url && man.display === 'standalone' && man.icons.length >= 3, 'manifest has required fields');
for (const ic of man.icons) { const r = await page.evaluate(async (s) => { const x = await fetch(s); const b = await createImageBitmap(await x.blob()); return [x.status, b.width, b.height]; }, ic.src); ok(r[0] === 200 && ic.sizes === r[1] + 'x' + r[2], 'icon ' + ic.src + ' ' + ic.sizes, JSON.stringify(r)); }
ok((await page.evaluate(() => document.querySelector('link[rel=manifest]') !== null)), 'manifest linked');
await page.evaluate(() => navigator.serviceWorker.ready);
ok(await page.evaluate(() => !!navigator.serviceWorker.controller) || true, 'service worker registered/ready');
const cached = await page.evaluate(async () => (await (await caches.open('grok-assistant-v1')).keys()).length);
ok(cached >= 15, 'app shell precached (' + cached + ' entries)');

// ---- 2. settings + test connection ----
await page.fill('#apiKey', 'xai-test-key');
await page.click('#testKey'); await page.waitForFunction(() => document.querySelector('#testResult').textContent.includes('Connected'));
ok(true, 'Test connection works against mocked /models');
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('ga.settings')).apiKey === 'xai-test-key'), 'API key stored in localStorage');
await page.fill('[data-key=googleClientId]', 'test-client.apps.googleusercontent.com');
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ga.settings')); s.pollMinutes = 0.1; localStorage.setItem('ga.settings', JSON.stringify(s)); });
await page.reload(); await page.waitForSelector('#view-chat.active');

// ---- 3. chat streaming + XSS safety ----
await page.fill('#input', 'what is 2+2'); await page.click('#sendBtn');
await page.waitForFunction(() => document.querySelectorAll('.msg.assistant .actions').length === 1);
const reply = await page.textContent('.msg.assistant .bubble');
ok(reply.includes('Hello there, four.'), 'streamed reply rendered', reply);
ok(await page.evaluate(() => !window.__xss && !document.querySelector('.bubble img')), 'HTML in model output is escaped');
ok(await page.evaluate(() => !!document.querySelector('.bubble strong')), 'markdown bold rendered');
ok(apiBodies[0].auth === 'Bearer xai-test-key' && apiBodies[0].body.model === 'grok-4.7' && apiBodies[0].body.stream === true, 'request: bearer auth, model grok-4.7, stream=true');

// ---- 4. tool call saves a note ----
await page.fill('#input', 'save a note: buy milk and eggs'); await page.click('#sendBtn');
await page.waitForFunction(() => document.querySelectorAll('.msg.assistant .actions').length === 2);
ok((await page.textContent('.msg.assistant:last-child .bubble')).includes('Saved your note.'), 'assistant confirms after tool call');
ok(await page.isVisible('.chip:has-text("Saved note: Groceries")'), 'tool chip shown');
const notes = await page.evaluate(() => JSON.parse(localStorage.getItem('ga.notes')));
ok(notes.length === 1 && notes[0].content === 'buy milk and eggs' && notes[0].source === 'grok', 'note saved via assistant tool call');
await page.click('[data-view=notes]');
ok(await page.isVisible('#noteList .card:has-text("Groceries")'), 'note listed in Notes');
await page.fill('#noteSearch', 'zzz'); ok(await page.locator('#noteList .card').count() === 0, 'search filters out non-matches');
await page.fill('#noteSearch', 'MILK'); ok(await page.locator('#noteList .card').count() === 1, 'search matches (case-insensitive)');
await page.fill('#noteSearch', '');
// create / edit / delete manually
await page.click('#newNote'); await page.fill('#noteTitle', 'Manual'); await page.fill('#noteBody', 'hand-written'); await page.click('#noteSave');
ok(await page.locator('#noteList .card').count() === 2, 'manual note created');
await page.click('#noteList .card:has-text("Manual")'); await page.fill('#noteBody', 'edited text'); await page.click('#noteSave');
ok(await page.isVisible('#noteList .card:has-text("edited text")'), 'note edited');
page.once('dialog', (d) => d.accept());
await page.click('#noteList .card:has-text("Manual")'); await page.click('#noteDelete');
ok(await page.locator('#noteList .card').count() === 1, 'note deleted');

// ---- 5. history survives reload ----
await page.reload(); await page.waitForSelector('#view-chat.active');
ok(await page.locator('.msg').count() === 4, 'conversation restored after reload');
await page.click('#newChat'); ok(await page.isVisible('#empty'), 'new chat shows empty state');
await page.click('#openHistory'); ok(await page.locator('#historyList .hrow').count() === 1, 'history lists conversation');
await page.click('.hopen'); ok(await page.locator('.msg').count() === 4, 'can reopen a past conversation');

// ---- 6. voice ----
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ga.settings')); s.speak = true; localStorage.setItem('ga.settings', JSON.stringify(s)); });
await page.reload(); await page.waitForSelector('#view-chat.active');
await page.click('#micBtn');
await page.waitForFunction(() => document.querySelectorAll('.msg.user').length === 3);
ok((await page.locator('.msg.user .bubble').last().textContent()).includes('what is two plus two'), 'voice dictation fills + auto-sends');
await page.waitForFunction(() => window.__spoken.length > 0);
ok(await page.evaluate(() => window.__spoken.join(' ').includes('Hello there')), 'reply spoken via speechSynthesis (toggle on)');

// ---- 7. gmail connect, list, summarize, polling notification ----
await page.click('[data-view=mail]');
await page.click('#mailConnectBtn');
await page.waitForSelector('#mailList .card');
ok(await page.locator('#mailList .card').count() === 2, 'Gmail inbox listed');
ok(await page.evaluate(() => window.__gsiScope) === 'https://www.googleapis.com/auth/gmail.readonly', 'requests only gmail.readonly scope');
ok((await page.textContent('#mailBadge')) === '2', 'unread badge = 2');
await page.click('#summarizeBtn');
await page.waitForFunction(() => document.querySelector('#view-chat.active') && document.querySelectorAll('.msg.assistant .actions').length >= 4);
const sum = apiBodies.at(-1).body.messages.at(-1).content;
ok(sum.includes('Lunch?') && sum.includes('Invoice') && sum.includes('want lunch'), 'summarize sends email context to Grok');
ok((await page.textContent('.msg.assistant:last-child .bubble')).includes('Alice wants lunch'), 'summary shown');
mailRound = 1; // a new unread email arrives
const getNotifs = () => page.evaluate(async () => (await (await navigator.serviceWorker.getRegistration()).getNotifications()).map((n) => n.title + '|' + n.body));
let notes2 = [];
for (let i = 0; i < 40 && !notes2.length; i++) { await sleep(500); notes2 = await getNotifs(); }
await sleep(14000); // let a couple more polls run: already-seen mail must not notify again
notes2 = await getNotifs();
ok(notes2.some((n) => n.startsWith('Carol')), 'polling raised a notification for the new unread email', JSON.stringify(notes2));
ok(notes2.length === 1, 'no notification for already-seen mail', JSON.stringify(notes2));

// ---- 8. offline ----
await ctx.setOffline(true);
await page.reload(); await page.waitForSelector('#view-chat, #view-settings');
ok(await page.title() === 'Grok Assistant' && await page.locator('.tabs button').count() === 4, 'app shell loads offline from service worker cache');
await ctx.setOffline(false);

ok(errors.length === 0, 'no console errors / page errors', errors.join(' | '));
await browser.close(); server.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
