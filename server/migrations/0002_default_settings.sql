-- Default settings, from the PRD.
--
-- The ids are fixed so that every install starts with identical rows and the
-- two sites merge them instead of duplicating them. updated_site_id is NULL
-- because no site has changed them yet, and the early timestamp means any
-- later change wins a merge. Values are JSON text.
INSERT INTO setting (id, created_at, updated_at, key, value) VALUES
  -- People the seed supply has to feed, across both houses.
  ('163f4384-6136-43b9-a2fa-116202451cb2', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'people_count', '1'),
  -- Rotation: plant a lot first when its estimated germination is below this.
  ('233b8c0b-6abf-484d-b7d8-13b70fb1a4a0', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'plant_first_below_rate', '0.7'),
  -- Rotation: replace a lot when its germination is below this.
  ('e05967bf-67ce-4908-8085-d92bbf040be8', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'replace_below_rate', '0.5'),
  -- Rotation: test a lot again after this many months.
  ('423b94fc-6707-487f-a83a-3acdae0a1284', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'retest_after_months', '24'),
  -- How much longer seed lasts in each kind of storage than at room temperature.
  ('811f4c18-b825-477d-b028-2d3970872d5d', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'storage_multiplier_room', '1'),
  ('c60192d4-ab1c-43ab-a273-809e172fe011', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'storage_multiplier_fridge', '2'),
  ('cb8dffb8-0799-4776-9e7c-b8472afc4d1f', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 'storage_multiplier_freezer', '4');
