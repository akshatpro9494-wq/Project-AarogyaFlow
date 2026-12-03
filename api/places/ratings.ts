import { handlePlacesRatings } from '../../src/server/apiHandlers.js';
import {
  getClientIp,
  sendApiResult,
  type VercelRequestLike,
  type VercelResponseLike,
} from '../../src/server/vercelAdapter.js';

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'GET') {
    sendApiResult(res, { status: 405, headers: { Allow: 'GET' }, body: { error: 'Method not allowed' } });
    return;
  }
  const url = new URL(req.url || '/', 'http://localhost');
  const hospitalName = req.query?.hospitalName ?? url.searchParams.get('hospitalName') ?? undefined;
  const locality = req.query?.locality ?? url.searchParams.get('locality') ?? undefined;
  const result = await handlePlacesRatings(
    {
      hospitalName: Array.isArray(hospitalName) ? hospitalName[0] : hospitalName,
      locality: Array.isArray(locality) ? locality[0] : locality,
    },
    getClientIp(req)
  );
  sendApiResult(res, result);
}
