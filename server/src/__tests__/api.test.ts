import { describe, expect, it, afterEach } from 'vitest';
import { buildApp } from '../app.js';

describe('Workbench API Integration', () => {
  const appsToClose: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const a = appsToClose.pop();
      if (a) await a.close();
    }
  });

  it('imports plans idempotently, deduplicates tools, and sums material quantities across active projects', async () => {
    const { app } = await buildApp({ dbPath: ':memory:', startScheduler: false });
    appsToClose.push(app);

    // Import Homelab project
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/import/plan',
      payload: {
        version: 1,
        project: {
          slug: 'pi-rack',
          name: 'Pi Rack Build',
          category: 'homelab',
          status: 'in_progress',
        },
        phases: [
          {
            key: 'build',
            name: 'Build',
            tasks: [{ title: 'Terminate cables' }],
          },
        ],
        items: [
          {
            name: 'Klein Wire Stripper',
            itemType: 'tool',
            qtyNeeded: 1,
            phaseKey: 'build',
          },
          {
            name: 'Wago 221 Lever Nuts',
            itemType: 'material',
            unit: 'pack',
            qtyNeeded: 2,
            phaseKey: 'build',
          },
        ],
      },
    });
    expect(res1.statusCode).toBe(201);

    // Import Home Renovation project sharing the same tool & material
    const res2 = await app.inject({
      method: 'POST',
      url: '/api/import/plan',
      payload: {
        version: 1,
        project: {
          slug: 'closet-lights',
          name: 'Closet LED Lights',
          category: 'home_renovation',
          status: 'planning',
        },
        phases: [],
        items: [
          {
            name: 'Klein Wire Stripper',
            itemType: 'tool',
            qtyNeeded: 1,
          },
          {
            name: 'Wago 221 Lever Nuts',
            itemType: 'material',
            unit: 'pack',
            qtyNeeded: 3,
          },
        ],
      },
    });
    expect(res2.statusCode).toBe(201);
    expect(res2.json().summary.itemsReused).toBe(2);

    // Master catalog should show tool needed = 1 (reusable), material needed = 5
    const catRes = await app.inject({ method: 'GET', url: '/api/catalog' });
    expect(catRes.statusCode).toBe(200);
    const items = catRes.json().items as Array<{
      id: string;
      name: string;
      itemType: string;
      totalNeeded: number;
      remainingToBuy: number;
      isOwned: boolean;
    }>;

    const tool = items.find((i) => i.name === 'Klein Wire Stripper')!;
    const material = items.find((i) => i.name === 'Wago 221 Lever Nuts')!;
    expect(tool.totalNeeded).toBe(1);
    expect(tool.remainingToBuy).toBe(1);
    expect(material.totalNeeded).toBe(5);
    expect(material.remainingToBuy).toBe(5);

    // Check off tool as owned -> satisfies both projects
    const ownToolRes = await app.inject({
      method: 'PATCH',
      url: `/api/catalog/${tool.id}/ownership`,
      payload: { ownedQty: 1 },
    });
    expect(ownToolRes.statusCode).toBe(200);
    expect(ownToolRes.json().item.isOwned).toBe(true);
    expect(ownToolRes.json().item.remainingToBuy).toBe(0);

    // Mark owning 2 packs of Wago -> remainingToBuy should be 3
    const ownMatRes = await app.inject({
      method: 'PATCH',
      url: `/api/catalog/${material.id}/ownership`,
      payload: { ownedQty: 2 },
    });
    expect(ownMatRes.statusCode).toBe(200);
    expect(ownMatRes.json().item.remainingToBuy).toBe(3);

    // Complete second project -> material totalNeeded drops from 5 to 2 -> owned 2 satisfies it!
    const secondProjId = res2.json().project.id;
    await app.inject({
      method: 'PATCH',
      url: `/api/projects/${secondProjId}`,
      payload: { status: 'completed' },
    });

    const catAfterComplete = await app.inject({ method: 'GET', url: '/api/catalog' });
    const matAfter = catAfterComplete
      .json()
      .items.find((i: { name: string }) => i.name === 'Wago 221 Lever Nuts');
    expect(matAfter.totalNeeded).toBe(2);
    expect(matAfter.remainingToBuy).toBe(0);
    expect(matAfter.isOwned).toBe(true);
  });

  it('ignores 2-day fake sale hikes and fires ntfy alert only on real sale for unowned items', async () => {
    const sentRequests: Array<{ url: string; headers: Record<string, string>; body: string }> =
      [];

    const mockFetch: typeof fetch = async (input, init) => {
      sentRequests.push({
        url: String(input),
        headers: (init?.headers as Record<string, string>) ?? {},
        body: String(init?.body ?? ''),
      });
      return new Response('ok', { status: 200 });
    };

    const { app, ctx } = await buildApp({
      dbPath: ':memory:',
      startScheduler: false,
      fetchImpl: mockFetch,
    });
    appsToClose.push(app);

    // Enable ntfy notifications
    await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      payload: {
        notifications: {
          ntfy: {
            enabled: true,
            serverUrl: 'https://ntfy.sh',
            topic: 'workbench-test-topic',
            priority: 'high',
          },
        },
      },
    });

    // Create project + unowned item with listing
    const imp = await app.inject({
      method: 'POST',
      url: '/api/import/plan',
      payload: {
        version: 1,
        project: { name: 'Server Rack', category: 'homelab' },
        items: [
          {
            name: '10G SFP+ Switch',
            itemType: 'material',
            qtyNeeded: 1,
            ownedQty: 0,
            listings: [{ url: 'https://www.amazon.com/dp/B07NF3K74H' }],
          },
        ],
      },
    });
    expect(imp.statusCode).toBe(201);

    const cat = await app.inject({ method: 'GET', url: '/api/catalog' });
    const switchItem = cat.json().items[0];
    const listingId = switchItem.listings[0].id as string;

    // Seed 25 days at $200.00 + 2-day spike to $260.00
    const now = new Date();
    for (let d = 26; d >= 3; d--) {
      ctx.pricingRepo.insertSnapshot({
        listingId,
        priceCents: 20000,
        inStock: true,
        source: 'manual',
        capturedAt: new Date(now.getTime() - d * 86_400_000).toISOString(),
      });
    }
    for (const d of [2, 1]) {
      ctx.pricingRepo.insertSnapshot({
        listingId,
        priceCents: 26000,
        inStock: true,
        source: 'manual',
        capturedAt: new Date(now.getTime() - d * 86_400_000).toISOString(),
      });
    }

    // Store claims "23% off ($260 -> $200)" -> FAKE SALE -> no alert!
    const fakeRes = await app.inject({
      method: 'POST',
      url: `/api/listings/${listingId}/snapshots`,
      payload: { priceCents: 20000, listPriceCents: 26000, inStock: true },
    });
    expect(fakeRes.statusCode).toBe(201);
    expect(fakeRes.json().evaluation.verdict).toBe('fake_sale');
    expect(fakeRes.json().alertCreated).toBe(false);
    expect(sentRequests.length).toBe(0);

    // Genuine drop to $145.00 (27.5% below $200 median, below P25 & new low) -> REAL SALE + ntfy!
    const realRes = await app.inject({
      method: 'POST',
      url: `/api/listings/${listingId}/snapshots`,
      payload: { priceCents: 14500, listPriceCents: 20000, inStock: true },
    });
    expect(realRes.statusCode).toBe(201);
    expect(realRes.json().evaluation.isRealSale).toBe(true);
    expect(realRes.json().alertCreated).toBe(true);
    expect(realRes.json().channelsSent).toEqual(['ntfy']);
    expect(sentRequests.length).toBe(1);
    expect(sentRequests[0].url).toBe('https://ntfy.sh/workbench-test-topic');
  });
});
