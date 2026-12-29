-- Initial schema: every table in the PRD data model.
--
-- Every synced table carries the same five columns so the two sites can merge
-- changes later:
--   id               UUID, generated where the row is created
--   created_at       UTC timestamp, ISO 8601
--   updated_at       UTC timestamp, ISO 8601
--   deleted_at       set instead of deleting the row
--   updated_site_id  the site that last changed the row; NULL for rows that
--                    ship with the app and have not been changed
--
-- Rows are never hard-deleted. Triggers at the end of this file refuse it.

-- A house. The one-letter code prefixes lot and container codes.
CREATE TABLE site (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  name              TEXT NOT NULL,
  code              TEXT NOT NULL CHECK (length(code) = 1 AND code BETWEEN 'A' AND 'Z'),
  -- Average frost dates as MM-DD.
  last_spring_frost TEXT CHECK (last_spring_frost IS NULL OR last_spring_frost GLOB '[0-9][0-9]-[0-9][0-9]'),
  first_fall_frost  TEXT CHECK (first_fall_frost IS NULL OR first_fall_frost GLOB '[0-9][0-9]-[0-9][0-9]')
);
CREATE UNIQUE INDEX site_code ON site (code);

-- A place within a site where containers are kept.
CREATE TABLE location (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  site_id      TEXT NOT NULL REFERENCES site (id),
  name         TEXT NOT NULL,
  storage_type TEXT NOT NULL CHECK (storage_type IN ('room', 'fridge', 'freezer'))
);
CREATE INDEX location_site ON location (site_id);

-- A growing bed at a site.
CREATE TABLE bed (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  site_id TEXT NOT NULL REFERENCES site (id),
  name    TEXT NOT NULL
);
CREATE INDEX bed_site ON bed (site_id);

-- A named setting shared by both sites. The value is JSON text.
CREATE TABLE setting (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  key   TEXT NOT NULL,
  value TEXT NOT NULL
);
CREATE UNIQUE INDEX setting_key ON setting (key);

-- Per-crop defaults. Figures are NULL when unknown.
CREATE TABLE crop (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  name                   TEXT NOT NULL,
  -- Planting target. NULL means the crop has no target.
  plants_per_person      REAL CHECK (plants_per_person IS NULL OR plants_per_person >= 0),
  -- Seeds sown for each plant that establishes.
  seeds_per_plant        REAL CHECK (seeds_per_plant IS NULL OR seeds_per_plant > 0),
  seeds_per_gram         REAL CHECK (seeds_per_gram IS NULL OR seeds_per_gram > 0),
  -- Germination of fresh seed, from 0 to 1.
  fresh_germination_rate REAL CHECK (fresh_germination_rate IS NULL OR fresh_germination_rate BETWEEN 0 AND 1),
  -- Years at room temperature until germination falls to half its fresh rate.
  storage_life_years     REAL CHECK (storage_life_years IS NULL OR storage_life_years > 0),
  isolation_distance_ft  REAL CHECK (isolation_distance_ft IS NULL OR isolation_distance_ft >= 0),
  min_plants_for_seed    INTEGER CHECK (min_plants_for_seed IS NULL OR min_plants_for_seed >= 1),
  sowing_method          TEXT CHECK (sowing_method IS NULL OR sowing_method IN ('direct', 'transplant')),
  -- Weeks from the last spring frost to planting out. Negative means before it.
  spring_offset_weeks    REAL,
  -- Weeks grown indoors before planting out. Zero for direct-sown crops.
  weeks_indoors          REAL NOT NULL DEFAULT 0 CHECK (weeks_indoors >= 0),
  fall_suitable          INTEGER NOT NULL DEFAULT 0 CHECK (fall_suitable IN (0, 1))
);

