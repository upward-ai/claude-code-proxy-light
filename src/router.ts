import { Router } from 'express';
import { handleMessages } from './handlers/messages';
import { observabilityRouter } from './handlers/observability';

export const router = Router();

// Claude Code hits this endpoint
router.post('/v1/messages', handleMessages);

// Observability UI
router.use('/observability', observabilityRouter);

// Health check
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', proxy: 'claude-to-openai' });
});
