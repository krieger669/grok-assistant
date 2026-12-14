# Grok Assistant

A personal AI assistant that lives on your Android home screen. It is a **static web app (PWA)**: no server, free to host on GitHub Pages, and it talks straight from your phone to the xAI (Grok) API.

**What it does**

| | |
|---|---|
| 💬 **Chat** | Ask anything. Replies stream in as Grok writes them. Conversations are kept on your phone. |
| 📝 **Notes** | Create, edit, delete and search notes. Say *"save a note: buy milk"* in chat and Grok saves it for you (and can search your notes later). |
| 🎙️ **Voice** | Tap the mic and talk (Chrome on Android). Turn on the speaker icon to have replies read aloud. |
| ✉️ **Gmail** | Read-only. See recent/unread mail, tap **Summarize unread with Grok**, and get a notification when new unread mail arrives (while the app is open, see the honest note below). |
| 📲 **Installable** | Works offline for the app shell, full-screen, with its own icon. |

Default model: **`grok-4.7`** (xAI's current flagship as of December 2026; you can change it in Settings).

---

## 1. Get an xAI API key

1. Go to <https://console.x.ai> and sign in (a Grok / X account works).
2. Add some credit to the team (the API is pay-as-you-go; chat messages cost a fraction of a cent each).
3. Open **API Keys** and click **Create API key**. Copy it (it starts with `xai-`). You only see it once.
4. In the app: **Settings → xAI API key**, paste it, tap **Test connection**.

The key is stored only in your browser's `localStorage` and is only ever sent to the API address in Settings (`https://api.x.ai/v1` by default).

> ⚠️ Because the key lives in the browser, **only use this app on your own phone** and don't publish a copy of the app with a key baked in. If you want the real key kept off the phone, use the optional proxy (section 6).

## 2. Deploy to GitHub Pages

You need a GitHub account (the username becomes part of your URL: `https://<username>.github.io/<repo>/`).

1. Create a new **public** repository, e.g. `grok-assistant`. (Free GitHub accounts can only use Pages on public repos. The repo contains no secrets.)
2. Push this folder to it:
   ```bash
   git remote add origin https://github.com/<username>/grok-assistant.git
   git push -u origin main
   ```
3. In the repo go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The included workflow (`.github/workflows/deploy.yml`) publishes the site on every push to `main`. (Alternative with no Actions: Source = "Deploy from a branch", branch `main`, folder `/ (root)`. Everything is plain static files, no build step.)
4. After the first run finishes (Actions tab, about a minute) your app is at **`https://<username>.github.io/grok-assistant/`**.

All paths in the app are relative, so it works from that sub-folder URL.

## 3. Add it to your Android home screen

1. Open your app's URL in **Chrome** on the phone.
2. Open the ⋮ menu → **Install app** (or **Add to Home screen**).
3. Open it from the new icon. It runs full-screen like a normal app.
4. Go to **Settings**, paste the xAI key, and start chatting. The first time you use the mic or notifications, allow the permission when Chrome asks.

## 4. Connect Gmail (optional)

The app uses Google's sign-in popup directly in the browser and the **read-only** Gmail scope (`gmail.readonly`). Google requires you to create your own OAuth Client ID (free, ~5 minutes):

1. Go to <https://console.cloud.google.com/> and create a project (e.g. "Grok Assistant").
2. **APIs & Services → Library**, search for **Gmail API** and click **Enable**.
3. **APIs & Services → OAuth consent screen** (may be called "Google Auth Platform"):
   - User type **External**, fill in an app name and your email.
   - Add the scope `https://www.googleapis.com/auth/gmail.readonly`.
   - Leave the app in **Testing** mode and add **your own Gmail address under "Test users"**. (Only listed test users can sign in. That's fine, it's just for you.)
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins**: add `https://<username>.github.io` (just the origin: **no** `/grok-assistant` path and no trailing slash). The Settings screen shows the exact origin it is running from.
   - Leave redirect URIs empty. Click **Create** and copy the **Client ID** (ends in `.apps.googleusercontent.com`). There is no client secret to use.
5. In the app: **Settings → Google OAuth Client ID**, paste it, then open **Mail → Connect Gmail**. Google will warn "Google hasn't verified this app". That's expected for your own test app: tap **Advanced → Go to … (unsafe)** and allow read-only access.

Things to know:
- Google access tokens from the browser last **1 hour**. After that the Mail tab shows **Reconnect Gmail**; one tap re-authorizes (silently if Google allows it). The app cannot refresh in the background without a server.
- While the OAuth app is in Testing mode, Google may ask you to re-consent about once a week.
- Email text is sent to Grok only when you press **Summarize** or ask about your mail in chat. It is never stored by the app beyond a small local inbox cache.

## 5. Voice and notifications: what to expect (the honest part)

- **Voice input** uses the browser's Web Speech API (`SpeechRecognition`). It works in **Chrome on Android** (it uses Google's speech service, so it needs internet). Not in Firefox. Spoken replies use `speechSynthesis` and work in most browsers.
- **Notifications for new mail only work while the app is open, or was in the background recently.** The app checks Gmail on a timer (default every 2 minutes; change it in Settings) and shows a normal Android notification through the service worker. Android may freeze a backgrounded page after a while, and an app that's been swiped away does nothing at all.
- **True push notifications** (arriving when the app is closed) need a server that watches Gmail (Gmail push/Pub/Sub) and sends Web Push to your phone. A static GitHub Pages site cannot do that, so this app doesn't pretend to. If you want it later, it's a separate small backend project.
- Tip: keep the app pinned in the recents list and exclude it from battery optimization (Android Settings → Apps → Grok Assistant → Battery → Unrestricted) to make background checks more reliable.

