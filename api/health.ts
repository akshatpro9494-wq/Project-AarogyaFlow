import { handleHealth } from '../src/server/apiHandlers';
import { sendApiResult, VercelRequestLike, VercelResponseLike } from '../src/server/vercelAdapter';

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'GET') {
    sendApiResult(res, { status: 405, body: { error: 'Method not allowed' } });
    return;
  }
  sendApiResult(res, handleHealth());
}
