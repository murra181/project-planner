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

  it('fetches prices via SerpApi (Home Depot), Best Buy API, and Custom JSON API providers', async () => {
    const calledUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('serpapi.com') && url.includes('engine=home_depot_product')) {
        return new Response(
          JSON.stringify({
            product_results: { price: 149.0, price_was: 199.0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.bestbuy.com/v1/products/6505727.json')) {
        return new Response(
          JSON.stringify({
            sku: 6505727,
            salePrice: 499.99,
            regularPrice: 599.99,
            onlineAvailability: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('api.customstore.test/v1/item')) {
        return new Response(
          JSON.stringify({
            data: { pricing: { current: '29.50', msrp: '39.99' }, available: true },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const { app } = await buildApp({
      dbPath: ':memory:',
      startScheduler: false,
      fetchImpl: mockFetch,
    });
    appsToClose.push(app);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      payload: {
        priceProviders: {
          serpapi: {
            enabled: true,
            apiKey: 'serp-test-key',
            retailers: ['home_depot', 'lowes'],
          },
          bestbuy: {
            enabled: true,
            apiKey: 'bb-test-key',
          },
          customApis: [
            {
              id: 'custom-lowes',
              name: 'Custom Store API',
              enabled: true,
              retailers: ['lowes'],
              urlTemplate: 'https://api.customstore.test/v1/item?sku={sku}&key={apiKey}',
              method: 'GET',
              apiKey: 'custom-secret',
              headers: {},
              priceJsonPath: 'data.pricing.current',
              listPriceJsonPath: 'data.pricing.msrp',
              inStockJsonPath: 'data.available',
              priceUnit: 'dollars',
            },
          ],
        },
      },
    });
    expect(patchRes.statusCode).toBe(200);

    const imp = await app.inject({
      method: 'POST',
      url: '/api/import/plan',
      payload: {
        version: 1,
        project: { name: 'Bathroom Reno', category: 'home_renovation' },
        items: [
          {
            name: 'Pocket Door Frame',
            itemType: 'material',
            listings: [
              { url: 'https://www.homedepot.com/p/Johnson-Pocket-Door/315426491' },
            ],
          },
          {
            name: 'Mini Lab Server',
            itemType: 'material',
            listings: [
              { url: 'https://www.bestbuy.com/site/apple-mac-mini/6505727.p?skuId=6505727' },
            ],
          },
          {
            name: 'Drywall Screws',
            itemType: 'material',
            listings: [
              { url: 'https://www.lowes.com/pd/Grip-Rite-Drywall-Screws/5014289103' },
            ],
          },
        ],
      },
    });
    expect(imp.statusCode).toBe(201);

    const cat = await app.inject({ method: 'GET', url: '/api/catalog' });
    const items = cat.json().items as Array<{
      name: string;
      listings: Array<{ id: string }>;
    }>;

    const hdId = items.find((i) => i.name === 'Pocket Door Frame')!.listings[0].id;
    const bbId = items.find((i) => i.name === 'Mini Lab Server')!.listings[0].id;
    const lwId = items.find((i) => i.name === 'Drywall Screws')!.listings[0].id;

    const hdCheck = await app.inject({ method: 'POST', url: `/api/listings/${hdId}/check` });
    expect(hdCheck.statusCode).toBe(200);
    expect(hdCheck.json().outcome.fetchResult.status).toBe('ok');
    expect(hdCheck.json().outcome.fetchResult.priceCents).toBe(14900);
    expect(hdCheck.json().outcome.fetchResult.listPriceCents).toBe(19900);

    const bbCheck = await app.inject({ method: 'POST', url: `/api/listings/${bbId}/check` });
    expect(bbCheck.statusCode).toBe(200);
    expect(bbCheck.json().outcome.fetchResult.priceCents).toBe(49999);

    const lwCheck = await app.inject({ method: 'POST', url: `/api/listings/${lwId}/check` });
    expect(lwCheck.statusCode).toBe(200);
    expect(lwCheck.json().outcome.fetchResult.priceCents).toBe(2950);
    expect(lwCheck.json().outcome.fetchResult.listPriceCents).toBe(3999);

    const hdHistory = await app.inject({ method: 'GET', url: `/api/listings/${hdId}/history` });
    expect(hdHistory.json().snapshots[0].source).toBe('api');
    expect(calledUrls.some((u) => u.includes('product_id=315426491'))).toBe(true);
    expect(calledUrls.some((u) => u.includes('6505727.json'))).toBe(true);
    expect(calledUrls.some((u) => u.includes('sku=5014289103'))).toBe(true);
  });

  it('syncs CamelCamelCamel watchlist RSS feed, detects real sale, and clips prices via bookmarklet endpoint', async () => {
    const ntfyPosts: string[] = [];
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>CamelCamelCamel Watchlist</title>
    <item>
      <title>10G SFP+ Switch - Down to $139.99 from $199.99</title>
      <link>https://camelcamelcamel.com/product/B07NF3K74H</link>
      <description>Current Price: $139.99</description>
      <pubDate>${new Date().toUTCString()}</pubDate>
    </item>
  </channel>
</rss>`;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://camelcamelcamel.com/watchlist/test.rss') {
        return new Response(sampleRss, {
          status: 200,
          headers: { 'Content-Type': 'application/rss+xml' },
        });
      }
      if (url.startsWith('https://ntfy.sh/')) {
        ntfyPosts.push(String(init?.body ?? ''));
        return new Response('ok', { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const { app, ctx } = await buildApp({
      dbPath: ':memory:',
      startScheduler: false,
      fetchImpl: mockFetch,
    });
    appsToClose.push(app);

    await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      payload: {
        notifications: {
          ntfy: {
            enabled: true,
            serverUrl: 'https://ntfy.sh',
            topic: 'wb-camel-test',
          },
        },
        camelRss: {
          enabled: true,
          checkIntervalMinutes: 60,
          feeds: [
            {
              id: 'feed-1',
              name: 'My Camel List',
              url: 'https://camelcamelcamel.com/watchlist/test.rss',
              enabled: true,
            },
          ],
        },
      },
    });

    const imp = await app.inject({
      method: 'POST',
      url: '/api/import/plan',
      payload: {
        version: 1,
        project: { name: 'Home Lab', category: 'homelab' },
        items: [
          {
            name: '10G SFP+ Switch',
            itemType: 'material',
            seededBaselineDollars: 200,
            listings: [
              { url: 'https://www.amazon.com/dp/B07NF3K74H' },
              { url: 'https://www.homedepot.com/p/Klein-Tester/203195019' },
            ],
          },
        ],
      },
    });
    expect(imp.statusCode).toBe(201);

    const cat = await app.inject({ method: 'GET', url: '/api/catalog' });
    const item = cat.json().items[0];
    const amzListing = item.listings.find((l: { retailer: string }) => l.retailer === 'amazon');

    // Sync RSS -> should match ASIN B07NF3K74H, record snapshot, and fire real-sale ntfy alert
    const sync1 = await app.inject({ method: 'POST', url: '/api/pricing/camel-rss/sync' });
    expect(sync1.statusCode).toBe(200);
    expect(sync1.json().itemsParsed).toBe(1);
    expect(sync1.json().listingsMatched).toBe(1);
    expect(sync1.json().snapshotsRecorded).toBe(1);
    expect(sync1.json().alertsCreated).toBe(1);
    expect(ntfyPosts.length).toBe(1);

    const hist = await app.inject({
      method: 'GET',
      url: `/api/listings/${amzListing.id}/history`,
    });
    expect(hist.json().snapshots[0].source).toBe('rss');
    expect(hist.json().snapshots[0].priceCents).toBe(13999);

    // Re-syncing immediately with unchanged price should deduplicate
    const sync2 = await app.inject({ method: 'POST', url: '/api/pricing/camel-rss/sync' });
    expect(sync2.statusCode).toBe(200);
    expect(sync2.json().snapshotsRecorded).toBe(0);

    // Browser Price Clipper matching Home Depot URL by SKU even with extra query params
    const clipRes = await app.inject({
      method: 'POST',
      url: '/api/pricing/clip',
      payload: {
        url: 'https://www.homedepot.com/p/Klein-Tester/203195019?mtc=SEM-Test',
        price: '$44.97',
      },
    });
    expect(clipRes.statusCode).toBe(200);
    expect(clipRes.json().matched).toBe(true);
    expect(clipRes.json().results[0].priceCents).toBe(4497);
    expect(ctx.pricingRepo.getLatestSnapshotForListing(clipRes.json().results[0].listingId)?.source).toBe(
      'clipper'
    );

    // Unmatched URL returns matched: false
    const unmatchedClip = await app.inject({
      method: 'POST',
      url: '/api/pricing/clip',
      payload: {
        url: 'https://www.lowes.com/pd/Unlisted-Item/999888777',
        price: 19.99,
      },
    });
    expect(unmatchedClip.statusCode).toBe(200);
    expect(unmatchedClip.json().matched).toBe(false);

    // Providing itemId attaches the listing and logs the price
    const attachClip = await app.inject({
      method: 'POST',
      url: '/api/pricing/clip',
      payload: {
        url: 'https://www.lowes.com/pd/Unlisted-Item/999888777',
        price: 19.99,
        itemId: item.id,
      },
    });
    expect(attachClip.statusCode).toBe(200);
    expect(attachClip.json().matched).toBe(true);
    expect(attachClip.json().createdListing).toBe(true);
  });
});
