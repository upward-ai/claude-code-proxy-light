import 'dotenv/config';
import express from 'express';
import path from 'path';
import { router } from './router';

const app = express();
app.use(express.json({ limit: '10mb' }));

// Serve observability static assets
app.use('/observability/static', express.static(path.join(__dirname, '..', 'src', 'observability')));

app.use('/', router);

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 8456;
app.listen(PORT, () => {
  console.log(`Claude-to-OpenAI proxy router running on port ${PORT}`);
  console.log(`Observability UI: http://localhost:${PORT}/observability`);
  console.log(`OPENROUTER_API_KEY set: ${!!process.env.OPENROUTER_API_KEY}`);
  console.log(`ANTHROPIC_API_KEY set: ${!!process.env.ANTHROPIC_API_KEY}`);
});
