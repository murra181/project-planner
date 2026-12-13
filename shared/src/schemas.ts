import { z } from 'zod';

export const ProjectCategorySchema = z.enum([
  'homelab',
  'electronics',
  'home_renovation',
  'other',
]);
export type ProjectCategory = z.infer<typeof ProjectCategorySchema>;

export const ProjectStatusSchema = z.enum([
  'idea',
  'planning',
  'in_progress',
  'on_hold',
  'completed',
  'archived',
]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const PhaseStatusSchema = z.enum(['todo', 'in_progress', 'done']);
export type PhaseStatus = z.infer<typeof PhaseStatusSchema>;

export const ItemTypeSchema = z.enum(['tool', 'material']);
export type ItemType = z.infer<typeof ItemTypeSchema>;

export const RetailerTypeSchema = z.enum([
  'amazon',
  'home_depot',
  'lowes',
  'micro_center',
  'mouser',
  'digikey',
  'adafruit',
  'bh_photo',
  'best_buy',
  'newegg',
  'aliexpress',
  'generic',
]);
export type RetailerType = z.infer<typeof RetailerTypeSchema>;

export const ListingStatusSchema = z.enum([
  'never_checked',
  'ok',
  'blocked_captcha',
  'out_of_stock',
  'error',
]);
export type ListingStatus = z.infer<typeof ListingStatusSchema>;

export const SnapshotSourceSchema = z.enum([
  'auto',
  'manual',
  'csv_import',
  'webhook',
  'api',
  'rss',
  'clipper',
]);
export type SnapshotSource = z.infer<typeof SnapshotSourceSchema>;

export const SaleVerdictSchema = z.enum([
  'target_price_hit',
  'all_time_low',
  'real_sale',
  'fake_sale',
  'gathering_history',
  'typical_price',
  'above_typical',
  'untracked',
]);
export type SaleVerdict = z.infer<typeof SaleVerdictSchema>;

export function normalizeItemName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'project';
}

// --- CRUD Schemas ---

export const CreateProjectSchema = z.object({
  slug: z.string().min(1).max(80).optional(),
  name: z.string().min(1).max(200),
  category: ProjectCategorySchema.default('homelab'),
  status: ProjectStatusSchema.default('planning'),
  priority: z.number().int().min(1).max(5).default(3),
  budgetCents: z.number().int().nonnegative().nullable().optional(),
  description: z.string().max(4000).default(''),
  notesMd: z.string().max(50000).default(''),
});
export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;

export const UpdateProjectSchema = CreateProjectSchema.partial();
export type UpdateProjectInput = z.infer<typeof UpdateProjectSchema>;

export const CreatePhaseSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  sortOrder: z.number().int().nonnegative().default(0),
  status: PhaseStatusSchema.default('todo'),
});
export type CreatePhaseInput = z.infer<typeof CreatePhaseSchema>;

export const UpdatePhaseSchema = CreatePhaseSchema.partial();

export const CreateTaskSchema = z.object({
  phaseId: z.string().nullable().optional(),
  title: z.string().min(1).max(300),
  notes: z.string().max(4000).default(''),
  isDone: z.boolean().default(false),
  sortOrder: z.number().int().nonnegative().default(0),
  estimatedHours: z.number().nonnegative().nullable().optional(),
});
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const UpdateTaskSchema = CreateTaskSchema.partial();

export const CreateCatalogItemSchema = z.object({
  name: z.string().min(1).max(240),
  itemType: ItemTypeSchema.default('material'),
  category: z.string().max(100).default('general'),
  unit: z.string().max(40).default('each'),
  ownedQty: z.number().nonnegative().default(0),
  estimatedUnitPriceCents: z.number().int().nonnegative().nullable().optional(),
  targetPriceCents: z.number().int().nonnegative().nullable().optional(),
  seededBaselineCents: z.number().int().nonnegative().nullable().optional(),
  customMinDropPct: z.number().min(1).max(95).nullable().optional(),
  specs: z.string().max(2000).default(''),
  notes: z.string().max(4000).default(''),
});
export type CreateCatalogItemInput = z.infer<typeof CreateCatalogItemSchema>;

export const UpdateCatalogItemSchema = CreateCatalogItemSchema.partial();

export const UpdateOwnershipSchema = z.object({
  ownedQty: z.number().nonnegative(),
});

export const LinkProjectItemSchema = z.object({
  itemId: z.string().min(1),
  phaseId: z.string().nullable().optional(),
  qtyNeeded: z.number().positive().default(1),
  isOptional: z.boolean().default(false),
  notes: z.string().max(1000).default(''),
});
export type LinkProjectItemInput = z.infer<typeof LinkProjectItemSchema>;

