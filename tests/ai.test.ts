import { describe, expect, it, vi } from 'vitest';
import type { FuelEntry, MaintenanceRecord, Reminder, Station, Vehicle } from '../src/domain/types';
import { makeSnapshot } from '../src/ai/snapshot';
import { buildContext, restoreStationNames } from '../src/ai/context';
import { runTool, TOOLS, describeCall } from '../src/ai/tools';
import { buildInsights } from '../src/ai/insights';
import { userMessage } from '../src/ai/prompts';
import { buildConnection, validProxyUrl } from '../src/ai/service';
import { runOpenAI } from '../src/ai/providers/openai';
import { runClaude, type ClaudeClient } from '../src/ai/providers/anthropic';
import { AIError, DEFAULT_AI_SETTINGS, DEFAULT_SHARING, type ProviderRequest } from '../src/ai/types';
import { summarise } from '../src/domain/summary';

const G = 4.54609;
let n = 0;
function fill(p: Partial<FuelEntry> & { litres: number; isFull: boolean; dateTime: string }): FuelEntry {
  n += 1;
  return {
    id: `f${n}`, createdAt: '', updatedAt: '', vehicleId: 'car', fuelType: 'E10', pricePerLitrePence: 140,
    totalPence: Math.round(p.litres * (p.pricePerLitrePence ?? 140)), onReserve: false, missedPrevious: false, ...p,
  };
}

const vehicle: Vehicle = {
  id: 'car', createdAt: '', updatedAt: '', make: 'Ford', model: 'Fiesta', year: 2019, registration: 'AB12 CDE',
  fuelType: 'E10', distanceMode: 'odometer', tankCapacityLitres: 50, notes: 'private vehicle note',
};
const stations: Station[] = [
  { id: 'tesco', createdAt: '', updatedAt: '', name: 'Tesco Extra', area: 'Leeds LS1' },
  { id: 'shell', createdAt: '', updatedAt: '', name: 'Shell Ring Road', area: 'Leeds LS2' },
];
// Tanks: 50, 50, 50 mpg then 40 mpg (20% below the 47.4 average), plus a partial with a note.
const entries: FuelEntry[] = [
  fill({ dateTime: '2026-08-01T09:00', litres: 40, isFull: true, odometerMiles: 1000, stationId: 'shell', pricePerLitrePence: 150 }),
  fill({ dateTime: '2026-08-20T09:00', litres: 10 * G, isFull: true, odometerMiles: 1500, stationId: 'tesco', pricePerLitrePence: 136 }),
  fill({ dateTime: '2026-09-10T09:00', litres: 2, isFull: false, odometerMiles: 1600, stationId: 'shell', pricePerLitrePence: 150, notes: 'secret note' }),
  fill({ dateTime: '2026-09-15T09:00', litres: 10 * G - 2, isFull: true, odometerMiles: 2000, stationId: 'shell', pricePerLitrePence: 150 }),
  fill({ dateTime: '2026-10-05T09:00', litres: 10 * G, isFull: true, odometerMiles: 2500, stationId: 'tesco', pricePerLitrePence: 136 }),
  fill({ dateTime: '2026-11-01T09:00', litres: 10 * G, isFull: true, odometerMiles: 2900, stationId: 'shell', pricePerLitrePence: 150, drivingCondition: 'town' }),
];
const records: MaintenanceRecord[] = [
  { id: 'm1', createdAt: '', updatedAt: '', profileId: 'me', vehicleId: 'car', category: 'service', title: 'Annual service', date: '2026-09-01', costPence: 18900, notes: 'garage said pads 30%' },
  { id: 'm2', createdAt: '', updatedAt: '', profileId: 'me', vehicleId: 'car', category: 'parking', title: 'Car park', date: '2026-10-02', costPence: 450 },
];
const reminders: Reminder[] = [
  { id: 'r1', createdAt: '', updatedAt: '', profileId: 'me', vehicleId: 'car', category: 'mot', title: 'MOT due', dueDate: '2026-12-01', leadDays: 30, leadMiles: 500 },
];
const snap = makeSnapshot({ vehicle, entries, records, reminders, stations, today: '2026-12-24' });

