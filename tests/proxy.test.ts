import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../proxy/worker.js';

const env = { ACCESS_CODE: 'let-me-in-123', ANTHROPIC_API_KEY: 'sk-ant-real', OPENAI_API_KEY: 'sk-real' };
const post = (path: string, headers: Record<string, string>, body = '{"model":"x"}') =>
  new Request(`https://proxy.dev${path}`, { method: 'POST', headers: { origin: 'https://me.github.io', ...headers }, body });

afterEach(() => vi.unstubAllGlobals());

function stubUpstream() {
  const upstream = vi.fn(async (_url: string, _init: RequestInit) => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', upstream);
  return upstream;
}

describe('AI proxy worker', () => {
  it('rejects a wrong access code without calling the provider', async () => {
    const upstream = stubUpstream();
    const res = await worker.fetch(post('/anthropic/v1/messages', { 'x-api-key': 'guess' }), env);
    expect(res.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('swaps the access code for the real Claude key', async () => {
    const upstream = stubUpstream();
    const res = await worker.fetch(post('/anthropic/v1/messages', { authorization: `Bearer ${env.ACCESS_CODE}`, 'anthropic-beta': 'server-side-fallback-2026-07-01' }), env);
    expect(res.status).toBe(200);
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const h = init.headers as Record<string, string>;
    expect(h['x-api-key']).toBe('sk-ant-real');
    expect(h['anthropic-beta']).toBe('server-side-fallback-2026-07-01');
    expect(JSON.stringify(h)).not.toContain(env.ACCESS_CODE);
    expect(h.authorization).toBeUndefined();
  });

  it('also accepts the code in x-api-key', async () => {
    stubUpstream();
    expect((await worker.fetch(post('/anthropic/v1/messages', { 'x-api-key': env.ACCESS_CODE }), env)).status).toBe(200);
  });

  it('swaps the access code for the real OpenAI key', async () => {
    const upstream = stubUpstream();
    await worker.fetch(post('/openai/v1/chat/completions', { authorization: `Bearer ${env.ACCESS_CODE}` }), env);
    expect((upstream.mock.calls[0][1].headers as Record<string, string>).authorization).toBe('Bearer sk-real');
  });

  it('only forwards the two endpoints the app uses', async () => {
    const upstream = stubUpstream();
    expect((await worker.fetch(post('/anthropic/v1/files', { 'x-api-key': env.ACCESS_CODE }), env)).status).toBe(404);
    expect((await worker.fetch(new Request('https://proxy.dev/anthropic/v1/messages'), env)).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('answers CORS preflight and can restrict the origin', async () => {
    const pre = await worker.fetch(
      new Request('https://proxy.dev/anthropic/v1/messages', { method: 'OPTIONS', headers: { origin: 'https://me.github.io', 'access-control-request-headers': 'x-api-key, x-stainless-os' } }),
      env,
    );
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers')).toContain('x-stainless-os');
    stubUpstream();
    const res = await worker.fetch(post('/anthropic/v1/messages', { 'x-api-key': env.ACCESS_CODE }), { ...env, ALLOWED_ORIGIN: 'https://other.site' });
    expect(res.status).toBe(403);
  });

  it('enforces the daily limit when a KV store is bound', async () => {
    stubUpstream();
    const store = new Map<string, string>();
    const USAGE = { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => void store.set(k, v) };
    const e = { ...env, USAGE, DAILY_LIMIT: '2' };
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await worker.fetch(post('/anthropic/v1/messages', { 'x-api-key': env.ACCESS_CODE }), e)).status);
    expect(statuses).toEqual([200, 200, 429]);
  });
});
