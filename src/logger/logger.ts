import fs from 'fs';
import path from 'path';

export type LogLevel = 'none' | 'basic' | 'full';

export interface LoggerConfig {
  enabled: boolean;
  level: LogLevel;
  logDir: string;
}

function getConfig(): LoggerConfig {
  const enabled = process.env.LOG_ENABLED !== 'false'; // default: true
  const level = (process.env.LOG_LEVEL as LogLevel) ?? 'basic'; // 'none' | 'basic' | 'full'
  const logDir = process.env.LOG_DIR ?? path.join(process.cwd(), 'logs');
  return { enabled, level, logDir };
}

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getLogFilePath(config: LoggerConfig, sessionId?: string): string {
  let dir = config.logDir;
  if (sessionId) {
    dir = path.join(dir, sessionId);
  }
  ensureDir(dir);
  // One file per day
  const date = new Date().toISOString().slice(0, 10);
  return path.join(dir, `proxy-${date}.log`);
}

function formatTimestamp(): string {
  return new Date().toISOString();
}

function appendToLog(filePath: string, entry: object) {
  const line = JSON.stringify(entry) + '\n';
  fs.appendFileSync(filePath, line, 'utf8');
}

export interface RequestLogData {
  sessionId?: string;
  model: string;
  stream: boolean;
  isNativeAnthropic: boolean;
  messageCount: number;
  hasSystem: boolean;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  // full mode only
  system?: string;
  messages?: any[];
}

export interface ResponseLogData {
  sessionId?: string;
  model: string;
  stream: boolean;
  durationMs: number;
  stopReason?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  // full mode only
  responseText?: string;
}

export function logRequest(data: RequestLogData) {
  const config = getConfig();
  if (!config.enabled || config.level === 'none') return;

  const entry: any = {
    event: 'request',
    timestamp: formatTimestamp(),
    sessionId: data.sessionId ?? null,
    model: data.model,
    stream: data.stream,
    isNativeAnthropic: data.isNativeAnthropic,
    messageCount: data.messageCount,
    hasSystem: data.hasSystem,
    max_tokens: data.max_tokens ?? null,
    temperature: data.temperature ?? null,
    top_p: data.top_p ?? null,
    stop_sequences: data.stop_sequences ?? null,
  };

  if (config.level === 'full') {
    entry.system = data.system ?? null;
    entry.messages = data.messages ?? null;
  }

  const filePath = getLogFilePath(config, data.sessionId);
  appendToLog(filePath, entry);
}

export function logResponse(data: ResponseLogData) {
  const config = getConfig();
  if (!config.enabled || config.level === 'none') return;

  const entry: any = {
    event: 'response',
    timestamp: formatTimestamp(),
    sessionId: data.sessionId ?? null,
    model: data.model,
    stream: data.stream,
    durationMs: data.durationMs,
    stopReason: data.stopReason ?? null,
    inputTokens: data.inputTokens ?? null,
    outputTokens: data.outputTokens ?? null,
    totalTokens: data.totalTokens ?? null,
  };

  if (config.level === 'full') {
    entry.responseText = data.responseText ?? null;
  }

  const filePath = getLogFilePath(config, data.sessionId);
  appendToLog(filePath, entry);
}

export function logError(model: string, stream: boolean, error: string, sessionId?: string) {
  const config = getConfig();
  if (!config.enabled || config.level === 'none') return;

  const entry = {
    event: 'error',
    timestamp: formatTimestamp(),
    sessionId: sessionId ?? null,
    model,
    stream,
    error,
  };

  const filePath = getLogFilePath(config, sessionId);
  appendToLog(filePath, entry);
}