describe('AI data summary (what leaves the device)', () => {
  it('leaves out registration, notes, station names and areas by default', () => {
    const json = JSON.stringify(buildContext(snap, DEFAULT_SHARING));
    for (const secret of ['AB12 CDE', 'secret note', 'private vehicle note', 'pads 30%', 'Tesco', 'Shell', 'Leeds', 'LS1']) expect(json).not.toContain(secret);
    expect(json).toContain('Station A');
    expect(json).not.toMatch(/"id"/); // no record ids
  });

  it('includes them only when switched on', () => {
    const json = JSON.stringify(buildContext(snap, { ...DEFAULT_SHARING, registration: true, notes: true, stationNames: true }));
    for (const s of ['AB12 CDE', 'secret note', 'Tesco Extra', 'pads 30%']) expect(json).toContain(s);
    expect(json).not.toContain('Leeds'); // areas are never sent
  });

  it('puts real station names back into answers on the device', () => {
    expect(restoreStationNames('Station B is cheaper than Station A. Station Z?', snap, DEFAULT_SHARING)).toBe('Tesco Extra is cheaper than Shell Ring Road. Station Z?');
  });

  it('can hide vehicle details, maintenance and reminders', () => {
    const ctx = buildContext(snap, { ...DEFAULT_SHARING, vehicleDetails: false, maintenance: false, reminders: false });
    expect(JSON.stringify(ctx.vehicle)).not.toContain('Ford');
    expect(ctx.maintenance).toBe('not shared');
    expect(ctx.reminders).toBe('not shared');
  });

  it('uses the engine figures, never its own maths', () => {
    const ctx = buildContext(snap, DEFAULT_SHARING);
    const s = summarise(entries, snap.tanks);
    expect(ctx.summary.average_mpg).toBe(Math.round(s.averageMpg! * 10) / 10);
    expect(ctx.recent_tanks.map((t) => t.mpg)).toEqual([50, 50, 50, 40]);
    expect(ctx.recent_tanks[1].partial_refills).toBe(1); // the 2 L partial is counted, not dropped
  });
});

describe('AI tools (exact numbers from the app)', () => {
  const call = (name: string, input: unknown, sharing = DEFAULT_SHARING) => JSON.parse(runTool(snap, sharing, name, input));

  it('fuel_economy matches the dashboard average over all time', () => {
    const r = call('fuel_economy', { from: '2000-01-01', to: '2099-12-31' });
    expect(r.average_mpg).toBe(Math.round(summarise(entries, snap.tanks).averageMpg! * 10) / 10);
    expect(r.confirmed_tanks).toBe(4);
    expect(r.miles).toBe(1900);
  });

  it('fuel_economy for a date range only counts tanks that ended in it', () => {
    const r = call('fuel_economy', { from: '2026-10-01', to: '2026-11-30' });
    expect(r.confirmed_tanks).toBe(2);
    expect(r.average_mpg).toBe(Math.round((900 / 20) * 10) / 10); // 900 miles / 20 gallons = 45.0
  });

  it('fuel_spend counts every purchase, partial or full', () => {
    const r = call('fuel_spend', { from: '2026-09-01', to: '2026-09-30' });
    expect(r.fill_ups).toBe(2);
    expect(r.litres).toBeCloseTo(10 * G, 1);
  });

  it('rejects bad dates instead of guessing', () => {
    expect(call('fuel_economy', { from: 'last year', to: '2026-01-01' }).error).toBeTruthy();
    expect(call('fuel_economy', null).error).toBeTruthy();
    expect(call('no_such_tool', {}).error).toBeTruthy();
  });

  it('respects the sharing choices', () => {
    expect(call('cost_totals', { from: '2026-01-01', to: '2026-12-31' }, { ...DEFAULT_SHARING, maintenance: false }).error).toBeTruthy();
    const costs = call('cost_totals', { from: '2026-01-01', to: '2026-12-31' });
    expect(costs.total_gbp).toBe(193.5);
    const prices = call('station_prices', { fuel_type: 'E10' });
    expect(prices.stations[0]).toMatchObject({ station: 'Station B', average_ppl: 136 });
    expect(JSON.stringify(prices)).not.toContain('Tesco');
  });

  it('every tool schema is strict and describes its calls', () => {
    for (const t of TOOLS) {
      expect(t.parameters.additionalProperties).toBe(false);
      expect(t.parameters.required).toEqual(Object.keys(t.parameters.properties));
    }
    expect(describeCall('fuel_economy', { from: '2026-01-01', to: '2026-02-01' })).toBe('fuel_economy (2026-01-01 to 2026-02-01)');
  });
});

describe('free insights', () => {
  const names = (id: string) => stations.find((s) => s.id === id)!.name;
  it('flags a tank well below average, cheaper stations and overdue reminders', () => {
    const ids = buildInsights(snap, names).map((i) => i.id);
    expect(ids).toContain('latest-down');
    expect(ids).toContain('cheaper-station');
    expect(ids).toContain('overdue');
    const station = buildInsights(snap, names).find((i) => i.id === 'cheaper-station')!;
    expect(station.text).toContain('Tesco Extra');
    expect(station.text).toContain('14.0p'); // 150 - 136
  });

  it('stays quiet with too little data', () => {
    const few = makeSnapshot({ vehicle, entries: entries.slice(0, 2), records: [], reminders: [], stations, today: '2026-08-21' });
    expect(buildInsights(few)).toEqual([]);
  });

  it('mentions tanks left out of the average and long gaps', () => {
    const missed = [...entries, fill({ dateTime: '2026-11-05T09:00', litres: 30, isFull: true, odometerMiles: 3300, missedPrevious: true })];
    const s = makeSnapshot({ vehicle, entries: missed, records: [], reminders: [], stations, today: '2027-02-01' });
    const ids = buildInsights(s).map((i) => i.id);
    expect(ids).toContain('doubtful');
    expect(ids).toContain('stale');
  });
});

