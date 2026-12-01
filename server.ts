import 'dotenv/config';
import express, { Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  ApiResult,
  handleAiAdminSummary,
  handleAiNavigate,
  handleAiTranslate,
  handleHealth,
  handlePlacesRatings,
} from './src/server/apiHandlers';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function sendExpressResult(res: Response, result: ApiResult) {
  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, v);
    }
  }
  res.status(result.status).json(result.body);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    sendExpressResult(res, handleHealth());
  });

  app.post('/api/ai/navigate', async (req, res) => {
    const result = await handleAiNavigate(req.body, req.ip || 'unknown');
    sendExpressResult(res, result);
  });

  app.post('/api/ai/translate', async (req, res) => {
    const result = await handleAiTranslate(req.body, req.ip || 'unknown');
    sendExpressResult(res, result);
  });

  app.post('/api/ai/admin-summary', async (req, res) => {
    const result = await handleAiAdminSummary(req.body, req.ip || 'unknown');
    sendExpressResult(res, result);
  });

  app.get('/api/places/ratings', async (req, res) => {
    const result = await handlePlacesRatings(
      {
        hospitalName: req.query.hospitalName,
        locality: req.query.locality,
      },
      req.ip || 'unknown'
    );
    sendExpressResult(res, result);
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AarogyaFlow server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
