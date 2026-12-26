import { describe, expect, it } from 'vitest';
import { readImageClaude, type ClaudeClient } from '../src/ai/providers/anthropic';
import { readImageOpenAI } from '../src/ai/providers/openai';
import { RECEIPT_PROMPT, RECEIPT_SCHEMA, RECEIPT_SYSTEM, type ImageRequest } from '../src/ai/receipt';
import { AIError } from '../src/ai/types';

const req: ImageRequest = {
  model: 'claude-opus-5-6', system: RECEIPT_SYSTEM, prompt: RECEIPT_PROMPT, imageBase64: 'AAAA', schema: RECEIPT_SCHEMA as unknown as Record<string, unknown>,
};
const answer = '{"merchant":"BP","date":"2026-12-01","total":40,"category":"fuel","description":""}';

function fakeClaude(replies: { stop_reason: string; text?: string }[]) {
  const sent: any[] = [];
  const client: ClaudeClient = {
    beta: { messages: { create: async (body: any) => {
      sent.push(body);
      const r = replies.shift()!;
      return { content: r.text ? [{ type: 'text', text: r.text }] : [], stop_reason: r.stop_reason } as any;
    } } },
  };
  return { client, sent };
}

describe('reading a receipt photo with AI', () => {
  it('sends only the photo and instructions to Claude, asking for JSON', async () => {
    const { client, sent } = fakeClaude([{ stop_reason: 'end_turn', text: answer }]);
    expect(await readImageClaude(client, req)).toBe(answer);
    const body = sent[0];
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } });
    expect(body.output_config.format).toEqual({ type: 'json_schema', schema: RECEIPT_SCHEMA });
    expect(body.tools).toBeUndefined();
  });

  it('tries once more if the answer did not match the schema, and handles refusals', async () => {
    const retry = fakeClaude([{ stop_reason: 'schema_enforcement_failed' }, { stop_reason: 'end_turn', text: answer }]);
    expect(await readImageClaude(retry.client, req)).toBe(answer);
    expect(retry.sent).toHaveLength(2);
    await expect(readImageClaude(fakeClaude([{ stop_reason: 'refusal' }]).client, req)).rejects.toThrow(AIError);
  });

  it('works the same way with OpenAI', async () => {
    let sent: any;
    const fetchFn = (async (_url: string, init: any) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: answer } }] }));
    }) as unknown as typeof fetch;
    expect(await readImageOpenAI({ baseUrl: 'https://x', credential: 'k' }, { ...req, model: 'gpt-5.4-mini' }, fetchFn)).toBe(answer);
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect(sent.messages[1].content[1].image_url.url).toBe('data:image/jpeg;base64,AAAA');
  });
});
