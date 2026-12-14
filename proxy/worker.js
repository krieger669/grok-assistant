/**
 * OPTIONAL tiny CORS proxy for the xAI API, for a Cloudflare Worker.
 *
 * You normally DO NOT need this: api.x.ai currently answers browser (CORS) requests directly
 * (it returns access-control-allow-origin: * and allows the Authorization header).
 * Deploy this only if that ever changes, or if you would rather keep your real xAI key out of the browser.
 *
 * Two modes:
 *  1. Pass-through (default): the app sends your xAI key; the worker only adds CORS headers.
 *  2. Key-hiding: set the secret XAI_API_KEY on the worker. Then the "API key" you type in the app is
 *     really a PROXY_PASSWORD you choose (set it as a secret too). The worker checks it and swaps in the real key.
 *
 * Optional variable ALLOWED_ORIGIN, e.g. https://yourname.github.io (recommended). Defaults to *.
 * In the app: Settings -> API base URL = https://<your-worker>.workers.dev/v1
 */
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = env.ALLOWED_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': allowed === '*' ? '*' : (origin === allowed ? origin : allowed),
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (allowed !== '*' && origin && origin !== allowed) return new Response('Origin not allowed', { status: 403, headers: cors });

    const url = new URL(request.url);
    if (!url.pathname.startsWith('/v1/')) return new Response('Grok Assistant proxy is running. Use /v1/...', { status: 200, headers: cors });

    const headers = new Headers();
    headers.set('Content-Type', request.headers.get('Content-Type') || 'application/json');
    let auth = request.headers.get('Authorization') || '';
    if (env.XAI_API_KEY) {
      if (!env.PROXY_PASSWORD || auth !== 'Bearer ' + env.PROXY_PASSWORD) return new Response('Bad proxy password', { status: 401, headers: cors });
      auth = 'Bearer ' + env.XAI_API_KEY;
    }
    headers.set('Authorization', auth);

    const upstream = await fetch('https://api.x.ai' + url.pathname + url.search, {
      method: request.method,
      headers,
      body: request.method === 'GET' ? undefined : request.body,
    });
    const out = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(cors)) out.set(k, v);
    out.delete('set-cookie');
    return new Response(upstream.body, { status: upstream.status, headers: out }); // body is streamed through
  },
};
