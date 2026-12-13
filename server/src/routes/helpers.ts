import type { DatabaseSync } from 'node:sqlite';
import type { FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import type { ProjectRepository } from '../repositories/projectRepo.js';
import type { CatalogRepository } from '../repositories/catalogRepo.js';
import type { PricingRepository } from '../repositories/pricingRepo.js';
import type { SettingsRepository } from '../repositories/settingsRepo.js';
import type { PriceService } from '../pricing/priceService.js';
import type { PriceScheduler } from '../pricing/scheduler.js';
import type { CamelRssService } from '../pricing/camelRssService.js';
import type { NotificationDispatcher } from '../notifications/notifier.js';

export interface AppContext {
  db: DatabaseSync;
  projectRepo: ProjectRepository;
  catalogRepo: CatalogRepository;
  pricingRepo: PricingRepository;
  settingsRepo: SettingsRepository;
  priceService: PriceService;
  scheduler: PriceScheduler;
  camelRssService: CamelRssService;
  notifier: NotificationDispatcher;
}

export function handleZodOrError(err: unknown, reply: FastifyReply) {
  if (err instanceof ZodError) {
    return reply.code(400).send({
      error: 'Validation error',
      issues: err.issues,
    });
  }
  throw err;
}
