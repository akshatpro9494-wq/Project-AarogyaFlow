import { handleAiAdminSummary } from '../../src/server/apiHandlers.js';
import {
  getClientIp,
  readJsonBody,
  sendApiResult,
  type VercelRequestLike,
  type VercelResponseLike,
} from '../../src/server/vercelAdapter.js';

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'POST') {
    sendApiResult(res, { status: 405, headers: { Allow: 'POST' }, body: { error: 'Method not allowed' } });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const result = await handleAiAdminSummary(body, getClientIp(req));
    sendApiResult(res, result);
  } catch {
    sendApiResult(res, { status: 400, body: { error: 'Invalid request body.' } });
  }
}
