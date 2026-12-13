import type {
  AppSettings,
  ItemType,
  ListingStatus,
  PhaseStatus,
  ProjectCategory,
  ProjectStatus,
  RetailerType,
  SaleEvaluationResult,
  SaleVerdict,
  SnapshotSource,
} from '@workbench/shared';

export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  category: ProjectCategory;
  status: ProjectStatus;
  priority: number;
  budgetCents: number | null;
  description: string;
  notesMd: string;
  createdAt: string;
  updatedAt: string;
  totalTasks: number;
  completedTasks: number;
  totalItems: number;
  ownedItems: number;
  estimatedTotalCents: number;
  estimatedRemainingCents: number;
}

export interface ProjectPhase {
  id: string;
  projectId: string;
  name: string;
  description: string;
  sortOrder: number;
  status: PhaseStatus;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  phaseId: string | null;
  title: string;
  notes: string;
  isDone: boolean;
  sortOrder: number;
  estimatedHours: number | null;
}

export interface ProjectLinkedItem {
  linkId: string;
  projectId: string;
  itemId: string;
  phaseId: string | null;
  phaseName: string | null;
  qtyNeeded: number;
  isOptional: boolean;
  notes: string;
  itemName: string;
  itemType: ItemType;
  category: string;
  unit: string;
  ownedQty: number;
  estimatedUnitPriceCents: number | null;
  bestPriceCents: number | null;
  isSatisfied: boolean;
}

export interface ProjectDetail extends ProjectSummary {
  phases: ProjectPhase[];
  tasks: ProjectTask[];
  items: ProjectLinkedItem[];
}

export interface CatalogProjectRef {
  linkId: string;
  projectId: string;
  projectSlug: string;
  projectName: string;
  projectCategory: string;
  projectStatus: string;
  qtyNeeded: number;
  isOptional: boolean;
  phaseName: string | null;
}

export interface CatalogListingView {
  id: string;
  itemId: string;
  retailer: RetailerType;
  url: string;
  externalSku: string | null;
  camelUrl: string | null;
  keepaUrl: string | null;
  label: string;
  checkEnabled: boolean;
  lastPriceCents: number | null;
  lastListPriceCents: number | null;
  lastInStock: boolean;
  lastStatus: ListingStatus;
  lastError: string | null;
  lastCheckedAt: string | null;
  consecutiveFailures: number;
  nextCheckAfter: string | null;
  evaluation: SaleEvaluationResult;
}

export interface MasterCatalogItem {
  id: string;
  name: string;
  normalizedName: string;
  itemType: ItemType;
  category: string;
  unit: string;
  ownedQty: number;
  totalNeeded: number;
  optionalNeeded: number;
  remainingToBuy: number;
  isOwned: boolean;
  estimatedUnitPriceCents: number | null;
  targetPriceCents: number | null;
  seededBaselineCents: number | null;
  customMinDropPct: number | null;
  specs: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  projects: CatalogProjectRef[];
  listings: CatalogListingView[];
  bestPriceCents: number | null;
  bestListingId: string | null;
  saleVerdict: SaleVerdict;
  isRealSale: boolean;
  isFakeSale: boolean;
  saleReason: string;
}

export interface PriceSnapshot {
  id: number;
  listingId: string;
  priceCents: number;
  listPriceCents: number | null;
  inStock: boolean;
  source: SnapshotSource;
  capturedAt: string;
}

export interface AlertEvent {
  id: string;
  itemId: string;
  itemName: string;
  listingId: string;
  retailer: RetailerType;
  listingUrl: string;
  alertType: string;
  priceCents: number;
  baselineCents: number | null;
  dropPct: number | null;
  reason: string;
  channelsSent: string[];
  acknowledged: boolean;
  createdAt: string;
}

export interface PlanImportSummary {
  projectId: string;
  projectSlug: string;
  createdProject: boolean;
  phasesCount: number;
  tasksCount: number;
  itemsReused: number;
  itemsCreated: number;
  alreadyOwnedCount: number;
  listingsAdded: number;
}

export interface ClipPriceResponse {
  matched: boolean;
  createdListing: boolean;
  normalizedUrl: string;
  retailer: RetailerType;
  externalSku: string | null;
  results: Array<{
    listingId: string;
    itemId: string;
    itemName: string;
    retailer: RetailerType;
    priceCents: number;
    evaluation: SaleEvaluationResult;
    alertCreated: boolean;
    channelsSent: string[];
  }>;
}