export const UpdateProjectItemSchema = z.object({
  phaseId: z.string().nullable().optional(),
  qtyNeeded: z.number().positive().optional(),
  isOptional: z.boolean().optional(),
  notes: z.string().max(1000).optional(),
});

export const CreateListingSchema = z.object({
  url: z.string().url().max(2000),
  label: z.string().max(120).default(''),
  checkEnabled: z.boolean().default(true),
});

export const UpdateListingSchema = z.object({
  url: z.string().url().max(2000).optional(),
  label: z.string().max(120).optional(),
  checkEnabled: z.boolean().optional(),
});

export const ManualPriceSnapshotSchema = z.object({
  priceCents: z.number().int().positive(),
  listPriceCents: z.number().int().positive().nullable().optional(),
  inStock: z.boolean().default(true),
  source: SnapshotSourceSchema.default('manual'),
  capturedAt: z.string().datetime().optional(),
});

export const CsvImportSchema = z.object({
  csv: z.string().min(1).max(500000),
});

// --- Antigravity Skill Plan Import Schema ---

export const PlanImportListingSchema = z.object({
  url: z.string().url().max(2000),
  label: z.string().max(120).optional().default(''),
});

export const PlanImportTaskSchema = z.object({
  title: z.string().min(1).max(300),
  notes: z.string().max(4000).optional().default(''),
  estimatedHours: z.number().nonnegative().nullable().optional(),
  isDone: z.boolean().optional().default(false),
});

export const PlanImportPhaseSchema = z.object({
  key: z.string().min(1).max(80).optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional().default(''),
  tasks: z.array(PlanImportTaskSchema).optional().default([]),
});

export const PlanImportItemSchema = z.object({
  existingItemId: z.string().min(1).optional(),
  name: z.string().min(1).max(240),
  itemType: ItemTypeSchema.default('material'),
  category: z.string().max(100).optional().default('general'),
  unit: z.string().max(40).optional().default('each'),
  qtyNeeded: z.number().positive().optional().default(1),
  phaseKey: z.string().min(1).max(80).optional(),
  isOptional: z.boolean().optional().default(false),
  ownedQty: z.number().nonnegative().optional(),
  estimatedUnitPriceDollars: z.number().nonnegative().nullable().optional(),
  targetPriceDollars: z.number().nonnegative().nullable().optional(),
  seededBaselineDollars: z.number().nonnegative().nullable().optional(),
  specs: z.string().max(2000).optional().default(''),
  notes: z.string().max(4000).optional().default(''),
  listings: z.array(PlanImportListingSchema).optional().default([]),
});

export const PlanImportSchema = z.object({
  version: z.literal(1).default(1),
  replacePhases: z.boolean().optional().default(true),
  replaceProjectItems: z.boolean().optional().default(true),
  project: z.object({
    slug: z.string().min(1).max(80).optional(),
    name: z.string().min(1).max(200),
    category: ProjectCategorySchema.default('homelab'),
    status: ProjectStatusSchema.optional().default('planning'),
    priority: z.number().int().min(1).max(5).optional().default(3),
    budgetDollars: z.number().nonnegative().nullable().optional(),
    description: z.string().max(4000).optional().default(''),
    notesMd: z.string().max(50000).optional().default(''),
  }),
  phases: z.array(PlanImportPhaseSchema).optional().default([]),
  items: z.array(PlanImportItemSchema).optional().default([]),
});
export type PlanImportPayload = z.infer<typeof PlanImportSchema>;

// --- Settings & Notifications ---

export const SaleDetectorConfigSchema = z.object({
  windowDays: z.number().int().min(7).max(365).default(90),
  minDropPercent: z.number().min(1).max(90).default(15),
  minSamples: z.number().int().min(2).max(90).default(7),
  minSpanDays: z.number().int().min(1).max(90).default(14),
  maxPercentile: z.number().min(5).max(50).default(25),
  nearLowTolerancePercent: z.number().min(0).max(25).default(5),
  alertCooldownDays: z.number().int().min(1).max(60).default(7),
});
export type SaleDetectorConfig = z.infer<typeof SaleDetectorConfigSchema>;

export const SchedulerConfigSchema = z.object({
  enabled: z.boolean().default(true),
  checkIntervalHours: z.number().min(1).max(168).default(12),
  perRetailerDelaySeconds: z.number().min(2).max(120).default(15),
});
export type SchedulerConfig = z.infer<typeof SchedulerConfigSchema>;

