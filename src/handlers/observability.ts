import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

export const observabilityRouter = Router();

function getLogDir(): string {
  return process.env.LOG_DIR ?? path.join(process.cwd(), 'logs');
}

// Serve the HTML UI
observabilityRouter.get('/', (_req: Request, res: Response) => {
  const htmlPath = path.join(__dirname, '..', 'observability', 'observability.html');
  if (!fs.existsSync(htmlPath)) {
    res.status(404).send('Observability UI not found');
    return;
  }
  res.sendFile(htmlPath);
});

// API: list log files
observabilityRouter.get('/api/files', (_req: Request, res: Response) => {
  const logDir = getLogDir();
  if (!fs.existsSync(logDir)) {
    res.json({ files: [] });
    return;
  }

  const files: string[] = [];

  function walk(dir: string, prefix = '') {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name), prefix ? `${prefix}/${entry.name}` : entry.name);
      } else if (entry.isFile() && entry.name.endsWith('.log')) {
        files.push(prefix ? `${prefix}/${entry.name}` : entry.name);
      }
    }
  }

  walk(logDir);
  files.sort().reverse();
  res.json({ files });
});

// API: read a log file and return parsed records
observabilityRouter.get('/api/logs', (req: Request, res: Response) => {
  const file = req.query.file as string;
  if (!file) {
    res.status(400).json({ error: 'file param required' });
    return;
  }

  // Prevent path traversal
  const logDir = getLogDir();
  const resolved = path.resolve(logDir, file);
  if (!resolved.startsWith(path.resolve(logDir))) {
    res.status(400).json({ error: 'Invalid file path' });
    return;
  }

  if (!fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  const content = fs.readFileSync(resolved, 'utf8');
  const records: object[] = [];

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      // skip malformed lines
    }
  }

  res.json({ records });
});
