import { Request, Response } from 'express';
import { claudeToOpenAI, isAnthropicModel } from '../adapters/claudeToOpenAI';
import { openAIToClaude, openAIStreamToClaude } from '../adapters/openAIToClaude';
import { callOpenAI, callOpenAIStream } from '../llm/openaiClient';
import { callAnthropic, callAnthropicStream } from '../llm/anthropicClient';
import { logRequest, logResponse, logError } from '../logger/logger';

export async function handleMessages(req: Request, res: Response) {
  const claudeRequest = req.body;
  //const isStreaming = claudeRequest.stream === true;
  const isStreaming = false;
  const isNativeAnthropic = isAnthropicModel(claudeRequest.model);

  // Extract optional session_id from headers or body
  const sessionId: string | undefined =
    (req.headers['x-session-id'] as string) ||
    claudeRequest.session_id ||
    undefined;

  console.log(
    `[proxy] model: ${claudeRequest.model} | stream: ${isStreaming} | native-anthropic: ${isNativeAnthropic}${
      sessionId ? ` | session: ${sessionId}` : ''
    }`,
  );

  // Log the incoming request
  logRequest({
    sessionId,
    model: claudeRequest.model,
    stream: isStreaming,
    isNativeAnthropic,
    messageCount: claudeRequest.messages?.length ?? 0,
    hasSystem: !!claudeRequest.system,
    max_tokens: claudeRequest.max_tokens,
    temperature: claudeRequest.temperature,
    top_p: claudeRequest.top_p,
    stop_sequences: claudeRequest.stop_sequences,
    // full-mode fields
    system: claudeRequest.system,
    messages: claudeRequest.messages,
  });

  const startTime = Date.now();

  if (isStreaming) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Accumulate text for full-mode response logging
    let accumulatedText = '';
    let outputTokens = 0;

    try {
      const onChunk = (chunk: any) => {
        const claudeChunk = openAIStreamToClaude(chunk, claudeRequest.model);
        if (claudeChunk) {
          res.write(`data: ${JSON.stringify(claudeChunk)}\n\n`);

          // Accumulate text delta for full logging
          const c = claudeChunk as any;
          if (c.type === 'content_block_delta' && c.delta?.text) {
            accumulatedText += c.delta.text;
          }
          if (c.type === 'message_delta' && c.usage?.output_tokens) {
            outputTokens = c.usage.output_tokens;
          }
        }
      };

      if (isNativeAnthropic) {

        console.log(JSON.stringify(claudeRequest));

        await callAnthropicStream(claudeRequest, onChunk);
      } else {
        const openAIRequest = claudeToOpenAI(claudeRequest);
        await callOpenAIStream(openAIRequest, onChunk);
      }

      res.write(`data: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
      res.end();

      logResponse({
        sessionId,
        model: claudeRequest.model,
        stream: true,
        durationMs: Date.now() - startTime,
        outputTokens,
        responseText: accumulatedText,
      });
    } catch (err: any) {
      console.error('[proxy] Streaming error:', err?.message || err);
      logError(claudeRequest.model, true, err?.message || 'Internal proxy error', sessionId);

      if (!res.writableEnded) {
        res.write(
          `data: ${JSON.stringify({
            type: 'error',
            error: { type: 'api_error', message: err?.message || 'Internal proxy error' },
          })}\n\n`,
        );
        res.end();
      }
    }
  } else {
    try {
      let openAIResponse;

      if (isNativeAnthropic) {
        openAIResponse = await callAnthropic(claudeRequest);
      } else {
        const openAIRequest = claudeToOpenAI(claudeRequest);
        openAIResponse = await callOpenAI(openAIRequest);
      }

      const claudeResponse = openAIToClaude(openAIResponse, claudeRequest.model);
      res.json(claudeResponse);

      const usage = openAIResponse.usage;
      const responseBody = claudeResponse as any;

      logResponse({
        sessionId,
        model: claudeRequest.model,
        stream: false,
        durationMs: Date.now() - startTime,
        stopReason: responseBody?.stop_reason,
        inputTokens: usage?.prompt_tokens,
        outputTokens: usage?.completion_tokens,
        totalTokens: usage?.total_tokens,
        responseText: responseBody?.content?.[0]?.text,
      });
    } catch (err: any) {
      console.error('[proxy] Error:', err?.message || err);
      logError(claudeRequest.model, false, err?.message || 'Internal proxy error', sessionId);

      if (!res.headersSent) {
        res.status(500).json({
          type: 'error',
          error: {
            type: 'api_error',
            message: err?.message || 'Internal proxy error',
          },
        });
      }
    }
  }
}
