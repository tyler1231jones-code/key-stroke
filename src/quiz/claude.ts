// The one call to Claude for the one-box quiz. Kept apart from the handler so
// tests can stand in for it. Nothing here logs what the visitor typed.
import Anthropic from '@anthropic-ai/sdk';

/** Claude Haiku 5.5: quick and inexpensive, and holds to a JSON schema. */
export const MODEL = 'claude-haiku-5-5';
/** Room for the longest answer the schema allows, with nothing spent on thinking. */
export const MAX_TOKENS = 600;

export interface ModelCall {
  apiKey: string;
  /** Only for an API key that is not tied to one workspace. */
  workspace?: string;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  /** How long this one attempt may take, in milliseconds. */
  timeoutMs: number;
}

export interface ModelReply {
  stopReason: string | null;
  /** The JSON text the model wrote, or null if it wrote none. */
  json: string | null;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Why a call failed, without the details. "retry" is worth one more attempt
 * (an overloaded or erroring API); "stop" is not (a bad key, a rate or spend
 * limit, a timeout that has used the time up).
 */
export class ModelError extends Error {
  constructor(readonly kind: 'retry' | 'stop', readonly code: string) {
    super(code);
  }
}

export async function callClaude(call: ModelCall): Promise<ModelReply> {
  const client = new Anthropic({
    apiKey: call.apiKey,
    // One attempt per call: the handler decides whether to try again, inside its own time limit.
    maxRetries: 0,
    timeout: call.timeoutMs,
    defaultHeaders: call.workspace ? { 'anthropic-workspace-id': call.workspace } : undefined,
  });
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      // A short, schema-bound answer. Thinking off keeps the whole token budget for the answer;
      // Claude Haiku 5.5 accepts that at effort low, medium or high.
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: call.schema } },
      system: call.system,
      messages: [{ role: 'user', content: call.user }],
    });
    const text = response.content.find((block) => block.type === 'text');
    return {
      stopReason: response.stop_reason,
      json: text && text.type === 'text' ? text.text : null,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) throw new ModelError('stop', 'auth');
    // A rate limit, or the workspace's spend limit, on our side of the API.
    if (err instanceof Anthropic.RateLimitError) throw new ModelError('stop', 'rate-limit');
    if (err instanceof Anthropic.APIConnectionTimeoutError) throw new ModelError('stop', 'timeout');
    if (err instanceof Anthropic.BadRequestError) throw new ModelError('stop', 'bad-request');
    if (err instanceof Anthropic.InternalServerError) throw new ModelError('retry', `api-${err.status}`);
    if (err instanceof Anthropic.APIConnectionError) throw new ModelError('retry', 'connection');
    if (err instanceof Anthropic.APIError) throw new ModelError('stop', `api-${err.status ?? 'unknown'}`);
    throw new ModelError('stop', 'unknown');
  }
}
