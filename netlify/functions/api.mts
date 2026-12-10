// Netlify Function that serves every /api/* route of the portfolio.
// It reuses the same Express app as local development (server/api.ts),
// wrapped with serverless-http. netlify.toml rewrites /api/* to this function.
import { connectLambda } from '@netlify/blobs';
import serverless from 'serverless-http';
import { createApiApp } from '../../server/api';

const app = createApiApp();

// Depending on how the request arrives, the path can be the original
// (/api/...) or the function path (/.netlify/functions/api/...).
// Normalize it so the Express routes always see /api/...
const FUNCTION_PREFIX = '/.netlify/functions/api';

const expressHandler = serverless(app, {
  binary: ['image/*', 'application/octet-stream'],
  request(req: { url?: string }) {
    if (req.url?.startsWith(FUNCTION_PREFIX)) {
      req.url = '/api' + req.url.slice(FUNCTION_PREFIX.length);
    }
  },
});

export const handler = async (event: Parameters<typeof connectLambda>[0], context: unknown) => {
  // Gives Netlify Blobs (the portfolio database) access to this site's store.
  // Netlify adds event.blobs; it is missing when testing the handler locally.
  if ((event as { blobs?: unknown }).blobs) {
    connectLambda(event);
  }
  return expressHandler(event as never, context as never);
};
