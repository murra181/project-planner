import type { FastifyInstance } from 'fastify';
import {
  ClipPriceRequestSchema,
  CreateListingSchema,
  CsvImportSchema,
  ManualPriceSnapshotSchema,
  UpdateListingSchema,
} from '@workbench/shared';
import { parsePriceToCents } from '../pricing/httpAdapter.js';
import { handleZodOrError, type AppContext } from './helpers.js';

export function registerListingRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post<{ Params: { itemId: string } }>(
    '/api/catalog/:itemId/listings',
    async (req, reply) => {
      try {
        const item = ctx.catalogRepo.findById(req.params.itemId);
        if (!item) return reply.code(404).send({ error: 'Catalog item not found' });
        const parsed = CreateListingSchema.parse(req.body);
        const res = ctx.pricingRepo.createListing(
          req.params.itemId,
          parsed.url,
          parsed.label,
          parsed.checkEnabled
        );
        return reply.code(res.created ? 201 : 200).send(res);
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.patch<{ Params: { id: string } }>('/api/listings/:id', async (req, reply) => {
    try {
      const parsed = UpdateListingSchema.parse(req.body);
      const listing = ctx.pricingRepo.updateListing(req.params.id, parsed);
      if (!listing) return reply.code(404).send({ error: 'Listing not found' });
      return { listing };
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/listings/:id', async (req, reply) => {
    const ok = ctx.pricingRepo.deleteListing(req.params.id);
    if (!ok) return reply.code(404).send({ error: 'Listing not found' });
    return { deleted: true };
  });

  app.get<{ Params: { id: string } }>('/api/listings/:id/history', async (req, reply) => {
    const listing = ctx.pricingRepo.getListingById(req.params.id);
    if (!listing) return reply.code(404).send({ error: 'Listing not found' });
    const snapshots = ctx.pricingRepo.getSnapshotsForListing(req.params.id, 365);
    return { listing, snapshots };
  });

  app.post<{ Params: { id: string } }>('/api/listings/:id/check', async (req, reply) => {
    const listing = ctx.pricingRepo.getListingById(req.params.id);
    if (!listing) return reply.code(404).send({ error: 'Listing not found' });
    const outcome = await ctx.priceService.checkListing(req.params.id);
    return { outcome };
  });

  app.post<{ Params: { id: string } }>(
    '/api/listings/:id/snapshots',
    async (req, reply) => {
      try {
        const listing = ctx.pricingRepo.getListingById(req.params.id);
        if (!listing) return reply.code(404).send({ error: 'Listing not found' });
        const parsed = ManualPriceSnapshotSchema.parse(req.body);
        const outcome = await ctx.priceService.recordManualOrImportedPrice({
          listingId: req.params.id,
          priceCents: parsed.priceCents,
          listPriceCents: parsed.listPriceCents ?? null,
          inStock: parsed.inStock,
          source: parsed.source,
          capturedAt: parsed.capturedAt,
          evaluateAlert: true,
        });
        return reply.code(201).send(outcome);
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/listings/:id/webhook-price',
    async (req, reply) => {
      try {
        const listing = ctx.pricingRepo.getListingById(req.params.id);
        if (!listing) return reply.code(404).send({ error: 'Listing not found' });
        const body = req.body as {
          price?: number | string;
          priceCents?: number;
          listPrice?: number | string;
          listPriceCents?: number;
          inStock?: boolean;
        };
        const priceCents =
          body.priceCents ?? parsePriceToCents(body.price ?? null);
        if (!priceCents) {
          return reply.code(400).send({ error: 'Provide priceCents or price' });
        }
        const listPriceCents =
          body.listPriceCents ?? parsePriceToCents(body.listPrice ?? null);

        const outcome = await ctx.priceService.recordManualOrImportedPrice({
          listingId: req.params.id,
          priceCents,
          listPriceCents,
          inStock: body.inStock !== false,
          source: 'webhook',
          evaluateAlert: true,
        });
        return reply.code(201).send(outcome);
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/listings/:id/import-csv',
    async (req, reply) => {
      try {
        const listing = ctx.pricingRepo.getListingById(req.params.id);
        if (!listing) return reply.code(404).send({ error: 'Listing not found' });
        const parsed = CsvImportSchema.parse(req.body);
        const lines = parsed.csv
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        let imported = 0;
        let latestTs = '';
        let latestPriceCents = 0;
        let latestListCents: number | null = null;

        for (const line of lines) {
          // Skip header line if present
          if (/^date|timestamp/i.test(line)) continue;
          const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
          if (cols.length < 2) continue;
          const dateObj = new Date(cols[0]);
          if (Number.isNaN(dateObj.getTime())) continue;
          const priceCents = parsePriceToCents(cols[1]);
          if (!priceCents) continue;
          const listPriceCents = cols[2] ? parsePriceToCents(cols[2]) : null;
          const iso = dateObj.toISOString();

          ctx.pricingRepo.insertSnapshot({
            listingId: req.params.id,
            priceCents,
            listPriceCents,
            inStock: true,
            source: 'csv_import',
            capturedAt: iso,
          });
          imported += 1;
          if (!latestTs || iso > latestTs) {
            latestTs = iso;
            latestPriceCents = priceCents;
            latestListCents = listPriceCents;
          }
        }

        if (imported > 0) {
          ctx.pricingRepo.updateListingFromManualSnapshot(
            req.params.id,
            latestPriceCents,
            latestListCents,
            true,
            latestTs
          );
        }

        return { imported };
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.post('/api/pricing/check-due', async () => {
    const result = await ctx.scheduler.runDueChecksNow();
    return result;
  });

  app.post('/api/pricing/camel-rss/sync', async () => {
    const summary = await ctx.camelRssService.syncAllFeeds();
    return summary;
  });

  app.post('/api/pricing/clip', async (req, reply) => {
    try {
      const parsed = ClipPriceRequestSchema.parse(req.body);
      const priceCents =
        parsed.priceCents ?? parsePriceToCents(parsed.price ?? null);
      if (!priceCents) {
        return reply
          .code(400)
          .send({ error: 'Provide a valid positive priceCents or price' });
      }
      const listPriceCents =
        parsed.listPriceCents ?? parsePriceToCents(parsed.listPrice ?? null);

      const outcome = await ctx.priceService.clipPrice({
        url: parsed.url,
        priceCents,
        listPriceCents,
        inStock: parsed.inStock,
        title: parsed.title,
        itemId: parsed.itemId,
      });
      return outcome;
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });
}
