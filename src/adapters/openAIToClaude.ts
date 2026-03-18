import { v4 as uuidv4 } from 'uuid';

export interface OpenAIResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: OpenAIChoice[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface OpenAIChoice {
  index: number;
  message?: { role: string; content: string };
  delta?: { role?: string; content?: string };
  finish_reason: string | null;
}

// Non-streaming: OpenAI response -> Claude response
export function openAIToClaude(openai: OpenAIResponse, claudeModel: string): object {
  const choice = openai.choices[0];
  const text = choice?.message?.content ?? '';
  const stopReason = mapStopReason(choice?.finish_reason);

  return {
    id: `msg_${uuidv4().replace(/-/g, '').slice(0, 24)}`,
    type: 'message',
    role: 'assistant',
    model: claudeModel,
    content: [
      {
        type: 'text',
        text,
      },
    ],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: {
      input_tokens: openai.usage?.prompt_tokens ?? 0,
      output_tokens: openai.usage?.completion_tokens ?? 0,
    },
  };
}

// Streaming: convert OpenAI SSE chunk -> Claude SSE event
export function openAIStreamToClaude(
  chunk: OpenAIStreamChunk,
  claudeModel: string,
): object | null {
  const delta = chunk.choices?.[0]?.delta;
  const finishReason = chunk.choices?.[0]?.finish_reason;

  // First chunk with role
  if (delta?.role === 'assistant' && !delta?.content) {
    return {
      type: 'message_start',
      message: {
        id: `msg_${uuidv4().replace(/-/g, '').slice(0, 24)}`,
        type: 'message',
        role: 'assistant',
        model: claudeModel,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    };
  }

  // Content delta
  if (delta?.content) {
    return {
      type: 'content_block_delta',
      index: 0,
      delta: {
        type: 'text_delta',
        text: delta.content,
      },
    };
  }

  // Finish
  if (finishReason) {
    return {
      type: 'message_delta',
      delta: {
        stop_reason: mapStopReason(finishReason),
        stop_sequence: null,
      },
      usage: { output_tokens: 0 },
    };
  }

  return null;
}

export interface OpenAIStreamChunk {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: {
    index: number;
    delta: { role?: string; content?: string };
    finish_reason: string | null;
  }[];
}

function mapStopReason(reason: string | null | undefined): string {
  switch (reason) {
    case 'stop': return 'end_turn';
    case 'length': return 'max_tokens';
    case 'content_filter': return 'stop_sequence';
    default: return 'end_turn';
  }
}
