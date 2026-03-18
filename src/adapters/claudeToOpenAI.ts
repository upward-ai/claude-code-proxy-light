export interface ClaudeRequest {
  model: string;
  messages: ClaudeMessage[];
  system?: string;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stream?: boolean;
  stop_sequences?: string[];
}

export interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string | ClaudeContentBlock[];
}

export interface ClaudeContentBlock {
  type: 'text' | 'image';
  text?: string;
  source?: {
    type: 'base64';
    media_type: string;
    data: string;
  };
}

export interface OpenAIRequest {
  model: string;
  messages: OpenAIMessage[];
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stream?: boolean;
  stop?: string[];
}

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | OpenAIContentPart[];
}

export interface OpenAIContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

/**
 * Returns true if the model is an Anthropic/Claude model
 * that should be called natively (no format conversion needed).
 */
export function isAnthropicModel(model: string): boolean {
  const lower = model.toLowerCase();
  return lower.startsWith('claude') || lower.startsWith('anthropic/');
}

function convertContent(content: string | ClaudeContentBlock[]): string | OpenAIContentPart[] {
  if (typeof content === 'string') return content;

  return content.map((block): OpenAIContentPart => {
    if (block.type === 'text') {
      return { type: 'text', text: block.text ?? '' };
    }
    if (block.type === 'image' && block.source) {
      return {
        type: 'image_url',
        image_url: {
          url: `data:${block.source.media_type};base64,${block.source.data}`,
        },
      };
    }
    return { type: 'text', text: '' };
  });
}

export function claudeToOpenAI(claude: ClaudeRequest): OpenAIRequest {
  const messages: OpenAIMessage[] = [];

  // Claude system prompt -> OpenAI system message
  if (claude.system) {
    messages.push({ role: 'system', content: claude.system });
  }

  for (const msg of claude.messages) {
    messages.push({
      role: msg.role,
      content: convertContent(msg.content),
    });
  }

  const openAIReq: OpenAIRequest = {
    model: claude.model,
    messages,
  };

  if (claude.max_tokens !== undefined) openAIReq.max_tokens = claude.max_tokens;
  if (claude.temperature !== undefined) openAIReq.temperature = claude.temperature;
  if (claude.top_p !== undefined) openAIReq.top_p = claude.top_p;
  if (claude.stop_sequences?.length) openAIReq.stop = claude.stop_sequences;
  if (claude.stream) openAIReq.stream = true;

  console.log(`[adapter] Model: "${claude.model}" -> OpenAI-format request`);

  return openAIReq;
}
