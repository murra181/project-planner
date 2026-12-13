---
name: project-planner
description: >-
  Conversational zero-API-cost project planner for Workbench. Use this skill when
  the user wants to plan a homelab, electronics, or home renovation project,
  break it down into phases, tasks, reusable tools, and materials, reuse items
  they already own, and push the structured plan directly into Workbench.
---

# Workbench Conversational Project Planner

Plan personal homelab, electronics, and home renovation projects interactively in
Antigravity — with **zero external LLM API cost** — and sync the resulting plan
straight into the **Workbench** app.

## Workflow

1. **Inspect what the user already owns first**
   Run the helper script to fetch the current Workbench catalog (owned tools and
   existing materials) before asking questions or proposing purchases:
   ```powershell
   node .agents/skills/project-planner/scripts/sync-plan.mjs fetch-catalog
   ```
   *(If Workbench is not currently running on `WORKBENCH_URL`, note that and proceed
   normally — the user can import the saved JSON file later via drag-and-drop.)*

2. **Interview the user to scope the project**
   Ask concise, practical questions about:
   - Goal & category (`homelab`, `electronics`, or `home_renovation`)
   - Physical/electrical/network constraints (dimensions, voltage, PoE budget, code requirements)
   - Tools & parts they already have on hand (cross-checking against `fetch-catalog`)
   - Budget ceiling and priority (`1` highest to `5` lowest)

3. **Look up store URLs for unowned items**
   For every **unowned** tool or retail material (`ownedQty` not set / `< qtyNeeded`,
   excluding non-retail items like permits), use web search to find **at least
   two verified direct product page URLs** from different retailers (e.g., Home
   Depot, Amazon, Lowe's, Micro Center, SupplyHouse, Adafruit, Mouser, B&H).
   - Only include exact, real product URLs directly returned by web search —
     never guess or fabricate ASINs, SKUs, or URLs.

4. **Draft the structured Plan JSON**
   Follow the exact contract in [plan-schema.md](./references/plan-schema.md):
   - Break work into logical **phases** (`key`, `name`, `description`) and ordered **tasks**.
   - Separate **reusable tools** (`itemType: "tool"`, `qtyNeeded: 1`) from **consumables/parts** (`itemType: "material"`, accurate `qtyNeeded` & `unit`).
   - Reuse matching items from `fetch-catalog` by setting `existingItemId` (or exact `name`) so Workbench preserves ownership status and avoids duplicate shopping entries.
   - Include `estimatedUnitPriceDollars`, optional `targetPriceDollars` / `seededBaselineDollars`, and the verified store `listings` (`url`, `label`).
   - Save the file to `plans/<slug>.json`.

5. **Validate the Plan JSON**
   ```powershell
   node .agents/skills/project-planner/scripts/sync-plan.mjs validate plans/<slug>.json
   ```

6. **Push into Workbench**
   ```powershell
   node .agents/skills/project-planner/scripts/sync-plan.mjs push plans/<slug>.json
   ```
   - Set `WORKBENCH_URL` if Workbench runs on another host (e.g., `http://homelab.local:3000`).
   - Set `WORKBENCH_API_TOKEN` if household passcode lock is enabled in Workbench Settings.
   - If the server is unreachable, tell the user the saved file path (`plans/<slug>.json`) so they can drag-and-drop it into Workbench's **Import Plan JSON** modal.
