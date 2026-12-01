import { handleAiTranslate } from '../../src/server/apiHandlers';
import {
  getClientIp,
  readJsonBody,
  sendApiResult,
  VercelRequestLike,
  VercelResponseLike,
} from '../../src/server/vercelAdapter';

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'POST') {
    sendApiResult(res, { status: 405, body: { error: 'Method not allowed' } });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const result = await handleAiTranslate(body, getClientIp(req));
    sendApiResult(res, result);
  } catch {
    sendApiResult(res, { status: 400, body: { error: 'Invalid request body.' } });
  }
}
