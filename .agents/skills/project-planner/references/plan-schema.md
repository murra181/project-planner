# Workbench Plan JSON Schema (`version: 1`)

## Top-Level Structure

```json
{
  "version": 1,
  "replacePhases": true,
  "replaceProjectItems": true,
  "project": {
    "slug": "kebab-case-unique-slug",
    "name": "Human-Readable Project Title",
    "category": "homelab | electronics | home_renovation | other",
    "status": "idea | planning | in_progress | on_hold | completed | archived",
    "priority": 1,
    "budgetDollars": 500,
    "description": "One-paragraph summary of what this project accomplishes.",
    "notesMd": "### Notes\n- Markdown architecture, wiring, or safety notes."
  },
  "phases": [
    {
      "key": "phase-1",
      "name": "Phase 1: Planning & Prep",
      "description": "Optional description",
      "tasks": [
        {
          "title": "Actionable checklist task",
          "notes": "Optional detail",
          "estimatedHours": 1.5,
          "isDone": false
        }
      ]
    }
  ],
  "items": [
    {
      "existingItemId": "optional-uuid-from-fetch-catalog",
      "name": "Exact Item Name",
      "itemType": "tool | material",
      "category": "networking | electrical | hand-tools | power-tools | plumbing | lumber | sensors | etc",
      "unit": "each | pack | ft | box | kit | roll",
      "qtyNeeded": 1,
      "phaseKey": "phase-1",
      "isOptional": false,
      "estimatedUnitPriceDollars": 29.99,
      "targetPriceDollars": 24.00,
      "seededBaselineDollars": 29.99,
      "specs": "Key specs (gauge, wattage, chipset, dimensions)",
      "notes": "Why this item is needed",
      "listings": [
        {
          "url": "https://www.amazon.com/dp/B07NF3K74H",
          "label": "Amazon"
        }
      ]
    }
  ]
}
```

## Rules
- **Tools (`itemType: "tool"`)** are reusable across every project. Always set `qtyNeeded: 1`.
- **Materials (`itemType: "material"`)** are consumed or dedicated per project. Set `qtyNeeded` to the total units needed for *this* project; Workbench automatically sums across all active projects and subtracts `ownedQty`.
- **Do not overwrite `ownedQty`** for existing catalog items unless creating a brand-new item the user explicitly told you they already own.

---

## Example 1: Homelab / Electronics

```json
{
  "version": 1,
  "project": {
    "slug": "esp32-garage-temp-door-sensor",
    "name": "ESP32 Garage Door & Temp Monitor",
    "category": "electronics",
    "status": "planning",
    "priority": 2,
    "budgetDollars": 85,
    "description": "ESPHome node tracking garage door state via reed switches and temperature/humidity via BME280."
  },
  "phases": [
    {
      "key": "bench",
      "name": "Phase 1: Breadboard & Firmware",
      "tasks": [
        { "title": "Flash ESPHome baseline firmware over USB-C", "estimatedHours": 0.5 },
        { "title": "Test BME280 I2C address and reed switch debounce", "estimatedHours": 1.0 }
      ]
    },
    {
      "key": "mount",
      "name": "Phase 2: Enclosure & Garage Mount",
      "tasks": [
        { "title": "Solder header pins and mount in junction box", "estimatedHours": 1.0 },
        { "title": "Run 22AWG alarm wire to door rail reed switch", "estimatedHours": 1.5 }
      ]
    }
  ],
  "items": [
    {
      "name": "TS101 USB-C Soldering Iron",
      "itemType": "tool",
      "category": "soldering",
      "unit": "each",
      "qtyNeeded": 1,
      "phaseKey": "mount",
      "estimatedUnitPriceDollars": 69.99
    },
    {
      "name": "ESP32-S3 DevKitC Board",
      "itemType": "material",
      "category": "microcontrollers",
      "unit": "each",
      "qtyNeeded": 1,
      "phaseKey": "bench",
      "estimatedUnitPriceDollars": 11.99
    },
    {
      "name": "BME280 I2C Temp/Humidity Sensor",
      "itemType": "material",
      "category": "sensors",
      "unit": "each",
      "qtyNeeded": 1,
      "phaseKey": "bench",
      "estimatedUnitPriceDollars": 8.99
    }
  ]
}
```

## Example 2: Home Renovation

```json
{
  "version": 1,
  "project": {
    "slug": "laundry-room-floating-shelf",
    "name": "Laundry Room Butcher Block Counter & Shelf",
    "category": "home_renovation",
    "status": "planning",
    "priority": 3,
    "budgetDollars": 260,
    "description": "Mount wall cleats over washer/dryer for a sealed birch butcher block folding counter."
  },
  "phases": [
    {
      "key": "prep",
      "name": "Phase 1: Stud Layout & Finishing",
      "tasks": [
        { "title": "Locate studs and mark level cleat line at 38 in", "estimatedHours": 0.5 },
        { "title": "Sand & apply 3 coats of water-based polyurethane", "estimatedHours": 3.0 }
      ]
    },
    {
      "key": "install",
      "name": "Phase 2: Cleats & Counter Mount",
      "tasks": [
        { "title": "Lag 2x4 wall cleats into studs with 3-inch structural screws", "estimatedHours": 1.0 },
        { "title": "Secure butcher block with oversized washers for wood movement", "estimatedHours": 0.5 }
      ]
    }
  ],
  "items": [
    {
      "name": "Stud Finder (Franklin ProSensor)",
      "itemType": "tool",
      "category": "measuring",
      "unit": "each",
      "qtyNeeded": 1,
      "phaseKey": "prep",
      "estimatedUnitPriceDollars": 49.99
    },
    {
      "name": "Birch Butcher Block Countertop 60x25",
      "itemType": "material",
      "category": "lumber",
      "unit": "each",
      "qtyNeeded": 1,
      "phaseKey": "install",
      "estimatedUnitPriceDollars": 169.0
    },
    {
      "name": "GRK RSS 5/16 x 3-1/8 Structural Screws (50pk)",
      "itemType": "material",
      "category": "fasteners",
      "unit": "box",
      "qtyNeeded": 1,
      "phaseKey": "install",
      "estimatedUnitPriceDollars": 24.97
    }
  ]
}
```
