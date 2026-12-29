# Seed Cache

A seed inventory app that answers three questions: **what do I have, will it
still grow, and is it enough?**

Most seed apps stop at the first question. Seed Cache tracks seed by lot and
germination test, so it can estimate how much of your stock is still viable
and how many years of planting it covers.

## Status

Early development. The project skeleton is in place: the app builds, runs
locally, and reports that its database is connected. There are no inventory
screens yet.

The requirements are in [docs/PRD.md](docs/PRD.md), and the work is tracked in
[GitHub issues](https://github.com/DamageLabs/seed-cache/issues), grouped by
milestone.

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
- Later, packaged as one container with the database and backups on a
  mounted volume. For now it runs directly with Node.

The app runs fully offline. It needs no cloud account, calls no outside API,
and loads nothing from the internet. It has no logins: anyone on the house
network can use it.

## Build order

| Phase                       | Covers                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| 1. Inventory and coverage   | Varieties, lots, containers, the ledger, germination tests, coverage, rotation, export, and backups |
| 2. Labels and phone entry   | QR and plain-text labels, fast withdrawal on a phone, and the printed inventory                     |
| 3. Planting and seed saving | Plantings, the planting calendar, lineage, and warnings                                             |
| 4. Two-site sync            | Setting up the second house, and sync by file                                                       |

Each phase has checks in the PRD that define when it is done.

## Running it

You need Node 24 or later. From the project folder:

```sh
npm install
npm run build
npm start
```

Then open <http://localhost:3000>. To check that the app is up:

```sh
curl http://localhost:3000/api/health
```

### Keep the database on a local disk

SQLite is not safe on a network share such as SMB or NFS, where it can
corrupt the database. The database defaults to `data/` in the project folder.
If the project folder is on a network share, set `DATA_DIR` to a folder on a
local disk:

```sh
DATA_DIR=~/seed-cache-data npm start
```

## Development

After `npm install`, run the API and the front end in two terminals:

```sh
npm run dev:server   # API on http://localhost:3000
npm run dev:web      # front end on http://localhost:5173
```

The front end passes `/api` requests to the API.

| Command             | What it does                         |
| ------------------- | ------------------------------------ |
| `npm test`          | Run all tests                        |
| `npm run typecheck` | Check types                          |
| `npm run check`     | Lint and check formatting with Biome |
| `npm run format`    | Fix lint and formatting problems     |
| `npm run build`     | Build the API and the front end      |
| `npm start`         | Run the built app on port 3000       |

The API reads these environment variables:

| Variable   | Default                       | Purpose                               |
| ---------- | ----------------------------- | ------------------------------------- |
| `PORT`     | `3000`                        | Port the API listens on               |
| `HOST`     | `0.0.0.0`                     | Address the API listens on            |
| `DATA_DIR` | `data/` in the project folder | Folder that holds the database        |
| `WEB_DIR`  | `web/dist`                    | Folder that holds the built front end |

### Sample data

To try the app with something in it, load an example inventory of 19 seed
lots across 17 varieties:

```sh
DATA_DIR=~/seed-cache-data npm run sample:add
```

Use the same `DATA_DIR` the app runs with; the command prints the database it
changed. The app can be running at the time. Every other site gets a further
8 lots under its own code, so both houses have something in them. Sample lots
are stored at each site's own locations, and sample locations are added for
any storage type a site lacks.

To take it out again, use **Remove sample data** on the Inventory page, or:

```sh
DATA_DIR=~/seed-cache-data npm run sample:remove
```

Removal deletes the sample lots and varieties and anything recorded against
them, and leaves your own records alone. It stops, changing nothing, if one of
your own lots uses a sample variety or location. `npm run sample:status` says
whether sample data is loaded.

### Layout

| Path                         | Contents                           |
| ---------------------------- | ---------------------------------- |
| `server/`                    | Node API (Fastify, SQLite)         |
| `web/`                       | React and Mantine front end (Vite) |
| `docs/`                      | Requirements                       |

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
