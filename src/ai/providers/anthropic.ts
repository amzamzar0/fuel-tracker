/*
  Claude, through Anthropic's official SDK.
  This file is only downloaded when you actually ask the AI something (see service.ts),
  so the app stays small and fully offline-capable when AI is off.

  - 'device' mode: talks to api.anthropic.com with your key. The SDK calls this
    "dangerouslyAllowBrowser" because anyone with access to this browser could read the key.
  - 'proxy' mode: talks to your own proxy, sending your access code instead of a key.
    The proxy swaps in the real key, which never reaches the phone.
*/
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessageParam, BetaToolResultBlockParam, BetaToolUnion, BetaToolUseBlock, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { AIError, MAX_TOOL_ROUNDS, type AIProvider, type Connection, type ProviderAnswer, type ProviderRequest } from '../types';
import { describeCall } from '../tools';
import type { ImageRequest } from '../receipt';

/** The subset of the SDK client we use, so tests can pass a fake one. */
export interface ClaudeClient {
  beta: { messages: { create(body: MessageCreateParamsNonStreaming, opts?: { signal?: AbortSignal }): Promise<Anthropic.Beta.Messages.BetaMessage> } };
}

export function makeClient(conn: Connection): ClaudeClient {
  return new Anthropic({ apiKey: conn.credential, baseURL: conn.baseUrl, dangerouslyAllowBrowser: true, maxRetries: 1 });
}

/** Opus and Sonnet can hand a declined request to a fallback model on the server; Haiku can't. */
const supportsFallback = (model: string) => /^claude-(opus|sonnet|fable)-/.test(model);

export function friendlyError(err: unknown): AIError {
  if (err instanceof Anthropic.AuthenticationError) return new AIError('The key or access code was rejected. Check it in AI settings.');
  if (err instanceof Anthropic.PermissionDeniedError) return new AIError('Access denied. Check your proxy access code or API key permissions.');
  if (err instanceof Anthropic.NotFoundError) return new AIError('Model or address not found. Check the model and proxy address in AI settings.');
  if (err instanceof Anthropic.RateLimitError) return new AIError('Too many requests, or the daily limit was reached. Try again later.');
  if (err instanceof Anthropic.PaymentRequiredError) return new AIError('Your AI account is out of credit or over its spending limit.');
  if (err instanceof Anthropic.APIUserAbortError) return new AIError('Cancelled.');
  if (err instanceof Anthropic.APIConnectionError) return new AIError('Could not reach the AI service. Check your internet connection and proxy address.');
  if (err instanceof Anthropic.APIError) return new AIError(`The AI service returned an error (${err.status ?? 'unknown'}). Try again later.`);
  if (err instanceof AIError) return err;
  return new AIError('Something went wrong talking to the AI service.');
}

export async function runClaude(client: ClaudeClient, req: ProviderRequest): Promise<ProviderAnswer> {
  const tools: BetaToolUnion[] = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters, strict: true }));
  const messages: BetaMessageParam[] = [{ role: 'user', content: req.userText }];
  const toolCalls: string[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await client.beta.messages.create(
      {
        model: req.model,
        max_tokens: 8000,
        system: req.system,
        messages,
        ...(tools.length ? { tools } : {}),
        output_config: { effort: 'low' }, // short, practical answers; also keeps cost down
        ...(supportsFallback(req.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal: req.signal },
    );

    if (response.stop_reason === 'refusal') throw new AIError('The AI declined to answer that request.');
    if (response.stop_reason === 'tool_use') {
      if (round === MAX_TOOL_ROUNDS) break;
      // Send the whole reply back unchanged (it may include thinking blocks the model needs).
      messages.push({ role: 'assistant', content: response.content });
      const results: BetaToolResultBlockParam[] = response.content
        .filter((b): b is BetaToolUseBlock => b.type === 'tool_use')
        .map((b) => {
          toolCalls.push(describeCall(b.name, b.input));
          return { type: 'tool_result', tool_use_id: b.id, content: req.runTool(b.name, b.input) };
        });
      messages.push({ role: 'user', content: results });
      continue;
    }
    if (response.stop_reason === 'schema_enforcement_failed') continue; // discard and ask again
    const text = response.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
    if (!text) throw new AIError('The AI returned an empty answer. Try again.');
    return { text: response.stop_reason === 'max_tokens' ? `${text}…` : text, toolCalls };
  }
  throw new AIError('The AI needed too many steps to answer. Try a simpler question.');
}

/** Reads an image and returns JSON text that matches req.schema (structured output). */
export async function readImageClaude(client: ClaudeClient, req: ImageRequest): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await client.beta.messages.create(
      {
        model: req.model,
        max_tokens: 2000,
        system: req.system,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: req.imageBase64 } },
              { type: 'text', text: req.prompt },
            ],
          },
        ],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: req.schema } },
        ...(supportsFallback(req.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal: req.signal },
    );
    if (response.stop_reason === 'refusal') throw new AIError('The AI declined to read that photo.');
    if (response.stop_reason === 'schema_enforcement_failed') continue; // discard and try once more
    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    if (text) return text;
  }
  throw new AIError("The AI couldn't read that photo. Try again, or read it on the phone.");
}

export const anthropicProvider: AIProvider = {
  id: 'anthropic',
  label: 'Claude (Anthropic)',
  async run(conn, req) {
    try {
      return await runClaude(makeClient(conn), req);
    } catch (err) {
      throw friendlyError(err);
    }
  },
  async readImage(conn, req) {
    try {
      return await readImageClaude(makeClient(conn), req);
    } catch (err) {
      throw friendlyError(err);
    }
  },
};
