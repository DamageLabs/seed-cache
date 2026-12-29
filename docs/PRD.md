Build Seed Cache as a working app: a React and Mantine front end, a small Node
API on SQLite, all in one offline-friendly container.

# Seed Database Application Requirements

A good seed database should answer three questions: **what do I have, will it
still grow, and is it enough?** Most seed apps only handle the first, so the
design should start with seed lots and germination tests, not a list of
varieties.

The hardest part is keeping the records current, so favor fast entry over more
features. When a requirement below conflicts with fast entry, fast entry wins.

## Scope

**In scope:** inventory by lot and container, germination tracking, coverage
and rotation reports, labels, planting records, seed-saving lineage, and sync
between two houses.

**Not in scope:**

- Logins, roles, or access over the internet. The app is open to anyone on the
  house network.
- Cloud services, outside APIs, or assets loaded from a CDN.
- A native phone app. The phone uses the same web app in its browser.
- Scanning QR codes inside the app. The phone's own camera opens the link.
- Bed maps or measured distances between beds.
- More than two sites, or live sync over a network.

**Expected size:** up to 500 varieties, 2,000 lots, 5,000 containers, and
50,000 ledger entries, used by one or two people per house. Every page should
load in under a second at that size on the laptop.

## Core data model

Every table has these columns from day one, so sync needs no rework later:

| Column | Purpose |
|---|---|
| `id` | UUID, generated where the row is created |
| `created_at`, `updated_at` | UTC timestamps |
| `deleted_at` | Set instead of deleting the row |
| `updated_site_id` | The site that last changed the row |

Each install also records which site it belongs to. That record is kept
outside these tables and is never exported or synced.

### Reference and setup

| Entity | Key fields |
|---|---|
| **Site** | Name, one-letter code (A, B), average last spring frost, average first fall frost |
| **Location** | Site, name, storage type (room, fridge, freezer) |
| **Bed** | Site, name |
| **Setting** | Key and value: number of people, report thresholds, storage multipliers |
| **Crop** | Name, default species, plants per person per year, seeds sown per established plant, seeds per gram, fresh germination rate, storage life in years at room temperature, isolation distance, minimum plants for seed saving, sowing method (direct or transplant), spring planting-out offset in weeks from last frost, weeks grown indoors before planting out, suitable for fall |
| **Variety** | Crop, name, species, open-pollinated or hybrid, days to maturity, spacing |

The app ships with a starter table of common crops. Every figure in it is a
default the user can edit.

### Inventory

| Entity | Key fields |
|---|---|
| **Lot** | Variety, lot code, source type (bought, traded, saved), source name, harvest year, unit (grams or seeds), seeds per gram, number of plants the seed was saved from |
| **Lot parent** | Lot, parent lot. A lot can have several parents. |
| **Container** | Lot, container code, location, seal date, desiccant date |
| **Transaction** | Container, change in quantity, reason, date, note, and an optional link to a paired transfer |
| **Germination test** | Lot, container the seeds came from, date, seeds tested, seeds sprouted |
| **Planting** | Lot, container, bed, date, season (spring or fall), quantity sown, plants established, yield and its unit, failure cause |

### Rules

- **Keep lots separate.** 2024 and 2026 okra are the same variety, but they
  age differently.
- **Quantity is always worked out, never stored.** A container's quantity is
  the sum of its transactions, less the seed used by its plantings and
  germination tests. A lot's quantity is the sum of its containers.
- **Transactions are never edited or deleted.** A mistake is fixed with a new
  correction entry. Reasons are: initial, sown, given away, received,
  transfer, discarded, and correction.
- **Plantings and germination tests deduct their own seed.** They write no
  transaction. Editing the amount changes the deduction, and removing the
  record ends it. This stays correct when both houses change or remove the
  same record while apart. The "sown" reason is for a quick withdrawal with
  no planting record.
- **Transfers stay within a lot.** A transfer is a pair of entries that moves
  seed between two containers of the same lot.
- **Empty lots and containers stay on record.** A container at zero is marked
  empty and hidden from the default inventory view. A lot with no seed is
  left out of coverage, the rotation lists, and the planting calendar.
- **Each lot has one unit.** It is set to grams or seeds when the lot is
  created, and every transaction on that lot uses it. Seed counts are worked
  out when needed from seeds per gram, taken from the lot, or from the crop if
  the lot has none. Correcting seeds per gram then corrects every count. A
  germination test counts seeds, so on a gram lot its deduction is converted
  to grams the same way.
