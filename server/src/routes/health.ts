import type { FastifyInstance } from 'fastify';
import type { AppContext } from './helpers.js';

export function registerHealthRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/health', async () => {
    const row = ctx.db.prepare('SELECT 1 AS ok').get() as { ok: number };
    return {
      status: 'ok',
      db: row.ok === 1,
      timestamp: new Date().toISOString(),
    };
  });
}