## 6. CORS and the optional proxy

**Checked on 14 Dec 2026:** the xAI API **does allow direct browser calls**. A preflight request to `https://api.x.ai/v1/chat/completions` from a foreign origin returns `access-control-allow-origin: *`, `access-control-allow-headers: *` and `access-control-allow-methods: *`, and error responses carry the CORS header as well. So no proxy is needed today, and the app calls xAI directly.

If xAI ever changes that (you would see "Could not reach https://api.x.ai/v1 …" in chat), or you'd rather not keep your real key in the phone's browser, deploy the tiny Cloudflare Worker in [`proxy/worker.js`](proxy/worker.js):

```bash
cd proxy
npx wrangler deploy                       # gives you https://grok-assistant-proxy.<you>.workers.dev
# optional: lock it to your site and hide your real key
# edit wrangler.toml: ALLOWED_ORIGIN = "https://<username>.github.io"
npx wrangler secret put XAI_API_KEY       # your real xAI key (lives only on Cloudflare)
npx wrangler secret put PROXY_PASSWORD    # any long random string you invent
```

Then in the app: **Settings → API base URL** = `https://grok-assistant-proxy.<you>.workers.dev/v1`. If you set the two secrets, put the **PROXY_PASSWORD** in the "xAI API key" box instead of the real key. Streaming passes straight through the worker.

## 7. Privacy: where your data lives

- API key, Google Client ID, notes, chats, and the Gmail access token: all in this browser's `localStorage`. Nothing goes to any server of mine (there isn't one).
- Network calls go only to: your xAI base URL (your messages), Google (sign-in script + Gmail API), and GitHub Pages (the app files).
- **Settings → Export** downloads your notes and chats as JSON (the API key is not included). Clearing Chrome's site data erases everything, so export now and then.

## 8. Development

No build step. Edit files and serve the folder with any static server:

```bash
python3 -m http.server 8080       # then open http://localhost:8080
```

```
index.html  styles.css  manifest.json  sw.js
js/        app.js (bootstrap) chat.js grok.js (xAI streaming + tools) notes.js notes-ui.js
           voice.js gmail.js mail-ui.js settings.js store.js md.js ui.js
icons/     PWA icons (regenerate with: python3 tools/make_icons.py, needs Pillow)
proxy/     optional Cloudflare Worker CORS proxy
tests/     headless smoke test (playwright-core + Chrome, all network mocked)
.github/workflows/deploy.yml   GitHub Pages deployment
```

Run the tests: `cd tests && npm install && CHROME=/usr/bin/google-chrome node smoke.mjs`.
After changing app files, bump `CACHE` in `sw.js` (e.g. `grok-assistant-v2`) so installed copies refresh. (The service worker is network-first, so users get updates on next load either way.)

Technical note: the app uses xAI's OpenAI-compatible **Chat Completions** endpoint (`/v1/chat/completions`) with streaming and function calling. xAI's docs now label it "legacy" in favor of the Responses API, but it is still served and works with `grok-4.7`. If it is ever retired, only `js/grok.js` needs changing.
