import type { FastifyInstance } from 'fastify';
import type { AppContext } from './helpers.js';

export function registerAlertRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/alerts', async () => {
    const alerts = ctx.pricingRepo.listAlerts(150);
    return { alerts };
  });

  app.post<{ Params: { id: string } }>('/api/alerts/:id/ack', async (req, reply) => {
    const ok = ctx.pricingRepo.acknowledgeAlert(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Alert not found' });
    return { acknowledged: true };
  });
}