export const NotificationsConfigSchema = z.object({
  ntfy: z.object({
    enabled: z.boolean().default(false),
    serverUrl: z.string().default('https://ntfy.sh'),
    topic: z.string().default(''),
    token: z.string().default(''),
    priority: z.enum(['min', 'low', 'default', 'high', 'urgent']).default('default'),
  }),
  pushover: z.object({
    enabled: z.boolean().default(false),
    appToken: z.string().default(''),
    userKey: z.string().default(''),
  }),
  gotify: z.object({
    enabled: z.boolean().default(false),
    serverUrl: z.string().default(''),
    appToken: z.string().default(''),
    priority: z.number().int().min(0).max(10).default(5),
  }),
  webhook: z.object({
    enabled: z.boolean().default(false),
    url: z.string().default(''),
    secret: z.string().default(''),
  }),
});
export type NotificationsConfig = z.infer<typeof NotificationsConfigSchema>;

export const CustomApiProviderSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  enabled: z.boolean().default(true),
  retailers: z.array(z.union([RetailerTypeSchema, z.literal('*')])).default([]),
  urlTemplate: z.string().min(1).max(2000),
  method: z.enum(['GET', 'POST']).default('GET'),
  apiKey: z.string().max(500).default(''),
  headers: z.record(z.string(), z.string()).default({}),
  priceJsonPath: z.string().min(1).max(300),
  listPriceJsonPath: z.string().max(300).default(''),
  inStockJsonPath: z.string().max(300).default(''),
  priceUnit: z.enum(['dollars', 'cents']).default('dollars'),
});
export type CustomApiProvider = z.infer<typeof CustomApiProviderSchema>;

export const PriceProvidersConfigSchema = z.object({
  serpapi: z.object({
    enabled: z.boolean().default(false),
    apiKey: z.string().max(500).default(''),
    retailers: z.array(RetailerTypeSchema).default(['home_depot', 'lowes']),
    useGoogleShoppingFallback: z.boolean().default(true),
    zipCode: z.string().max(20).default(''),
  }),
  bestbuy: z.object({
    enabled: z.boolean().default(false),
    apiKey: z.string().max(500).default(''),
  }),
  customApis: z.array(CustomApiProviderSchema).default([]),
});
export type PriceProvidersConfig = z.infer<typeof PriceProvidersConfigSchema>;

export const CamelRssFeedSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120).default('Watchlist Feed'),
  url: z.string().url().max(2000),
  enabled: z.boolean().default(true),
  lastSyncedAt: z.string().nullable().optional().default(null),
  lastError: z.string().nullable().optional().default(null),
  lastMatchedCount: z.number().int().nonnegative().optional().default(0),
});
export type CamelRssFeed = z.infer<typeof CamelRssFeedSchema>;

export const CamelRssConfigSchema = z.object({
  enabled: z.boolean().default(false),
  checkIntervalMinutes: z.number().int().min(15).max(1440).default(60),
  feeds: z.array(CamelRssFeedSchema).default([]),
});
export type CamelRssConfig = z.infer<typeof CamelRssConfigSchema>;

export const ClipPriceRequestSchema = z.object({
  url: z.string().url().max(2000),
  price: z.union([z.number(), z.string()]).optional(),
  priceCents: z.number().int().positive().optional(),
  listPrice: z.union([z.number(), z.string()]).nullable().optional(),
  listPriceCents: z.number().int().positive().nullable().optional(),
  inStock: z.boolean().optional().default(true),
  title: z.string().max(400).optional(),
  itemId: z.string().min(1).optional(),
});
export type ClipPriceRequest = z.infer<typeof ClipPriceRequestSchema>;

export const AppSettingsSchema = z.object({
  saleDetector: SaleDetectorConfigSchema,
  scheduler: SchedulerConfigSchema,
  notifications: NotificationsConfigSchema,
  priceProviders: PriceProvidersConfigSchema,
  camelRss: CamelRssConfigSchema,
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  saleDetector: {
    windowDays: 90,
    minDropPercent: 15,
    minSamples: 7,
    minSpanDays: 14,
    maxPercentile: 25,
    nearLowTolerancePercent: 5,
    alertCooldownDays: 7,
  },
  scheduler: {
    enabled: true,
    checkIntervalHours: 12,
    perRetailerDelaySeconds: 15,
  },
  notifications: {
    ntfy: {
      enabled: false,
      serverUrl: 'https://ntfy.sh',
      topic: '',
      token: '',
      priority: 'default',
    },
    pushover: {
      enabled: false,
      appToken: '',
      userKey: '',
    },
    gotify: {
      enabled: false,
      serverUrl: '',
      appToken: '',
      priority: 5,
    },
    webhook: {
      enabled: false,
      url: '',
      secret: '',
    },
  },
  priceProviders: {
    serpapi: {
      enabled: false,
      apiKey: '',
      retailers: ['home_depot', 'lowes'],
      useGoogleShoppingFallback: true,
      zipCode: '',
    },
    bestbuy: {
      enabled: false,
      apiKey: '',
    },
    customApis: [],
  },
  camelRss: {
    enabled: false,
    checkIntervalMinutes: 60,
    feeds: [],
  },
};
