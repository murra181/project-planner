import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db/database.js';
import { ProjectRepository } from './repositories/projectRepo.js';
import { CatalogRepository } from './repositories/catalogRepo.js';
import { PricingRepository } from './repositories/pricingRepo.js';
import { SettingsRepository } from './repositories/settingsRepo.js';
import { NotificationDispatcher } from './notifications/notifier.js';
import { HttpPriceAdapter } from './pricing/httpAdapter.js';
import { PlaywrightPriceAdapter } from './pricing/playwrightAdapter.js';
import { PriceProviderManager } from './pricing/providers/index.js';
import { CamelRssService } from './pricing/camelRssService.js';
import { PriceService } from './pricing/priceService.js';
import { PriceScheduler } from './pricing/scheduler.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerCatalogRoutes } from './routes/catalog.js';
import { registerListingRoutes } from './routes/listings.js';
import { registerAlertRoutes } from './routes/alerts.js';
import { registerImportExportRoutes } from './routes/importExport.js';
import {
  registerSettingsRoutes,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from './routes/settings.js';
import type { PriceFetcherAdapter } from './pricing/types.js';
import type { AppContext } from './routes/helpers.js';

export interface BuildAppOptions {
  dbPath?: string;
  startScheduler?: boolean;
  fetchImpl?: typeof fetch;
  priceAdapter?: PriceFetcherAdapter;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  ctx: AppContext;
}> {
  const dbPath =
    options.dbPath ?? process.env.DB_PATH ?? path.resolve(process.cwd(), 'data/workbench.db');
  const db = openDatabase(dbPath);

  const projectRepo = new ProjectRepository(db);
  const catalogRepo = new CatalogRepository(db);
  const pricingRepo = new PricingRepository(db);
  const settingsRepo = new SettingsRepository(db);

  // Ensure API token & session secret exist
  settingsRepo.getApiToken();
  settingsRepo.getSessionSecret();

  const fetchImpl = options.fetchImpl ?? fetch;
  const notifier = new NotificationDispatcher(fetchImpl);
  const httpAdapter = options.priceAdapter ?? new HttpPriceAdapter(fetchImpl);
  const playwrightAdapter = new PlaywrightPriceAdapter();
  const providerManager = new PriceProviderManager(fetchImpl);
  const priceService = new PriceService(
    catalogRepo,
    pricingRepo,
    settingsRepo,
    notifier,
    httpAdapter,
    playwrightAdapter,
    providerManager
  );
  const camelRssService = new CamelRssService(
    pricingRepo,
    settingsRepo,
    priceService,
    fetchImpl
  );
  const scheduler = new PriceScheduler(
    catalogRepo,
    pricingRepo,
    settingsRepo,
    priceService,
    camelRssService
  );

  const ctx: AppContext = {
    db,
    projectRepo,
    catalogRepo,
    pricingRepo,
    settingsRepo,
    priceService,
    scheduler,
    camelRssService,
    notifier,
  };

  const app = Fastify({ logger: false });
  await app.register(cors, {
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Workbench-Token'],
  });
  await app.register(cookie);

  app.addHook('onSend', async (req, reply, payload) => {
    if (req.headers['access-control-request-private-network'] === 'true') {
      reply.header('Access-Control-Allow-Private-Network', 'true');
    }
    return payload;
  });

  app.addHook('onRequest', async (req, reply) => {
    const urlPath = req.url.split('?')[0];
    if (!urlPath.startsWith('/api/')) return;
    if (
      urlPath === '/api/health' ||
      urlPath === '/api/auth/status' ||
      urlPath === '/api/auth/login' ||
      urlPath === '/api/auth/logout'
    ) {
      return;
    }

    const authHeader = req.headers.authorization;
    const tokenHeader = req.headers['x-workbench-token'];
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
    const providedToken =
      bearerToken || (typeof tokenHeader === 'string' ? tokenHeader.trim() : undefined);

    if (providedToken && providedToken === settingsRepo.getApiToken()) {
      return;
    }

    if (!settingsRepo.isPasscodeEnabled()) {
      return;
    }

    const secret = settingsRepo.getSessionSecret();
    const sessionToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!verifySessionToken(sessionToken, secret)) {
      return reply.code(401).send({ error: 'Authentication required' });
    }
  });

  registerHealthRoutes(app, ctx);
  registerProjectRoutes(app, ctx);
  registerCatalogRoutes(app, ctx);
  registerListingRoutes(app, ctx);
  registerAlertRoutes(app, ctx);
  registerImportExportRoutes(app, ctx);
  registerSettingsRoutes(app, ctx);

  // Serve built frontend PWA if present
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistDir)) {
    await app.register(fastifyStatic, {
      root: clientDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Not found' });
    });
  }

  if (options.startScheduler) {
    scheduler.start();
  }

  app.addHook('onClose', async () => {
    scheduler.stop();
    db.close();
  });

  return { app, ctx };
}
