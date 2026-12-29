Build Seed Cache as a working app: a React and Mantine front end, a small Node
API on SQLite, all in one offline-friendly container.

# Seed Database Application Requirements

A good seed database should answer three questions: **what do I have, will it
still grow, and is it enough?** Most seed apps only handle the first, so the
design should start with seed lots and germination tests, not a list of
varieties.

## Core data model

| Entity | Key fields |
|---|---|
| **Variety** | Crop, species, open-pollinated or hybrid, days to maturity, spacing, isolation distance, minimum plants for seed saving |
| **Lot** | Variety, source, harvest year, quantity, seeds per gram, parent lot |
| **Container** | Lot, location, quantity, seal date, desiccant date, storage temperature |
| **Germination test** | Lot, date, seeds tested, seeds sprouted |
| **Planting** | Lot, bed, date, quantity sown, plants established, yield, failure cause |
| **Transaction** | Container, change in quantity, reason, date |

- **Keep lots separate.** 2024 and 2026 okra are the same variety, but they age differently.
- **Track quantity as a ledger.** Logging each change gives you a history and makes syncing easier.
- **Use species, not just crop name.** Squash varieties cross within a species, so the app needs it to warn you.

## What it should do

1. **Calculate coverage:** Combine people, planting targets, and viable seed to show years of supply per crop. Viable seed is the count multiplied by the latest germination rate.
2. **Plan rotation:** List what to plant first, test, or replace, based on age and test results.
3. **Support seed saving:** Track lineage, and warn about crossing, small populations, and hybrids.
4. **Schedule planting:** Work from local frost dates and support both spring and fall seasons.
5. **Track locations:** Show what each house holds, and flag any crop stored in only one place.
6. **Learn from results:** Replace generic yield and germination figures with your own.

## Technical requirements

- **Offline first:** It should need no cloud account or outside API. SQLite with a local web app would run on the Nomad laptop.
- **Two-site sync:** Each house needs a full copy that can merge changes later, including by USB drive.
- **Phone-friendly entry:** QR labels should open a container's record, and logging a withdrawal should take seconds.
- **Paper fallback:** Print the inventory and planting calendar, and put the variety, year, and lot number in plain text on every label.
- **Open data:** Offer CSV and JSON export, plus automatic backups.

## Build order

1. Varieties, lots, containers, the ledger, germination tests, and the coverage calculation
2. QR and plain-text labels
3. Planting records and seed-saving lineage
4. Two-site sync

Use UUIDs and the append-only ledger from day one so the data doesn't have to be
reworked when sync is added.

The hardest part is keeping the records current, so favor fast entry over more
features.
