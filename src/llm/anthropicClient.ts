import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, streamText } from 'ai';
import { ClaudeRequest } from '../adapters/claudeToOpenAI';
import { OpenAIStreamChunk, OpenAIResponse } from '../adapters/openAIToClaude';

function getAnthropicProvider() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  console.log(`[anthropic] Using direct Anthropic API, key prefix: ${apiKey.slice(0, 10)}...`);
  return createAnthropic({ apiKey });
}

function getOpenRouterProvider() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const baseURL = process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1';
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set');
  return createOpenAI({
    apiKey,
    baseURL,
    headers: {
      'HTTP-Referer': process.env.OPENROUTER_REFERER ?? 'http://localhost:8456',
      'X-Title': process.env.OPENROUTER_TITLE ?? 'Claude-Proxy',
    },
  });
}

function getProvider() {
  const useOpenRouter = process.env.ANTHROPIC_VIA_OPENROUTER === 'true';
  if (useOpenRouter) {
    console.log('[anthropic] Routing via OpenRouter');
    return getOpenRouterProvider();
  }
  return getAnthropicProvider();
}

function buildMessages(req: ClaudeRequest) {
  return req.messages.map((m) => ({
    role: m.role as 'user' | 'assistant',
    content:
      typeof m.content === 'string'
        ? m.content
        : (m.content as any[]).map((block: any) => {
            if (block.type === 'text') return { type: 'text' as const, text: block.text ?? '' };
            if (block.type === 'image' && block.source) {
              return {
                type: 'image' as const,
                image: `data:${block.source.media_type};base64,${block.source.data}`,
              };
            }
            return { type: 'text' as const, text: '' };
          }),
  }));
}

export async function callAnthropic(req: ClaudeRequest): Promise<OpenAIResponse> {
  const useOpenRouter = process.env.ANTHROPIC_VIA_OPENROUTER === 'true';
  const provider = getProvider();

  console.log(`[anthropic] Calling model: ${req.model} | via-openrouter: ${useOpenRouter}`);
  console.log(`[anthropic] max_tokens: ${req.max_tokens} | temperature: ${req.temperature} | hasSystem: ${!!req.system}`);
  console.log(`[anthropic] message count: ${req.messages?.length}`);

  // Only pass system if it's a non-empty string
  const systemPrompt = typeof req.system === 'string' && req.system.trim().length > 0
    ? req.system
    : undefined;

  try {
    const result = await generateText({
      model: provider(req.model),
      ...(systemPrompt !== undefined ? { system: systemPrompt } : {}),
      messages: buildMessages(req) as any,
      maxTokens: req.max_tokens,
      temperature: req.temperature,
      topP: req.top_p,
      stopSequences: req.stop_sequences,
    });

    console.log(`[anthropic] Success. finishReason: ${result.finishReason} | tokens: ${result.usage?.totalTokens}`);

    return {
      id: `chatcmpl-${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: req.model,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: result.text },
          finish_reason: result.finishReason ?? 'stop',
        },
      ],
      usage: {
        prompt_tokens: result.usage?.promptTokens ?? 0,
        completion_tokens: result.usage?.completionTokens ?? 0,
        total_tokens: result.usage?.totalTokens ?? 0,
      },
    };
  } catch (err: any) {
    const message = err?.message ?? String(err);
    const cause = err?.cause ?? err?.response?.data ?? null;
    console.error(`[anthropic] ERROR calling model "${req.model}":`, message);
    if (cause) console.error('[anthropic] Cause:', JSON.stringify(cause, null, 2));
    throw new Error(`Anthropic API error for model "${req.model}": ${message}`);
  }
}

export async function callAnthropicStream(
  req: ClaudeRequest,
  onChunk: (chunk: OpenAIStreamChunk) => void,
): Promise<void> {
  const useOpenRouter = process.env.ANTHROPIC_VIA_OPENROUTER === 'true';
  const provider = getProvider();

  console.log(`[anthropic] Streaming model: ${req.model} | via-openrouter: ${useOpenRouter}`);

  // Only pass system if it's a non-empty string
  const systemPrompt = typeof req.system === 'string' && req.system.trim().length > 0
    ? req.system
    : undefined;

  try {
    const result = streamText({
      model: provider(req.model),
      ...(systemPrompt !== undefined ? { system: systemPrompt } : {}),
      messages: buildMessages(req) as any,
      maxTokens: req.max_tokens,
      temperature: req.temperature,
      topP: req.top_p,
      stopSequences: req.stop_sequences,
    });

    onChunk({
      id: `chatcmpl-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: req.model,
      choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
    });

    for await (const textPart of (await result).textStream) {
      onChunk({
        id: `chatcmpl-${Date.now()}`,
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: req.model,
        choices: [{ index: 0, delta: { content: textPart }, finish_reason: null }],
      });
    }

    onChunk({
      id: `chatcmpl-${Date.now()}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: req.model,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    });
  } catch (err: any) {
    const message = err?.message ?? String(err);
    const cause = err?.cause ?? err?.response?.data ?? null;
    console.error(`[anthropic] Stream ERROR for model "${req.model}":`, message);
    if (cause) console.error('[anthropic] Cause:', JSON.stringify(cause, null, 2));
    throw new Error(`Anthropic stream error for model "${req.model}": ${message}`);
  }
}