- **Harvest year is required.** For bought seed, use the year before the
  packed-for year on the packet, or the year it was acquired if the packet
  has none.
- **Use species, not just crop name.** Squash varieties cross within a
  species, so the app needs it to warn you.
- **Codes are short and readable.** A lot code is the site letter, two-digit
  harvest year, and a running number, such as `A24-007`. A container code adds
  the creating site and a number, such as `A24-007-B2`. The lot number counts
  up within each site and harvest year. The container number counts up within
  each lot and creating site. The site letter keeps codes unique when both
  houses create records while apart.

## Calculations

### Estimated germination

Each container gets an estimated germination rate for today:

1. **Start point:** the lot's latest germination test, with its rate and date.
   If the lot has never been tested, use the crop's fresh germination rate and
   1 July of the harvest year.
2. **Effective years:** years since the start point, divided by the storage
   multiplier for the container's current location. Defaults are room 1,
   fridge 2, freezer 4.
3. **Estimate:** start rate − (crop fresh rate × 0.5 × effective years ÷
   storage life), never below zero.

Seed kept at room temperature loses half its fresh germination by the end of
its storage life. This is a rough straight-line model. It lives in one
function so it can be replaced, and the app always shows whether a figure is
tested or estimated.

A lot's estimate is the average of its containers' estimates, weighted by the
quantity in each.

### Coverage

- **Viable seed** per container is the seed count multiplied by estimated
  germination.
- **Yearly need** per crop is people × plants per person × seeds sown per
  established plant.
- **Years of supply** per crop is total viable seed ÷ yearly need.

Crops with no planting target are listed separately with their viable seed
count and no years figure.

### Rotation list

The thresholds are settings, with these defaults:

| List | A lot appears when |
|---|---|
| **Plant first** | Its variety has more than one lot with seed and it has the earliest harvest year, or its estimate is below 70% |
| **Test** | It is over a year old with no test in the last 24 months |
| **Replace** | Its estimate or latest test is below 50% |

## What it should do

1. **Calculate coverage:** Show years of supply per crop, and how much of it
   rests on tested rather than estimated germination.
2. **Plan rotation:** Show the three lists above.
3. **Support seed saving:** Track lineage through lot parents, and warn when:
   - a parent variety is a hybrid
   - the seed was saved from fewer plants than the crop's minimum
   - another variety of the same species was planted at the same site in the
     same year and season. The warning shows the crop's isolation distance and
     leaves the judgment to the user.
4. **Schedule planting:** For each site, list planting dates for varieties in
   stock.
   - The spring planting-out date is the last frost plus the crop's offset.
   - The fall planting-out date is the first frost minus days to maturity
     minus 14 days.
   - Direct-sown crops are sown on the planting-out date. Transplanted crops
     are sown indoors earlier, by the crop's weeks grown indoors, and the
     calendar shows both dates.
5. **Track locations:** Show what each house holds, and flag any crop whose
   viable seed is all at one site.
6. **Learn from results:** Once a crop has three or more plantings with
   results, use the user's own seeds sown per established plant in place of
   the default. Show the user's average yield per plant beside the planting
   target. Use the user's own first-year test results as the fresh germination
   rate once there are three or more.

## Technical requirements

- **One container:** Node serves both the API and the built front end. The
  SQLite file and backups live on a mounted volume. Nothing is fetched from
  the internet when the app runs.
- **Offline first:** It should need no cloud account or outside API. SQLite
  with a local web app would run on the Nomad laptop.
- **Phone-friendly entry:** Every page works on a phone screen. A QR label
  holds a link to the container's page at `http://seedcache.local/c/<code>`.
  Both houses publish the same name on their network, so one label works at
  either. The search box accepts a typed code if the link fails.
- **Paper fallback:** Print the inventory and planting calendar, and put the
  variety, year, lot code, and container code in plain text on every label.
- **Open data:** Offer CSV export per table and one JSON export of
  everything.
- **Bulk import:** Load an existing collection from one CSV file, with one
  row per container: variety, crop, species, open-pollinated or hybrid,
  source, harvest year, unit, quantity, location, and an optional germination
  test. Rows that share a variety, harvest year, and source become one lot.
  Missing varieties are created; the crop and location must already exist.
  The user sees a preview with any row errors, and nothing is saved until
  every row is valid. A blank template can be downloaded.
