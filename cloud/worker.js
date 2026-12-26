/*
  Fuel Tracker cloud backup helper - a Cloudflare Worker (the free plan is plenty).

  Why it exists: Google and Microsoft only give long-lasting sign-ins to apps that keep a
  "client secret", and a secret can't be kept inside a web app. This Worker keeps the secret,
  does the sign-in, and stores each phone's long-lasting sign-in ("refresh token") in Cloudflare KV.
  The phone only gets a random connection code, which it swaps here for short-lived
  (about 1 hour) access tokens when it backs up. Disconnecting in the app deletes the stored sign-in.

  The app asks only for access to its OWN backup files:
    Google Drive: drive.file (files this app created; it can't see your other files)
    OneDrive:     Files.ReadWrite.AppFolder (only the Apps/<your app name> folder)

  Settings (Worker > Settings > Variables and Secrets):
    APP_URL               required. Your app's address, e.g. https://yourname.github.io/fuel-tracker/
    GOOGLE_CLIENT_ID      } for Google Drive (secret)
    GOOGLE_CLIENT_SECRET  }
    MS_CLIENT_ID          } for OneDrive (secret)
    MS_CLIENT_SECRET      }
    MS_TENANT             optional. 'consumers' (personal accounts, default) or 'common'.
  Binding: a KV namespace bound as TOKENS.
*/

const PROVIDERS = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/drive.file',
    extra: { access_type: 'offline', prompt: 'consent' },
    id: (env) => env.GOOGLE_CLIENT_ID,
    secret: (env) => env.GOOGLE_CLIENT_SECRET,
  },
  onedrive: {
    authorize: (env) => `https://login.microsoftonline.com/${env.MS_TENANT || 'consumers'}/oauth2/v2.0/authorize`,
    token: (env) => `https://login.microsoftonline.com/${env.MS_TENANT || 'consumers'}/oauth2/v2.0/token`,
    scope: 'offline_access Files.ReadWrite.AppFolder',
    extra: { prompt: 'select_account' },
    id: (env) => env.MS_CLIENT_ID,
    secret: (env) => env.MS_CLIENT_SECRET,
  },
};

const at = (v, env) => (typeof v === 'function' ? v(env) : v);
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomCode = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(text) {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

function appOrigin(env) {
  return new URL(env.APP_URL).origin;
}

function cors(env) {
  return {
    'access-control-allow-origin': appOrigin(env),
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function json(env, status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(env) } });
}

/** Sends the browser back to the app. The connection code goes after the #, which is never sent to any server. */
function backToApp(env, params) {
  const url = new URL(env.APP_URL);
  url.hash = `/settings?${new URLSearchParams(params)}`;
  return Response.redirect(url.toString(), 302);
}

async function start(request, env, providerId) {
  const p = PROVIDERS[providerId];
  if (!p || !p.id(env) || !p.secret(env)) return backToApp(env, { 'cloud-error': `${providerId} isn't set up on the helper yet` });
  const state = randomCode(24);
  const verifier = randomCode(48);
  await env.TOKENS.put(`state:${state}`, JSON.stringify({ provider: providerId, verifier }), { expirationTtl: 600 });
  const url = new URL(at(p.authorize, env));
  const params = {
    client_id: p.id(env),
    redirect_uri: `${new URL(request.url).origin}/auth/callback`,
    response_type: 'code',
    scope: p.scope,
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    ...p.extra,
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return Response.redirect(url.toString(), 302);
}

async function tokenRequest(p, env, body) {
  const res = await fetch(at(p.token, env), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: p.id(env), client_secret: p.secret(env), ...body }),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

async function callback(request, env) {
  const q = new URL(request.url).searchParams;
  if (q.get('error')) return backToApp(env, { 'cloud-error': 'Sign-in was cancelled' });
  const saved = await env.TOKENS.get(`state:${q.get('state')}`, 'json');
  if (!saved) return backToApp(env, { 'cloud-error': 'Sign-in took too long. Try again' });
  await env.TOKENS.delete(`state:${q.get('state')}`);
  const p = PROVIDERS[saved.provider];
  const { ok, data } = await tokenRequest(p, env, {
    grant_type: 'authorization_code',
    code: q.get('code') ?? '',
    redirect_uri: `${new URL(request.url).origin}/auth/callback`,
    code_verifier: saved.verifier,
  });
  if (!ok || !data.refresh_token) return backToApp(env, { 'cloud-error': 'The sign-in could not be completed. Try again' });
  const code = randomCode(32);
  // Stored under a hash of the code, so the stored data alone can't be used to pretend to be the phone.
  await env.TOKENS.put(`conn:${await sha256(code)}`, JSON.stringify({ provider: saved.provider, refresh: data.refresh_token, created: new Date().toISOString() }));
  return backToApp(env, { cloud: code, provider: saved.provider });
}

async function token(request, env) {
  const { code } = await request.json().catch(() => ({}));
  if (typeof code !== 'string' || code.length < 20) return json(env, 400, { error: 'bad_request' });
  const key = `conn:${await sha256(code)}`;
  const conn = await env.TOKENS.get(key, 'json');
  if (!conn) return json(env, 401, { error: 'reconnect' });
  const p = PROVIDERS[conn.provider];
  const { ok, data } = await tokenRequest(p, env, { grant_type: 'refresh_token', refresh_token: conn.refresh, scope: p.scope });
  if (!ok) {
    if (data.error === 'invalid_grant') {
      await env.TOKENS.delete(key);
      return json(env, 401, { error: 'reconnect' });
    }
    return json(env, 502, { error: 'provider_error' });
  }
  // Microsoft hands out a new refresh token each time; keep the newest.
  if (data.refresh_token && data.refresh_token !== conn.refresh) await env.TOKENS.put(key, JSON.stringify({ ...conn, refresh: data.refresh_token }));
  return json(env, 200, { provider: conn.provider, accessToken: data.access_token, expiresIn: data.expires_in ?? 3600 });
}

async function disconnect(request, env) {
  const { code } = await request.json().catch(() => ({}));
  if (typeof code !== 'string') return json(env, 400, { error: 'bad_request' });
  const key = `conn:${await sha256(code)}`;
  const conn = await env.TOKENS.get(key, 'json');
  if (conn?.provider === 'google') {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(conn.refresh)}`, { method: 'POST' }).catch(() => {});
  }
  await env.TOKENS.delete(key);
  return json(env, 200, { ok: true });
}

export default {
  async fetch(request, env) {
    if (!env.APP_URL || !env.TOKENS) return new Response('Helper not set up: add APP_URL and the TOKENS KV binding.', { status: 500 });
    const url = new URL(request.url);
    const startMatch = url.pathname.match(/^\/auth\/(google|onedrive)\/start$/);
    if (request.method === 'GET' && startMatch) return start(request, env, startMatch[1]);
    if (request.method === 'GET' && url.pathname === '/auth/callback') return callback(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    if (request.method === 'POST') {
      // Only your app may ask for tokens.
      if (request.headers.get('origin') !== appOrigin(env)) return json(env, 403, { error: 'origin' });
      if (url.pathname === '/token') return token(request, env);
      if (url.pathname === '/disconnect') return disconnect(request, env);
    }
    return new Response('Not found', { status: 404 });
  },
};