describe('connection settings', () => {
  it('only accepts https proxies (http only for localhost)', () => {
    expect(validProxyUrl('https://fuel.me.workers.dev/')).toBe('https://fuel.me.workers.dev');
    expect(validProxyUrl('http://localhost:8787')).toBe('http://localhost:8787');
    expect(validProxyUrl('http://fuel.me.workers.dev')).toBeNull();
    expect(validProxyUrl('not a url')).toBeNull();
  });

  it('builds direct and proxy connections', () => {
    const on = { ...DEFAULT_AI_SETTINGS, enabled: true };
    expect(buildConnection({ ...on, connection: 'device', provider: 'openai' }, 'sk-x')).toEqual({ baseUrl: 'https://api.openai.com', credential: 'sk-x' });
    expect(buildConnection({ ...on, proxyUrl: 'https://p.dev/' }, 'code')).toEqual({ baseUrl: 'https://p.dev/anthropic', credential: 'code' });
    expect(() => buildConnection(on, '')).toThrow(AIError);
    expect(() => buildConnection({ ...on, proxyUrl: '' }, 'code')).toThrow(/proxy address/);
  });

  it('puts the data in the user message as JSON', () => {
    const msg = userMessage('question', { a: 1 }, ' Best month? ');
    expect(msg).toContain('{"a":1}');
    expect(msg).toContain('Request: Best month?');
  });
});

function request(over: Partial<ProviderRequest> = {}): ProviderRequest {
  return { model: 'm', system: 'sys', userText: 'hello', tools: TOOLS, runTool: (name, input) => runTool(snap, DEFAULT_SHARING, name, input), ...over };
}

describe('OpenAI provider (fake network)', () => {
  it('runs tools locally and returns the final answer', async () => {
    const bodies: any[] = [];
    const replies = [
      { choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'fuel_economy', arguments: '{"from":"2026-10-01","to":"2026-11-30"}' } }] } }] },
      { choices: [{ finish_reason: 'stop', message: { content: 'You averaged 45.0 MPG.' } }] },
    ];
    const fakeFetch = vi.fn(async (url: string, init: RequestInit) => {
      bodies.push({ url, headers: init.headers, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify(replies.shift()), { status: 200 });
    });
    const answer = await runOpenAI({ baseUrl: 'https://p.dev/openai', credential: 'code' }, request(), fakeFetch as unknown as typeof fetch);
    expect(answer).toEqual({ text: 'You averaged 45.0 MPG.', toolCalls: ['fuel_economy (2026-10-01 to 2026-11-30)'] });
    expect(bodies[0].url).toBe('https://p.dev/openai/v1/chat/completions');
    expect(bodies[0].headers.authorization).toBe('Bearer code');
    const toolMsg = bodies[1].body.messages.find((m: any) => m.role === 'tool');
    expect(JSON.parse(toolMsg.content).average_mpg).toBe(45);
  });

  it('turns HTTP errors into plain English', async () => {
    const fakeFetch = async () => new Response('{}', { status: 401 });
    await expect(runOpenAI({ baseUrl: 'x', credential: 'bad' }, request(), fakeFetch as unknown as typeof fetch)).rejects.toThrow(/rejected/);
  });
});

describe('Claude provider (fake client)', () => {
  function fake(replies: any[]) {
    const calls: any[] = [];
    const client: ClaudeClient = {
      beta: {
        messages: {
          create: async (body: any) => {
            calls.push(structuredClone(body));
            return replies.shift();
          },
        },
      },
    };
    return { client, calls };
  }

  it('loops through tool calls and sends the reply back unchanged', async () => {
    const first = { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't1', name: 'fuel_spend', input: { from: '2026-09-01', to: '2026-09-30' } }] };
    const { client, calls } = fake([first, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'You spent £63.65.' }] }]);
    const answer = await runClaude(client, request({ model: 'claude-opus-5-6' }));
    expect(answer.text).toBe('You spent £63.65.');
    expect(calls[0].fallbacks).toBe('default');
    expect(calls[0].tools[0].strict).toBe(true);
    expect(calls[1].messages[1]).toEqual({ role: 'assistant', content: first.content });
    expect(calls[1].messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
  });

  it('does not ask Haiku for server fallbacks', async () => {
    const { client, calls } = fake([{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'OK' }] }]);
    await runClaude(client, request({ model: 'claude-haiku-5-5', tools: [] }));
    expect(calls[0].fallbacks).toBeUndefined();
    expect(calls[0].tools).toBeUndefined();
  });

  it('reports a refusal clearly', async () => {
    const { client } = fake([{ stop_reason: 'refusal', content: [] }]);
    await expect(runClaude(client, request())).rejects.toThrow(/declined/);
  });
});
