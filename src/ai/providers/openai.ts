/*
  OpenAI, through its Chat Completions HTTP API (no extra library needed).
  Same two modes as Claude: 'device' sends your key straight to api.openai.com (not secure),
  'proxy' sends your access code to your own proxy, which adds the real key.
*/
import { AIError, MAX_TOOL_ROUNDS, type AIProvider, type Connection, type ProviderAnswer, type ProviderRequest } from '../types';
import { describeCall } from '../tools';
import type { ImageRequest } from '../receipt';

type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };
interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
interface ChatResponse {
  choices: { finish_reason: string; message: { content: string | null; refusal?: string | null; tool_calls?: ToolCall[] } }[];
}

function errorFor(status: number): AIError {
  if (status === 401) return new AIError('The key or access code was rejected. Check it in AI settings.');
  if (status === 403) return new AIError('Access denied. Check your proxy access code or API key permissions.');
  if (status === 404) return new AIError('Model or address not found. Check the model and proxy address in AI settings.');
  if (status === 429) return new AIError('Too many requests, or the daily limit or credit was reached. Try again later.');
  return new AIError(`The AI service returned an error (${status}). Try again later.`);
}

export async function runOpenAI(conn: Connection, req: ProviderRequest, fetchFn: typeof fetch = fetch): Promise<ProviderAnswer> {
  const tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters, strict: true } }));
  const messages: ChatMessage[] = [
    { role: 'system', content: req.system },
    { role: 'user', content: req.userText },
  ];
  const toolCalls: string[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let res: Response;
    try {
      res = await fetchFn(`${conn.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${conn.credential}` },
        body: JSON.stringify({ model: req.model, messages, ...(tools.length ? { tools } : {}) }),
        signal: req.signal,
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      throw new AIError('Could not reach the AI service. Check your internet connection and proxy address.');
    }
    if (!res.ok) throw errorFor(res.status);
    const data = (await res.json()) as ChatResponse;
    const choice = data.choices?.[0];
    if (!choice) throw new AIError('The AI returned an empty answer. Try again.');
    const msg = choice.message;
    if (msg.refusal) throw new AIError('The AI declined to answer that request.');

    if (msg.tool_calls?.length) {
      if (round === MAX_TOOL_ROUNDS) break;
      messages.push({ role: 'assistant', content: msg.content, tool_calls: msg.tool_calls });
      for (const call of msg.tool_calls) {
        let input: unknown;
        try {
          input = JSON.parse(call.function.arguments);
        } catch {
          input = null; // runTool answers with an error object, and the model can try again
        }
        toolCalls.push(describeCall(call.function.name, input));
        messages.push({ role: 'tool', tool_call_id: call.id, content: req.runTool(call.function.name, input) });
      }
      continue;
    }
    const text = (msg.content ?? '').trim();
    if (!text) throw new AIError('The AI returned an empty answer. Try again.');
    return { text: choice.finish_reason === 'length' ? `${text}…` : text, toolCalls };
  }
  throw new AIError('The AI needed too many steps to answer. Try a simpler question.');
}

/** Reads an image and returns JSON text that matches req.schema (structured output). */
export async function readImageOpenAI(conn: Connection, req: ImageRequest, fetchFn: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try {
    res = await fetchFn(`${conn.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${conn.credential}` },
      body: JSON.stringify({
        model: req.model,
        messages: [
          { role: 'system', content: req.system },
          {
            role: 'user',
            content: [
              { type: 'text', text: req.prompt },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${req.imageBase64}` } },
            ],
          },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'receipt', strict: true, schema: req.schema } },
      }),
      signal: req.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new AIError('Could not reach the AI service. Check your internet connection and proxy address.');
  }
  if (!res.ok) throw errorFor(res.status);
  const msg = ((await res.json()) as ChatResponse).choices?.[0]?.message;
  if (msg?.refusal) throw new AIError('The AI declined to read that photo.');
  const text = (msg?.content ?? '').trim();
  if (!text) throw new AIError("The AI couldn't read that photo. Try again, or read it on the phone.");
  return text;
}

export const openaiProvider: AIProvider = {
  id: 'openai',
  label: 'OpenAI',
  run: (conn, req) => runOpenAI(conn, req),
  readImage: (conn, req) => readImageOpenAI(conn, req),
};
