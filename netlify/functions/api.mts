// Netlify Function that serves every /api/* route of the portfolio.
// It reuses the same Express app as local development (server/api.ts),
// wrapped with serverless-http. netlify.toml rewrites /api/* to this function.
import serverless from 'serverless-http';
import { createApiApp } from '../../server/api';

const app = createApiApp();

// Depending on how the request arrives, the path can be the original
// (/api/...) or the function path (/.netlify/functions/api/...).
// Normalize it so the Express routes always see /api/...
const FUNCTION_PREFIX = '/.netlify/functions/api';

export const handler = serverless(app, {
  request(req: { url?: string }) {
    if (req.url?.startsWith(FUNCTION_PREFIX)) {
      req.url = '/api' + req.url.slice(FUNCTION_PREFIX.length);
    }
  },
});
