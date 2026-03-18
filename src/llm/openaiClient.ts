import { createOpenAI } from '@ai-sdk/openai';
import { generateText, streamText } from 'ai';
import { OpenAIRequest } from '../adapters/claudeToOpenAI';
import { OpenAIResponse, OpenAIStreamChunk } from '../adapters/openAIToClaude';

// OpenRouter (or any OpenAI-compatible) provider
function getProvider() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const baseURL = process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1';

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not set in environment');
  }

  return createOpenAI({
    apiKey,
    baseURL,
    headers: {
      'HTTP-Referer': process.env.OPENROUTER_REFERER ?? 'http://localhost:8456',
      'X-Title': process.env.OPENROUTER_TITLE ?? 'Claude-Proxy',
    },
  });
}

function buildAISDKMessages(messages: OpenAIRequest['messages']) {
  return messages.map((m) => ({
    role: m.role as 'system' | 'user' | 'assistant',
    content:
      typeof m.content === 'string'
        ? m.content
        : m.content.map((p) => {
            if (p.type === 'text') return { type: 'text' as const, text: p.text ?? '' };
            if (p.type === 'image_url' && p.image_url) {
              return { type: 'image' as const, image: p.image_url.url };
            }
            return { type: 'text' as const, text: '' };
          }),
  }));
}

export async function callOpenAI(req: OpenAIRequest): Promise<OpenAIResponse> {
  const provider = getProvider();
  const systemMsg = req.messages.find((m) => m.role === 'system');
  const nonSystemMessages = req.messages.filter((m) => m.role !== 'system');

  console.log(`[openrouter] Calling model: ${req.model}`);

  const result = await generateText({
    model: provider(req.model),
    system: systemMsg
      ? typeof systemMsg.content === 'string'
        ? systemMsg.content
        : ''
      : undefined,
    messages: buildAISDKMessages(nonSystemMessages) as any,
    maxTokens: req.max_tokens,
    temperature: req.temperature,
    topP: req.top_p,
    stopSequences: req.stop,
  });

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
}

export async function callOpenAIStream(
  req: OpenAIRequest,
  onChunk: (chunk: OpenAIStreamChunk) => void,
): Promise<void> {
  const provider = getProvider();
  const systemMsg = req.messages.find((m) => m.role === 'system');
  const nonSystemMessages = req.messages.filter((m) => m.role !== 'system');

  console.log(`[openrouter] Streaming model: ${req.model}`);

  const result = streamText({
    model: provider(req.model),
    system: systemMsg
      ? typeof systemMsg.content === 'string'
        ? systemMsg.content
        : ''
      : undefined,
    messages: buildAISDKMessages(nonSystemMessages) as any,
    maxTokens: req.max_tokens,
    temperature: req.temperature,
    topP: req.top_p,
    stopSequences: req.stop,
  });

  // Synthetic first chunk with role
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

  // Final chunk
  onChunk({
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: req.model,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
  });
}
