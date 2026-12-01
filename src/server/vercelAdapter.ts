import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiResult } from './apiHandlers.js';

export interface VercelRequestLike extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface VercelResponseLike extends ServerResponse {
  status?: (code: number) => VercelResponseLike;
  json?: (data: unknown) => void;
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function readJsonBody(req: VercelRequestLike): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
      if (Buffer.byteLength(req.body) > 262_144) throw new Error('Request payload too large');
      return JSON.parse(req.body.toString());
    }
    if (Buffer.byteLength(JSON.stringify(req.body)) > 262_144) throw new Error('Request payload too large');
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 262_144) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function sendApiResult(res: VercelResponseLike, result: ApiResult): void {
  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.status === 'function') {
    const nextRes = res.status(result.status);
    if (typeof nextRes.json === 'function') {
      nextRes.json(result.body);
      return;
    }
  }
  res.statusCode = result.status;
  res.end(JSON.stringify(result.body));
}
