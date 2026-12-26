import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../cloud/worker.js';

class MemoryKV {
  store = new Map<string, string>();
  async get(k: string, type?: string) {
    const v = this.store.get(k);
    return v === undefined ? null : type === 'json' ? JSON.parse(v) : v;
  }
  async put(k: string, v: string) {
    this.store.set(k, v);
  }
  async delete(k: string) {
    this.store.delete(k);
  }
}

const APP = 'https://me.github.io/fuel-tracker/';
const makeEnv = () => ({ APP_URL: APP, TOKENS: new MemoryKV(), GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret', MS_CLIENT_ID: 'mid', MS_CLIENT_SECRET: 'msecret' });
const HELPER = 'https://helper.dev';
const post = (path: string, body: unknown, origin = 'https://me.github.io') =>
  new Request(`${HELPER}${path}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });

afterEach(() => vi.unstubAllGlobals());

async function signIn(env: ReturnType<typeof makeEnv>, provider: 'google' | 'onedrive', refresh = 'refresh-1') {
  const providerCalls: { url: string; body: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    providerCalls.push({ url, body: String(init.body) });
    const grant = new URLSearchParams(String(init.body)).get('grant_type');
    if (grant === 'authorization_code') return new Response(JSON.stringify({ access_token: 'a0', refresh_token: refresh, expires_in: 3600 }));
    if (grant === 'refresh_token') return new Response(JSON.stringify({ access_token: 'a1', expires_in: 3600, ...(provider === 'onedrive' ? { refresh_token: 'refresh-2' } : {}) }));
    return new Response('{}');
  }));
  const start = await worker.fetch(new Request(`${HELPER}/auth/${provider}/start`), env);
  const consent = new URL(start.headers.get('location')!);
  const back = await worker.fetch(new Request(`${HELPER}/auth/callback?code=c0&state=${consent.searchParams.get('state')}`), env);
  const appUrl = new URL(back.headers.get('location')!);
  const code = new URLSearchParams(appUrl.hash.split('?')[1]).get('cloud')!;
  return { consent, appUrl, code, providerCalls };
}

describe('cloud backup helper', () => {
  it('asks Google only for access to its own files, with PKCE and offline access', async () => {
    const env = makeEnv();
    const { consent, appUrl, code, providerCalls } = await signIn(env, 'google');
    expect(consent.origin + consent.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(consent.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    expect(consent.searchParams.get('code_challenge_method')).toBe('S256');
    expect(consent.searchParams.get('access_type')).toBe('offline');
    expect(consent.searchParams.get('redirect_uri')).toBe(`${HELPER}/auth/callback`);
    // Back to the app's Settings, with the code after the # (never sent to a server).
    expect(appUrl.origin + appUrl.pathname).toBe(APP);
    expect(appUrl.hash).toMatch(/^#\/settings\?cloud=.+&provider=google$/);
    expect(code.length).toBeGreaterThan(30);
    // The secret goes to Google from the helper, and the refresh token is stored under a hash, not the code.
    expect(providerCalls[0].body).toContain('client_secret=gsecret');
    const keys = [...env.TOKENS.store.keys()];
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain(code);
  });

  it('swaps the code for a short-lived token, only for the app', async () => {
    const env = makeEnv();
    const { code } = await signIn(env, 'google');
    const res = await worker.fetch(post('/token', { code }), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ provider: 'google', accessToken: 'a1', expiresIn: 3600 });
    expect(res.headers.get('access-control-allow-origin')).toBe('https://me.github.io');
    expect((await worker.fetch(post('/token', { code }, 'https://evil.example'), env)).status).toBe(403);
    expect((await worker.fetch(post('/token', { code: 'x'.repeat(40) }), env)).status).toBe(401);
  });

  it('keeps the newest Microsoft refresh token and uses the app folder scope', async () => {
    const env = makeEnv();
    const { consent, code } = await signIn(env, 'onedrive');
    expect(consent.searchParams.get('scope')).toBe('offline_access Files.ReadWrite.AppFolder');
    expect(consent.pathname).toBe('/consumers/oauth2/v2.0/authorize');
    await worker.fetch(post('/token', { code }), env);
    expect([...env.TOKENS.store.values()][0]).toContain('refresh-2');
  });

  it('forgets the sign-in on disconnect', async () => {
    const env = makeEnv();
    const { code } = await signIn(env, 'google');
    expect((await worker.fetch(post('/disconnect', { code }), env)).status).toBe(200);
    expect(env.TOKENS.store.size).toBe(0);
    expect((await worker.fetch(post('/token', { code }), env)).status).toBe(401);
  });

  it('refuses an unknown or replayed sign-in state', async () => {
    const env = makeEnv();
    const res = await worker.fetch(new Request(`${HELPER}/auth/callback?code=c0&state=made-up`), env);
    expect(res.headers.get('location')).toContain('cloud-error=');
  });

  it('says clearly when a drive is not set up on the helper', async () => {
    const env = { ...makeEnv(), MS_CLIENT_ID: '' };
    const res = await worker.fetch(new Request(`${HELPER}/auth/onedrive/start`), env);
    expect(new URLSearchParams(res.headers.get('location')!.split('?')[1]).get('cloud-error')).toBe("onedrive isn't set up on the helper yet");
  });
});
