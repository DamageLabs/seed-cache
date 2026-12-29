# Seed Cache

A seed inventory app that answers three questions: **what do I have, will it
still grow, and is it enough?**

Most seed apps stop at the first question. Seed Cache tracks seed by lot and
germination test, so it can estimate how much of your stock is still viable
and how many years of planting it covers.

## Status

Planning. There is no code yet. The requirements are in [PRD.md](PRD.md), and
the work is tracked in
[GitHub issues](https://github.com/DamageLabs/seed-cache/issues), grouped by
milestone.

Two issues need settling before building starts:

- [#2](https://github.com/DamageLabs/seed-cache/issues/2): confirm the
  assumptions in the PRD
- [#3](https://github.com/DamageLabs/seed-cache/issues/3): close the remaining
  gaps in the PRD

## What it will do

- **Track inventory by lot and container.** Each harvest year of a variety is
  its own lot, and every change in quantity is an entry in a ledger.
- **Estimate germination.** Each lot's rate comes from its latest germination
  test, adjusted for age and for how it is stored.
- **Calculate coverage.** Shows years of supply per crop from the number of
  people, planting targets, and viable seed.
- **Plan rotation.** Lists which lots to plant first, test, or replace.
- **Support seed saving.** Tracks lineage and warns about hybrids, small
  populations, and likely crossing.
- **Schedule planting.** Lists spring and fall sowing dates from each site's
  frost dates.
- **Print labels and paper copies.** QR labels open a container's page on a
  phone, and the inventory and planting calendar can be printed.
- **Sync two houses.** Each house keeps a full copy and merges changes by
  file, including by USB drive.

## How it is built

- React and Mantine front end
- Node API
- SQLite database
- One container, with the database and backups on a mounted volume

The app runs fully offline. It needs no cloud account, calls no outside API,
and loads nothing from the internet. It has no logins: anyone on the house
network can use it.

## Build order

| Phase | Covers |
|---|---|
| 1. Inventory and coverage | Varieties, lots, containers, the ledger, germination tests, coverage, rotation, export, and backups |
| 2. Labels and phone entry | QR and plain-text labels, fast withdrawal on a phone, and the printed inventory |
| 3. Planting and seed saving | Plantings, the planting calendar, lineage, and warnings |
| 4. Two-site sync | Setting up the second house, and sync by file |

Each phase has checks in the PRD that define when it is done.

## Running it

Build and run instructions will be added with the project scaffold
([#4](https://github.com/DamageLabs/seed-cache/issues/4)).

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
