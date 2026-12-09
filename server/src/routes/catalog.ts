import type { FastifyInstance } from 'fastify';
import {
  CreateCatalogItemSchema,
  UpdateCatalogItemSchema,
  UpdateOwnershipSchema,
} from '@workbench/shared';
import { handleZodOrError, type AppContext } from './helpers.js';

export function registerCatalogRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/catalog', async () => {
    const settings = ctx.settingsRepo.getSettings();
    const items = ctx.catalogRepo.listMasterCatalog(settings.saleDetector);
    return { items };
  });

  app.get('/api/catalog/export-summary', async () => {
    const settings = ctx.settingsRepo.getSettings();
    return ctx.catalogRepo.getExportSummary(settings.saleDetector);
  });

  app.get<{ Params: { id: string } }>('/api/catalog/:id', async (req, reply) => {
    const settings = ctx.settingsRepo.getSettings();
    const item = ctx.catalogRepo.getMasterItemById(req.params.id, settings.saleDetector);
    if (!item) return reply.code(404).send({ error: 'Catalog item not found' });
    return { item };
  });

  app.post('/api/catalog', async (req, reply) => {
    try {
      const parsed = CreateCatalogItemSchema.parse(req.body);
      const res = ctx.catalogRepo.createItem(parsed);
      const settings = ctx.settingsRepo.getSettings();
      const item = ctx.catalogRepo.getMasterItemById(res.id, settings.saleDetector);
      return reply.code(res.created ? 201 : 200).send({ item, created: res.created });
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.patch<{ Params: { id: string } }>('/api/catalog/:id', async (req, reply) => {
    try {
      const parsed = UpdateCatalogItemSchema.parse(req.body);
      const ok = ctx.catalogRepo.updateItem(req.params.id, parsed);
      if (!ok) return reply.code(404).send({ error: 'Catalog item not found' });
      const settings = ctx.settingsRepo.getSettings();
      const item = ctx.catalogRepo.getMasterItemById(req.params.id, settings.saleDetector);
      return { item };
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.patch<{ Params: { id: string } }>(
    '/api/catalog/:id/ownership',
    async (req, reply) => {
      try {
        const parsed = UpdateOwnershipSchema.parse(req.body);
        const ok = ctx.catalogRepo.setOwnership(req.params.id, parsed.ownedQty);
        if (!ok) return reply.code(404).send({ error: 'Catalog item not found' });
        const settings = ctx.settingsRepo.getSettings();
        const item = ctx.catalogRepo.getMasterItemById(
          req.params.id,
          settings.saleDetector
        );
        return { item };
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.delete<{ Params: { id: string } }>('/api/catalog/:id', async (req, reply) => {
    const ok = ctx.catalogRepo.deleteItem(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Catalog item not found' });
    return { deleted: true };
  });
}
