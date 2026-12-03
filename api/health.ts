import { handleHealth } from '../src/server/apiHandlers.js';
import { sendApiResult, type VercelRequestLike, type VercelResponseLike } from '../src/server/vercelAdapter.js';

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'GET') {
    sendApiResult(res, { status: 405, headers: { Allow: 'GET' }, body: { error: 'Method not allowed' } });
    return;
  }
  sendApiResult(res, handleHealth());
}