export interface CamelRssSyncResult {
  feedsChecked: number;
  itemsParsed: number;
  listingsMatched: number;
  snapshotsRecorded: number;
  alertsCreated: number;
  feedResults: Array<{
    feedId: string;
    name: string;
    ok: boolean;
    parsed: number;
    matched: number;
    recorded: number;
    alertsCreated: number;
    error?: string;
  }>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Auth
  getAuthStatus: () =>
    request<{ passcodeEnabled: boolean; authenticated: boolean }>('/api/auth/status'),
  login: (passcode: string) =>
    request<{ authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),
  logout: () =>
    request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),
  setPasscode: (passcode: string | null) =>
    request<{ passcodeEnabled: boolean }>('/api/auth/passcode', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  // Projects
  listProjects: () => request<{ projects: ProjectSummary[] }>('/api/projects'),
  getProject: (id: string) => request<{ project: ProjectDetail }>(`/api/projects/${id}`),
  createProject: (body: Record<string, unknown>) =>
    request<{ project: ProjectDetail }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateProject: (id: string, body: Record<string, unknown>) =>
    request<{ project: ProjectDetail }>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteProject: (id: string) =>
    request<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  // Phases & Tasks
  createPhase: (projectId: string, body: Record<string, unknown>) =>
    request<{ phase: ProjectPhase }>(`/api/projects/${projectId}/phases`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePhase: (id: string, body: Record<string, unknown>) =>
    request<{ phase: ProjectPhase }>(`/api/phases/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deletePhase: (id: string) =>
    request<{ deleted: boolean }>(`/api/phases/${id}`, { method: 'DELETE' }),

  createTask: (projectId: string, body: Record<string, unknown>) =>
    request<{ task: ProjectTask }>(`/api/projects/${projectId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateTask: (id: string, body: Record<string, unknown>) =>
    request<{ task: ProjectTask }>(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteTask: (id: string) =>
    request<{ deleted: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  linkProjectItem: (projectId: string, body: Record<string, unknown>) =>
    request<{ linkId: string }>(`/api/projects/${projectId}/items`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateProjectItem: (linkId: string, body: Record<string, unknown>) =>
    request<{ updated: boolean }>(`/api/project-items/${linkId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  unlinkProjectItem: (linkId: string) =>
    request<{ deleted: boolean }>(`/api/project-items/${linkId}`, { method: 'DELETE' }),

  // Catalog
  listCatalog: () => request<{ items: MasterCatalogItem[] }>('/api/catalog'),
  getCatalogItem: (id: string) => request<{ item: MasterCatalogItem }>(`/api/catalog/${id}`),
  createCatalogItem: (body: Record<string, unknown>) =>
    request<{ item: MasterCatalogItem; created: boolean }>('/api/catalog', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateCatalogItem: (id: string, body: Record<string, unknown>) =>
    request<{ item: MasterCatalogItem }>(`/api/catalog/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  setOwnership: (id: string, ownedQty: number) =>
    request<{ item: MasterCatalogItem }>(`/api/catalog/${id}/ownership`, {
      method: 'PATCH',
      body: JSON.stringify({ ownedQty }),
    }),
  deleteCatalogItem: (id: string) =>
    request<{ deleted: boolean }>(`/api/catalog/${id}`, { method: 'DELETE' }),

  // Listings & Pricing
  addListing: (itemId: string, url: string, label = '') =>
    request<{ listing: unknown; created: boolean }>(`/api/catalog/${itemId}/listings`, {
      method: 'POST',
      body: JSON.stringify({ url, label, checkEnabled: true }),
    }),
  deleteListing: (id: string) =>
    request<{ deleted: boolean }>(`/api/listings/${id}`, { method: 'DELETE' }),
  getListingHistory: (id: string) =>
    request<{ listing: unknown; snapshots: PriceSnapshot[] }>(`/api/listings/${id}/history`),
  checkListing: (id: string) =>
    request<{ outcome: unknown }>(`/api/listings/${id}/check`, { method: 'POST' }),
  addSnapshot: (
    listingId: string,
    body: { priceCents: number; listPriceCents?: number | null; inStock?: boolean }
  ) =>
    request<unknown>(`/api/listings/${listingId}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({ ...body, source: 'manual' }),
    }),
  importListingCsv: (listingId: string, csv: string) =>
    request<{ imported: number }>(`/api/listings/${listingId}/import-csv`, {
      method: 'POST',
      body: JSON.stringify({ csv }),
    }),
  runDuePriceChecks: () =>
    request<{ checked: number; skippedOwned: number }>('/api/pricing/check-due', {
      method: 'POST',
    }),
  syncCamelRss: () =>
    request<CamelRssSyncResult>('/api/pricing/camel-rss/sync', {
      method: 'POST',
    }),
  clipPrice: (payload: {
    url: string;
    price?: number | string;
    priceCents?: number;
    listPrice?: number | string | null;
    listPriceCents?: number | null;
    inStock?: boolean;
    title?: string;
    itemId?: string;
  }) =>
    request<ClipPriceResponse>('/api/pricing/clip', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Alerts
  listAlerts: () => request<{ alerts: AlertEvent[] }>('/api/alerts'),
  ackAlert: (id: string) =>
    request<{ acknowledged: boolean }>(`/api/alerts/${id}/ack`, { method: 'POST' }),

  // Import / Seed / Backup
  importPlan: (plan: unknown) =>
    request<{ summary: PlanImportSummary; project: ProjectDetail }>('/api/import/plan', {
      method: 'POST',
      body: JSON.stringify(plan),
    }),
  seedDemo: () =>
    request<{ projectsSeeded: number; snapshotsSeeded: number }>('/api/demo/seed', {
      method: 'POST',
    }),
  getBackupUrl: () => '/api/export/backup',

  // Settings
  getSettings: () =>
    request<{
      settings: AppSettings;
      apiToken: string;
      passcodeEnabled: boolean;
      playwrightEnabled: boolean;
    }>('/api/settings'),
  updateSettings: (partial: unknown) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(partial),
    }),
  testNotifications: () =>
    request<{
      channelsAttempted: string[];
      channelsSucceeded: string[];
      errors: Array<{ channel: string; error: string }>;
    }>('/api/settings/notifications/test', { method: 'POST' }),
  regenerateApiToken: () =>
    request<{ apiToken: string }>('/api/settings/api-token/regenerate', {
      method: 'POST',
    }),
};
