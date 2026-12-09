import type { DatabaseSync } from 'node:sqlite';
import { PlanImportSchema } from '@workbench/shared';
import type { ProjectRepository } from '../repositories/projectRepo.js';
import type { CatalogRepository } from '../repositories/catalogRepo.js';
import type { PricingRepository } from '../repositories/pricingRepo.js';
import { importProjectPlan } from './planImporter.js';

export function seedDemoData(
  db: DatabaseSync,
  projectRepo: ProjectRepository,
  catalogRepo: CatalogRepository,
  pricingRepo: PricingRepository
): { projectsSeeded: number; snapshotsSeeded: number } {
  const homelabPlan = PlanImportSchema.parse({
    version: 1,
    project: {
      slug: '10gbe-homelab-rack-upgrade',
      name: '10GbE Homelab Rack & Pi Cluster',
      category: 'homelab',
      status: 'in_progress',
      priority: 1,
      budgetDollars: 650,
      description:
        'Upgrade core homelab switch to 10GbE SFP+, mount 3x Raspberry Pi 5 PoE nodes, and clean up rack cabling.',
      notesMd:
        '### Architecture Notes\n- Keep core switch SFP+ ports on VLAN 10 (Lab) & VLAN 20 (Storage).\n- Label every Cat6A run at both patch panel and wall jack.',
    },
    phases: [
      {
        key: 'prep',
        name: 'Phase 1: Rack Layout & Power',
        description: 'Plan U-spacing, airflow, and UPS load budget.',
        tasks: [
          { title: 'Measure rack depth & verify 10G switch clearance', isDone: true, estimatedHours: 0.5 },
          { title: 'Label existing PDU outlets and calculate UPS runtime', isDone: false, estimatedHours: 1 },
        ],
      },
      {
        key: 'hardware',
        name: 'Phase 2: Hardware & Cabling',
        description: 'Install switch, terminate Cat6A runs, and rack Pi cluster.',
        tasks: [
          { title: 'Flash NVMe boot images for 3x Pi nodes', isDone: false, estimatedHours: 1.5 },
          { title: 'Terminate Cat6A keystone jacks and test continuity', isDone: false, estimatedHours: 2 },
        ],
      },
    ],
    items: [
      {
        name: 'Klein Tools Wire Stripper & Cutter',
        itemType: 'tool',
        category: 'hand-tools',
        unit: 'each',
        qtyNeeded: 1,
        phaseKey: 'hardware',
        ownedQty: 1,
        estimatedUnitPriceDollars: 24.99,
        specs: '10-18 AWG solid / 12-20 AWG stranded',
      },
      {
        name: 'RJ45 Pass-Through Crimper & Cable Tester Kit',
        itemType: 'tool',
        category: 'networking-tools',
        unit: 'each',
        qtyNeeded: 1,
        phaseKey: 'hardware',
        ownedQty: 0,
        estimatedUnitPriceDollars: 39.99,
        listings: [
          {
            url: 'https://www.amazon.com/dp/B07Y6M6R2P',
            label: 'Amazon Klein Pass-Thru Kit',
          },
        ],
      },
      {
        name: 'MikroTik CRS309-1G-8S+IN 8-Port 10G SFP+ Switch',
        itemType: 'material',
        category: 'networking',
        unit: 'each',
        qtyNeeded: 1,
        phaseKey: 'hardware',
        ownedQty: 0,
        estimatedUnitPriceDollars: 249.0,
        targetPriceDollars: 215.0,
        listings: [
          {
            url: 'https://www.amazon.com/dp/B07NF3K74H',
            label: 'Amazon Official Store',
          },
        ],
      },
      {
        name: 'Wago 221 Lever-Nut Assortment Kit (35pc)',
        itemType: 'material',
        category: 'electrical',
        unit: 'kit',
        qtyNeeded: 1,
        phaseKey: 'prep',
        ownedQty: 1,
        estimatedUnitPriceDollars: 28.99,
      },
      {
        name: 'Cat6A Shielded Keystone Jacks (10-Pack)',
        itemType: 'material',
        category: 'networking',
        unit: 'pack',
        qtyNeeded: 2,
        phaseKey: 'hardware',
        ownedQty: 0,
        estimatedUnitPriceDollars: 32.99,
        listings: [
          {
            url: 'https://www.amazon.com/dp/B074HHW31Q',
            label: 'Amazon 10-Pack',
          },
        ],
      },
    ],
  });

  const renoPlan = PlanImportSchema.parse({
    version: 1,
    project: {
      slug: 'kitchen-under-cabinet-led-lighting',
      name: 'Kitchen Under-Cabinet Smart LED Lighting',
      category: 'home_renovation',
      status: 'planning',
      priority: 2,
      budgetDollars: 320,
      description:
        'Install diffused warm-white COB LED strips under upper cabinets controlled by an ESP32/WLED dimmer.',
      notesMd:
        '### Wiring Plan\n- Route 24V low-voltage wire behind microwave cabinet.\n- Use aluminum V-channels with frosted diffusers for zero dot spotting.',
    },
    phases: [
      {
        key: 'rough',
        name: 'Phase 1: Channels & Low-Voltage Routing',
        tasks: [
          { title: 'Measure upper cabinet undersides and cut aluminum channels', isDone: false, estimatedHours: 1.5 },
          { title: 'Drill hidden feed holes inside spice cabinet', isDone: false, estimatedHours: 0.5 },
        ],
      },
      {
        key: 'finish',
        name: 'Phase 2: LED Strips, ESP32 & Diffusers',
        tasks: [
          { title: 'Solder corner jumpers and test 24V power injection', isDone: false, estimatedHours: 1.5 },
          { title: 'Flash WLED and pair with Home Assistant', isDone: false, estimatedHours: 0.75 },
        ],
      },
    ],
    items: [
      {
        name: 'Klein Tools Wire Stripper & Cutter',
        itemType: 'tool',
        category: 'hand-tools',
        unit: 'each',
        qtyNeeded: 1,
        phaseKey: 'finish',
      },
      {
        name: 'Milwaukee M18 Brushless Hammer Drill Kit',
        itemType: 'tool',
        category: 'power-tools',
        unit: 'each',
        qtyNeeded: 1,
        phaseKey: 'rough',
        ownedQty: 0,
        estimatedUnitPriceDollars: 179.0,
        listings: [
          {
            url: 'https://www.homedepot.com/p/Milwaukee-M18-Drill/315426491',
            label: 'Home Depot',
          },
        ],
      },
      {
        name: 'Wago 221 Lever-Nut Assortment Kit (35pc)',
        itemType: 'material',
        category: 'electrical',
        unit: 'kit',
        qtyNeeded: 2,
        phaseKey: 'finish',
        estimatedUnitPriceDollars: 28.99,
        listings: [
          {
            url: 'https://www.amazon.com/dp/B08W3QXN9B',
            label: 'Amazon Wago 35pc',
          },
        ],
      },
      {
        name: '24V High-CRI COB LED Strip (16.4ft 3000K)',
        itemType: 'material',
        category: 'lighting',
        unit: 'roll',
        qtyNeeded: 2,
        phaseKey: 'finish',
        ownedQty: 0,
        estimatedUnitPriceDollars: 34.99,
        listings: [
          {
            url: 'https://www.amazon.com/dp/B09C5S1D2F',
            label: 'Amazon COB LED Roll',
          },
        ],
      },
    ],
  });

  importProjectPlan(db, projectRepo, catalogRepo, pricingRepo, homelabPlan);
  importProjectPlan(db, projectRepo, catalogRepo, pricingRepo, renoPlan);

  // Seed realistic 35-day price history so user immediately sees Real Sale vs Fake Sale
  const now = new Date();
  let snapshotsSeeded = 0;

  const insertDaySnapshot = (
    listingId: string,
    daysAgo: number,
    priceCents: number,
    listPriceCents: number | null = null
  ) => {
    const ts = new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
    pricingRepo.insertSnapshot({
      listingId,
      priceCents,
      listPriceCents,
      inStock: true,
      source: 'manual',
      capturedAt: ts,
    });
    snapshotsSeeded += 1;
    if (daysAgo === 0) {
      pricingRepo.updateListingFromManualSnapshot(
        listingId,
        priceCents,
        listPriceCents,
        true,
        ts
      );
    }
  };

  const drill = catalogRepo.findByNormalizedName('Milwaukee M18 Brushless Hammer Drill Kit');
  if (drill) {
    const listing = db
      .prepare('SELECT id FROM item_listings WHERE item_id = ? LIMIT 1')
      .get(String(drill.id)) as { id: string } | undefined;
    if (listing) {
      // Real Sale! Normally $179.00, dropped to $129.00 (28% below 90d median, all-time low)
      for (let d = 32; d >= 1; d--) {
        insertDaySnapshot(listing.id, d, d % 8 === 0 ? 16900 : 17900);
      }
      insertDaySnapshot(listing.id, 0, 12900, 17900);
    }
  }

  const switchItem = catalogRepo.findByNormalizedName(
    'MikroTik CRS309-1G-8S+IN 8-Port 10G SFP+ Switch'
  );
  if (switchItem) {
    const listing = db
      .prepare('SELECT id FROM item_listings WHERE item_id = ? LIMIT 1')
      .get(String(switchItem.id)) as { id: string } | undefined;
    if (listing) {
      // Fake Sale! Usually $249.00, spiked to $319.00 for 2 days, now "22% off" at $249.00
      for (let d = 32; d >= 3; d--) {
        insertDaySnapshot(listing.id, d, 24900);
      }
      insertDaySnapshot(listing.id, 2, 31900);
      insertDaySnapshot(listing.id, 1, 31900);
      insertDaySnapshot(listing.id, 0, 24900, 31900);
    }
  }

  const crimper = catalogRepo.findByNormalizedName(
    'RJ45 Pass-Through Crimper & Cable Tester Kit'
  );
  if (crimper) {
    const listing = db
      .prepare('SELECT id FROM item_listings WHERE item_id = ? LIMIT 1')
      .get(String(crimper.id)) as { id: string } | undefined;
    if (listing) {
      // Gathering history (4 days)
      for (let d = 3; d >= 0; d--) {
        insertDaySnapshot(listing.id, d, 3999);
      }
    }
  }

  return { projectsSeeded: 2, snapshotsSeeded };
}