-- A named variety of a crop. Species decides what it can cross with.
CREATE TABLE variety (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  crop_id          TEXT NOT NULL REFERENCES crop (id),
  name             TEXT NOT NULL,
  species          TEXT,
  pollination      TEXT CHECK (pollination IS NULL OR pollination IN ('open_pollinated', 'hybrid')),
  days_to_maturity INTEGER CHECK (days_to_maturity IS NULL OR days_to_maturity > 0),
  spacing_in       REAL CHECK (spacing_in IS NULL OR spacing_in > 0)
);
CREATE INDEX variety_crop ON variety (crop_id);

-- One harvest year of a variety from one source. Quantity is never stored
-- here: it is the sum of the lot's containers.
CREATE TABLE lot (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  variety_id        TEXT NOT NULL REFERENCES variety (id),
  code              TEXT NOT NULL,
  source_type       TEXT CHECK (source_type IS NULL OR source_type IN ('bought', 'traded', 'saved')),
  source_name       TEXT,
  harvest_year      INTEGER NOT NULL CHECK (harvest_year BETWEEN 1900 AND 2200),
  -- Fixed when the lot is created. Every quantity on the lot uses it.
  unit              TEXT NOT NULL CHECK (unit IN ('grams', 'seeds')),
  -- Overrides the crop's figure when set.
  seeds_per_gram    REAL CHECK (seeds_per_gram IS NULL OR seeds_per_gram > 0),
  plants_saved_from INTEGER CHECK (plants_saved_from IS NULL OR plants_saved_from >= 1)
);
CREATE UNIQUE INDEX lot_code ON lot (code);
CREATE INDEX lot_variety ON lot (variety_id);

-- Lineage. A lot can have several parent lots.
CREATE TABLE lot_parent (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  lot_id        TEXT NOT NULL REFERENCES lot (id),
  parent_lot_id TEXT NOT NULL REFERENCES lot (id),
  CHECK (lot_id <> parent_lot_id)
);
CREATE INDEX lot_parent_lot ON lot_parent (lot_id);
CREATE INDEX lot_parent_parent ON lot_parent (parent_lot_id);

