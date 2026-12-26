/*
  Fuel Tracker AI proxy - a Cloudflare Worker (free plan is plenty).

  Why: an API key inside a web app can be read by anyone who gets at the browser.
  This Worker keeps your real keys as encrypted Cloudflare "secrets". The app only knows an
  ACCESS_CODE, which you can change at any time to cut off a lost phone, and the Worker
  only forwards the two kinds of request the app makes.

  Secrets / settings (Worker > Settings > Variables and Secrets):
    ACCESS_CODE        required. A long random password you also type into the app.
    ANTHROPIC_API_KEY  for Claude (optional if you only use OpenAI).
    OPENAI_API_KEY     for OpenAI (optional if you only use Claude).
    ALLOWED_ORIGIN     optional. Your app's address, e.g. https://yourname.github.io  (no trailing slash)
    DAILY_LIMIT        optional. Requests allowed per day (needs the USAGE KV binding). Default 100.
  Optional KV namespace binding named USAGE turns on the daily limit.
*/

const ROUTES = {
  '/anthropic/v1/messages': { upstream: 'https://api.anthropic.com/v1/messages', provider: 'anthropic' },
  '/openai/v1/chat/completions': { upstream: 'https://api.openai.com/v1/chat/completions', provider: 'openai' },
};
// Big enough for a receipt photo (the app shrinks them to about 100-300 KB before sending).
const MAX_BODY_BYTES = 1_500_000;

function corsHeaders(request, env) {
  const origin = request.headers.get('origin') ?? '';
  const allowed = env.ALLOWED_ORIGIN ? (origin === env.ALLOWED_ORIGIN ? origin : 'null') : '*';
  return {
    'access-control-allow-origin': allowed,
    'access-control-allow-methods': 'POST, OPTIONS',
    // The Anthropic SDK sends several x-stainless-* headers, so echo back whatever was asked for.
    'access-control-allow-headers': request.headers.get('access-control-request-headers') ?? 'content-type, authorization, x-api-key',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function reply(request, env, status, message) {
  return new Response(JSON.stringify({ type: 'error', error: { type: 'proxy_error', message } }), {
    status,
    headers: { 'content-type': 'application/json', ...corsHeaders(request, env) },
  });
}

/** Compares secrets without leaking how much matched through timing. */
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function underDailyLimit(env) {
  if (!env.USAGE) return true;
  const key = `count:${new Date().toISOString().slice(0, 10)}`;
  const count = Number((await env.USAGE.get(key)) ?? 0);
  if (count >= Number(env.DAILY_LIMIT ?? 100)) return false;
  await env.USAGE.put(key, String(count + 1), { expirationTtl: 60 * 60 * 48 });
  return true;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });

    const route = ROUTES[new URL(request.url).pathname];
    if (!route || request.method !== 'POST') return reply(request, env, 404, 'Not found');
    if (env.ALLOWED_ORIGIN && request.headers.get('origin') !== env.ALLOWED_ORIGIN) return reply(request, env, 403, 'Origin not allowed');
    if (!env.ACCESS_CODE) return reply(request, env, 500, 'ACCESS_CODE is not set on the proxy');

    // The app sends the access code where a key would normally go
    // (the Anthropic library uses "Authorization: Bearer", older versions used x-api-key).
    const sent = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '') || (request.headers.get('x-api-key') ?? '');
    if (!(await sameSecret(sent, env.ACCESS_CODE))) return reply(request, env, 401, 'Wrong access code');

    const realKey = route.provider === 'anthropic' ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY;
    if (!realKey) return reply(request, env, 500, `No API key is set on the proxy for ${route.provider}`);

    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) return reply(request, env, 413, 'Request too large');
    if (!(await underDailyLimit(env))) return reply(request, env, 429, 'Daily limit reached');

    const headers = { 'content-type': 'application/json' };
    if (route.provider === 'anthropic') {
      headers['x-api-key'] = realKey;
      headers['anthropic-version'] = request.headers.get('anthropic-version') ?? '2023-06-01';
      const beta = request.headers.get('anthropic-beta');
      if (beta) headers['anthropic-beta'] = beta;
    } else {
      headers.authorization = `Bearer ${realKey}`;
    }

    const upstream = await fetch(route.upstream, { method: 'POST', headers, body });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json', ...corsHeaders(request, env) },
    });
  },
};
