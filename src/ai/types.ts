/*
  The AI layer's shared shapes.

  Rules this folder follows:
  - It is optional. With AI switched off (the default) nothing in here sends anything anywhere.
  - It never changes your data and never works out MPG itself. Numbers come from the app's own
    engine (domain/), either in the summary we send or through the "tools" the AI can call.
  - The domain/ folder never imports from here, so this whole folder can be deleted without
    breaking the fuel calculations.
*/

export type ProviderId = 'anthropic' | 'openai';

/**
 * How the app reaches the provider.
 * - 'proxy': your own small server (e.g. a free Cloudflare Worker) holds the real API key. Recommended.
 * - 'device': the API key is kept in this browser. Convenient, but NOT secure (see README).
 */
export type ConnectionMode = 'proxy' | 'device';

/** What may be included in the data summary. Everything else is never sent. */
export interface SharingChoices {
  /** Make, model, year, engine size and fuel type. */
  vehicleDetails: boolean;
  /** Real station names. When off, stations become "Station A", "Station B"... Areas are never sent. */
  stationNames: boolean;
  /** Maintenance and cost records (category, date, cost, mileage). */
  maintenance: boolean;
  /** Open reminders (MOT, service...). */
  reminders: boolean;
  /** Your free-text notes. */
  notes: boolean;
  /** Number plate. */
  registration: boolean;
}

export const DEFAULT_SHARING: SharingChoices = {
  vehicleDetails: true,
  stationNames: false,
  maintenance: true,
  reminders: true,
  notes: false,
  registration: false,
};

export interface AISettings {
  enabled: boolean;
  provider: ProviderId;
  connection: ConnectionMode;
  /** Model id per provider, so switching provider keeps each choice. */
  models: Record<ProviderId, string>;
  /** Your proxy's address, e.g. https://fuel-ai.yourname.workers.dev */
  proxyUrl: string;
  sharing: SharingChoices;
}

export const DEFAULT_AI_SETTINGS: AISettings = {
  enabled: false,
  provider: 'anthropic',
  connection: 'proxy',
  models: { anthropic: 'claude-opus-5-6', openai: 'gpt-5.4-mini' },
  proxyUrl: '',
  sharing: DEFAULT_SHARING,
};

export const MODEL_OPTIONS: Record<ProviderId, { value: string; label: string }[]> = {
  anthropic: [
    { value: 'claude-opus-5-6', label: 'Claude Opus 5.6 (best)' },
    { value: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (cheaper)' },
    { value: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest)' },
  ],
  openai: [
    { value: 'gpt-5.4-mini', label: 'GPT-5.4 mini' },
    { value: 'gpt-6-luna', label: 'GPT-6 Luna' },
    { value: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
  ],
};

/** The kinds of request the app can make. Each has its own instructions in prompts.ts. */
export type AITask = 'fuel-analysis' | 'recommendations' | 'maintenance' | 'monthly-report' | 'question';

/** A tool the AI may call to get exact numbers from the app. Schema is plain JSON Schema. */
export interface AITool {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
}

/** Everything a provider needs for one request. Providers never see the database. */
export interface ProviderRequest {
  model: string;
  system: string;
  userText: string;
  tools: AITool[];
  /** Runs a tool locally and returns its result as JSON text. */
  runTool: (name: string, input: unknown) => string;
  signal?: AbortSignal;
}

export interface ProviderAnswer {
  text: string;
  /** Tool calls made, e.g. "average_mpg(2026-01-01 to 2026-06-30)", shown under the answer. */
  toolCalls: string[];
}

/** Where to send the request and with what credential. Built by the service from settings. */
export interface Connection {
  /** e.g. https://api.anthropic.com or https://your-proxy.workers.dev/anthropic */
  baseUrl: string;
  /** The real API key ('device') or your proxy access code ('proxy'). */
  credential: string;
}

/** Every provider (Claude, OpenAI, a future local model) implements this. */
export interface AIProvider {
  id: ProviderId;
  label: string;
  run(conn: Connection, req: ProviderRequest): Promise<ProviderAnswer>;
  /** Reads an image and answers with JSON text matching req.schema. */
  readImage(conn: Connection, req: import('./receipt').ImageRequest): Promise<string>;
}

/** Errors shown to the person in plain English. */
export class AIError extends Error {}

/** Safety cap on tool-calling rounds per question. */
export const MAX_TOOL_ROUNDS = 6;