- **Tooling:** TypeScript for the front end and the API, Vitest for tests,
  and plain SQL migration files run in order at startup.
- **Backups:** Copy the database once a day and before every sync import.
  Keep the last 30 copies.

### Two-site sync

Each house has a full copy that can merge changes later, including by USB
drive.

- **The sync file is the full JSON export**, stamped with a schema version and
  the site it came from. An import with a newer schema version is refused.
- **Transactions merge as a union.** They are never edited, so they cannot
  conflict.
- **Every other row uses last change wins,** by `updated_at`, with the site
  code breaking ties. A deletion is a change like any other.
- **Imports are repeatable.** Importing the same file twice changes nothing.
- **The user sees a summary first:** rows added, rows updated, and rows where
  both sites changed the same record, before choosing to apply it.
- **Moving a container between houses** is an edit to its location, not a
  ledger entry.

## Build order

Each phase is done when its checks pass.

### 1. Inventory and coverage

Sites, locations, settings, crops, varieties, lots, containers, the ledger,
germination tests, estimated germination, coverage, the rotation list, the
location report, bulk import, export, and backups.

- A new lot with two containers shows the correct lot and container totals,
  with no quantity stored outside the ledger.
- A withdrawal, a transfer, and a correction each change the totals correctly
  and appear in the container's history.
- A germination test deducts its seeds and changes the lot's rate from
  estimated to tested.
- A lot with no test shows an estimate that matches the formula by hand.
- Coverage for one crop matches a hand calculation from the same data.
- Each rotation list shows a lot built to meet its rule and omits one that
  does not.
- A crop held at one site only is flagged.
- Removing a germination test returns its seeds to the container.
- An emptied lot drops out of coverage and the rotation lists.
- A CSV file with one bad row is refused with that row named, and the
  corrected file creates the expected lots, containers, and totals.
- The JSON export, loaded into an empty install, reproduces every total.
- A backup file appears after a day's run, and the 31st copy removes the
  oldest.
- The app starts and works with the network cable out.

### 2. Labels and phone entry

QR and plain-text labels, the phone withdrawal flow, and the printed
inventory.

- A sheet of labels prints with the QR code and all four plain-text fields
  legible.
- Pointing a phone camera at a label opens that container's page at both
  houses.
- From the open container page, logging a withdrawal takes no more than three
  taps plus the amount, and under ten seconds.
- The printed inventory fits the page with no cut-off columns.

### 3. Planting and seed saving

Beds, plantings, the planting calendar, lineage, warnings, and learning from
results.

- Saving a planting deducts the sown quantity from its container, and
  changing or removing it adjusts the container to match.
- The calendar shows spring and fall dates that match the formulas for a
  site's frost dates, with an indoor sowing date for transplanted crops.
- A saved lot shows its parents, and each of the three warnings fires on data
  built to trigger it.
- After three plantings with results, coverage uses the user's own figure and
  says so.
- The planting calendar prints.

### 4. Two-site sync

Setting up the second site, sync export, and sync import.

- A second install, started from the first one's export, holds identical
  totals.
- After each site adds lots and withdrawals while apart, a sync in both
  directions leaves both with identical data and no clashing codes.
- A record edited at both sites keeps the later edit, and the summary lists
  it.
- A planting or germination test removed at both sites leaves the same,
  correct quantity at both.
- New lots at the second install carry its own site letter.
- Importing the same file a second time reports no changes.
- A backup exists from just before each import.

## Decisions

These were confirmed on 29 December 2026.

1. Lots are tracked in grams or seeds, chosen per lot.
2. Germination ageing uses the straight-line model, with storage multipliers
   of 1, 2, and 4 as starting defaults.
3. The rotation thresholds start at 70%, 50%, and 24 months.
4. The expected size and the number of people entering data are as stated
   under Scope.
5. No logins: anyone on the house network can change records.
6. Labels default to 30 per sheet on US Letter paper, with the size
   adjustable.
7. Sync trusts each laptop's clock. A clock that is badly wrong can make an
   older edit win.
8. The number of people is one figure for both houses together.
9. Bulk CSV import is part of phase 1.
10. The app is written in TypeScript, tested with Vitest, and migrated with
    plain SQL files.

The multipliers and thresholds in 2 and 3 are settings the user can change.

## Still to verify

- Both houses can publish `seedcache.local`, and the phones in use can open
  it. Check this on the real phones before any labels are printed.
