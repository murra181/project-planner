import type { FastifyInstance } from 'fastify';
import { PlanImportSchema } from '@workbench/shared';
import { importProjectPlan } from '../services/planImporter.js';
import { seedDemoData } from '../services/demoData.js';
import { handleZodOrError, type AppContext } from './helpers.js';

export function registerImportExportRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/api/import/plan', async (req, reply) => {
    try {
      const parsed = PlanImportSchema.parse(req.body);
      const summary = importProjectPlan(
        ctx.db,
        ctx.projectRepo,
        ctx.catalogRepo,
        ctx.pricingRepo,
        parsed
      );
      const project = ctx.projectRepo.getProjectById(summary.projectId);
      return reply.code(summary.createdProject ? 201 : 200).send({ summary, project });
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.post('/api/demo/seed', async () => {
    const result = seedDemoData(
      ctx.db,
      ctx.projectRepo,
      ctx.catalogRepo,
      ctx.pricingRepo
    );
    return result;
  });

  app.get('/api/export/backup', async () => {
    const settings = ctx.settingsRepo.getSettings();
    return {
      exportedAt: new Date().toISOString(),
      projects: ctx.projectRepo
        .listProjects()
        .map((p) => ctx.projectRepo.getProjectById(p.id)),
      catalog: ctx.catalogRepo.listMasterCatalog(settings.saleDetector),
      alerts: ctx.pricingRepo.listAlerts(500),
      settings,
    };
  });
}