-- A jar, packet, or bag holding part of a lot. Quantity is never stored
-- here: it is worked out from the ledger, plantings, and germination tests.
CREATE TABLE container (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  lot_id         TEXT NOT NULL REFERENCES lot (id),
  code           TEXT NOT NULL,
  location_id    TEXT NOT NULL REFERENCES location (id),
  seal_date      TEXT CHECK (seal_date IS NULL OR seal_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  desiccant_date TEXT CHECK (desiccant_date IS NULL OR desiccant_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
CREATE UNIQUE INDEX container_code ON container (code);
CREATE INDEX container_lot ON container (lot_id);
CREATE INDEX container_location ON container (location_id);

-- The ledger. Rows are never changed or removed; a mistake is fixed with a
-- new correction row. The quantity is in the lot's unit.
CREATE TABLE ledger_transaction (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  container_id    TEXT NOT NULL REFERENCES container (id),
  quantity_change REAL NOT NULL CHECK (quantity_change <> 0),
  reason          TEXT NOT NULL CHECK (reason IN
                    ('initial', 'sown', 'given_away', 'received', 'transfer', 'discarded', 'correction')),
  occurred_on     TEXT NOT NULL CHECK (occurred_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  note            TEXT,
  -- Shared by the two rows of a transfer between containers.
  transfer_id     TEXT,
  CHECK ((reason = 'transfer') = (transfer_id IS NOT NULL))
);
CREATE INDEX ledger_transaction_container ON ledger_transaction (container_id);
CREATE INDEX ledger_transaction_transfer ON ledger_transaction (transfer_id) WHERE transfer_id IS NOT NULL;

-- A germination test. It deducts its own seeds from the container and
-- writes no ledger row.
CREATE TABLE germination_test (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  lot_id         TEXT NOT NULL REFERENCES lot (id),
  container_id   TEXT NOT NULL REFERENCES container (id),
  tested_on      TEXT NOT NULL CHECK (tested_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  seeds_tested   INTEGER NOT NULL CHECK (seeds_tested > 0),
  seeds_sprouted INTEGER NOT NULL CHECK (seeds_sprouted BETWEEN 0 AND seeds_tested)
);
CREATE INDEX germination_test_lot ON germination_test (lot_id);
CREATE INDEX germination_test_container ON germination_test (container_id);

-- A sowing. It deducts its own seed from the container and writes no
-- ledger row. The quantity is in the lot's unit.
CREATE TABLE planting (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  updated_site_id TEXT REFERENCES site (id),

  lot_id             TEXT NOT NULL REFERENCES lot (id),
  container_id       TEXT NOT NULL REFERENCES container (id),
  bed_id             TEXT REFERENCES bed (id),
  planted_on         TEXT NOT NULL CHECK (planted_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  season             TEXT NOT NULL CHECK (season IN ('spring', 'fall')),
  quantity_sown      REAL NOT NULL CHECK (quantity_sown > 0),
  plants_established INTEGER CHECK (plants_established IS NULL OR plants_established >= 0),
  yield_amount       REAL CHECK (yield_amount IS NULL OR yield_amount >= 0),
  yield_unit         TEXT,
  failure_cause      TEXT
);
CREATE INDEX planting_lot ON planting (lot_id);
CREATE INDEX planting_container ON planting (container_id);
CREATE INDEX planting_bed ON planting (bed_id);

-- Which site this install belongs to, and other facts about this copy only.
-- This table is never exported or synced.
CREATE TABLE local_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- A lot's unit cannot change once set.
CREATE TRIGGER lot_unit_is_fixed
BEFORE UPDATE OF unit ON lot
WHEN NEW.unit <> OLD.unit
BEGIN
  SELECT RAISE(ABORT, 'a lot''s unit cannot be changed');
END;

-- The ledger is append-only.
CREATE TRIGGER ledger_transaction_no_update
BEFORE UPDATE ON ledger_transaction
BEGIN
  SELECT RAISE(ABORT, 'ledger transactions cannot be changed; add a correction instead');
END;

-- Rows are removed by setting deleted_at, never by DELETE.
CREATE TRIGGER site_no_delete
BEFORE DELETE ON site
BEGIN
  SELECT RAISE(ABORT, 'rows in site cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER location_no_delete
BEFORE DELETE ON location
BEGIN
  SELECT RAISE(ABORT, 'rows in location cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER bed_no_delete
BEFORE DELETE ON bed
BEGIN
  SELECT RAISE(ABORT, 'rows in bed cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER setting_no_delete
BEFORE DELETE ON setting
BEGIN
  SELECT RAISE(ABORT, 'rows in setting cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER crop_no_delete
BEFORE DELETE ON crop
BEGIN
  SELECT RAISE(ABORT, 'rows in crop cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER variety_no_delete
BEFORE DELETE ON variety
BEGIN
  SELECT RAISE(ABORT, 'rows in variety cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER lot_no_delete
BEFORE DELETE ON lot
BEGIN
  SELECT RAISE(ABORT, 'rows in lot cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER lot_parent_no_delete
BEFORE DELETE ON lot_parent
BEGIN
  SELECT RAISE(ABORT, 'rows in lot_parent cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER container_no_delete
BEFORE DELETE ON container
BEGIN
  SELECT RAISE(ABORT, 'rows in container cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER ledger_transaction_no_delete
BEFORE DELETE ON ledger_transaction
BEGIN
  SELECT RAISE(ABORT, 'rows in ledger_transaction cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER germination_test_no_delete
BEFORE DELETE ON germination_test
BEGIN
  SELECT RAISE(ABORT, 'rows in germination_test cannot be deleted; set deleted_at instead');
END;

CREATE TRIGGER planting_no_delete
BEFORE DELETE ON planting
BEGIN
  SELECT RAISE(ABORT, 'rows in planting cannot be deleted; set deleted_at instead');
END;
