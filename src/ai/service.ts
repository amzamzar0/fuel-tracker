/*
  The AI service: the one place the rest of the app talks to.

  - Reads and saves AI settings (in the aiSettings table, which backups and exports never include).
  - Refuses to do anything while AI is switched off.
  - Builds the summary from your data, picks the provider, and loads its code only when needed.
*/
import { RECEIPT_PROMPT, RECEIPT_SCHEMA, RECEIPT_SYSTEM } from './receipt';
import { cleanGuess, type ReceiptGuess } from '../domain/receiptText';
import { todayIso } from '../domain/reminders';
import { db } from '../data/db';
import { getActiveVehicle } from '../data/repositories/vehicles';
import { listFuelEntries } from '../data/repositories/fuel';
import { listMaintenance } from '../data/repositories/maintenance';
import { listOpenReminders } from '../data/repositories/reminders';
import { listStations } from '../data/repositories/stations';
import { buildContext, restoreStationNames, type AIContext } from './context';
import { makeSnapshot, type DataSnapshot } from './snapshot';
import { SYSTEM_PROMPT, userMessage } from './prompts';
import { runTool, TOOLS } from './tools';
import { AIError, DEFAULT_AI_SETTINGS, type AIProvider, type AISettings, type AITask, type Connection, type ConnectionMode, type ProviderAnswer, type ProviderId } from './types';

const CONFIG_KEY = 'config';
const secretKey = (connection: ConnectionMode, provider: ProviderId) => (connection === 'proxy' ? 'secret:proxy' : `secret:device:${provider}`);

export async function getAISettings(): Promise<AISettings> {
  const saved = (await db.aiSettings.get(CONFIG_KEY))?.value as Partial<AISettings> | undefined;
  return {
    ...DEFAULT_AI_SETTINGS,
    ...saved,
    models: { ...DEFAULT_AI_SETTINGS.models, ...saved?.models },
    sharing: { ...DEFAULT_AI_SETTINGS.sharing, ...saved?.sharing },
  };
}

export async function saveAISettings(settings: AISettings): Promise<void> {
  await db.aiSettings.put({ key: CONFIG_KEY, value: settings });
}

/** The API key (device mode) or access code (proxy mode). Stored on this device only. */
export async function getSecret(connection: ConnectionMode, provider: ProviderId): Promise<string> {
  return ((await db.aiSettings.get(secretKey(connection, provider)))?.value as string | undefined) ?? '';
}

export async function setSecret(connection: ConnectionMode, provider: ProviderId, value: string): Promise<void> {
  const key = secretKey(connection, provider);
  if (value.trim()) await db.aiSettings.put({ key, value: value.trim() });
  else await db.aiSettings.delete(key);
}

/** Removes every saved key and access code from this device. */
export async function forgetAllSecrets(): Promise<void> {
  const keys = (await db.aiSettings.toCollection().primaryKeys()).filter((k) => String(k).startsWith('secret:'));
  await db.aiSettings.bulkDelete(keys);
}

/** Checks a proxy address. Must be https (http is only allowed for a proxy running on this computer). */
export function validProxyUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export const DIRECT_URLS: Record<ProviderId, string> = { anthropic: 'https://api.anthropic.com', openai: 'https://api.openai.com' };

/** Works out where to send requests. Pure, so it can be tested. */
export function buildConnection(settings: AISettings, secret: string): Connection {
  if (!secret) throw new AIError(settings.connection === 'proxy' ? 'Add your proxy access code in AI settings.' : 'Add your API key in AI settings.');
  if (settings.connection === 'device') return { baseUrl: DIRECT_URLS[settings.provider], credential: secret };
  const base = validProxyUrl(settings.proxyUrl);
  if (!base) throw new AIError('Add a valid proxy address (starting https://) in AI settings.');
  return { baseUrl: `${base}/${settings.provider}`, credential: secret };
}

/** Loads only the chosen provider's code, the first time it's needed. */
async function loadProvider(id: ProviderId): Promise<AIProvider> {
  if (id === 'anthropic') return (await import('./providers/anthropic')).anthropicProvider;
  return (await import('./providers/openai')).openaiProvider;
}

/** The active vehicle's data, read fresh from the database. */
export async function loadSnapshot(): Promise<DataSnapshot> {
  const vehicle = (await getActiveVehicle()) ?? null;
  const [entries, records, reminders, stations] = vehicle
    ? await Promise.all([listFuelEntries(vehicle.id), listMaintenance(vehicle.id), listOpenReminders(vehicle.id), listStations()])
    : [[], [], [], []];
  return makeSnapshot({ vehicle, entries, records, reminders, stations });
}

/** Exactly what would be sent with the next request, for the preview screen. */
export async function previewContext(settings?: AISettings): Promise<AIContext> {
  const s = settings ?? (await getAISettings());
  return buildContext(await loadSnapshot(), s.sharing);
}

async function prepare(): Promise<{ settings: AISettings; connection: Connection; provider: AIProvider }> {
  const settings = await getAISettings();
  if (!settings.enabled) throw new AIError('AI is switched off. You can turn it on in Settings.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AIError("You're offline. AI needs an internet connection; everything else still works.");
  const connection = buildConnection(settings, await getSecret(settings.connection, settings.provider));
  return { settings, connection, provider: await loadProvider(settings.provider) };
}

/** Asks the AI one thing about the active vehicle. */
export async function ask(task: AITask, question?: string, signal?: AbortSignal): Promise<ProviderAnswer> {
  if (task === 'question' && !question?.trim()) throw new AIError('Type a question first.');
  const { settings, connection, provider } = await prepare();
  const snapshot = await loadSnapshot();
  if (!snapshot.vehicle) throw new AIError('Add a vehicle and some fill-ups first.');
  const answer = await provider.run(connection, {
    model: settings.models[settings.provider],
    system: SYSTEM_PROMPT,
    userText: userMessage(task, buildContext(snapshot, settings.sharing), question),
    tools: TOOLS,
    runTool: (name, input) => runTool(snapshot, settings.sharing, name, input),
    signal,
  });
  return { ...answer, text: restoreStationNames(answer.text, snapshot, settings.sharing) };
}

/**
 * Reads a receipt photo with AI. Only the photo is sent: none of your other data.
 * imageDataUrl should already be shrunk (see ui/photo.ts shrinkForAI).
 */
export async function readReceiptWithAI(imageDataUrl: string, signal?: AbortSignal): Promise<ReceiptGuess> {
  const { settings, connection, provider } = await prepare();
  const text = await provider.readImage(connection, {
    model: settings.models[settings.provider],
    system: RECEIPT_SYSTEM,
    prompt: RECEIPT_PROMPT,
    imageBase64: imageDataUrl.replace(/^data:image\/\w+;base64,/, ''),
    schema: RECEIPT_SCHEMA as unknown as Record<string, unknown>,
    signal,
  });
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AIError("The AI's answer couldn't be read. Try again, or read it on the phone.");
  }
  return cleanGuess(parsed, todayIso());
}

/** Sends a tiny request containing none of your data, to check the key or proxy works. */
export async function testConnection(): Promise<string> {
  const { settings, connection, provider } = await prepare();
  const answer = await provider.run(connection, {
    model: settings.models[settings.provider],
    system: 'This is a connection test. Reply with the single word OK.',
    userText: 'Connection test',
    tools: [],
    runTool: () => '{}',
  });
  return answer.text;
}
