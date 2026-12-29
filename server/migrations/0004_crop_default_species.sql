-- A default species for each crop, so a new variety starts with the right
-- botanical name. Species still lives on the variety, because some crops span
-- several: pumpkin, winter squash and hot pepper get no default for that reason.
-- The names are those in docs/crop-data-sources.md.
ALTER TABLE crop ADD COLUMN default_species TEXT;

UPDATE crop SET default_species = 'Eruca sativa' WHERE id = '361ec248-b3da-504a-a6c9-0ca478c0345b'; -- Arugula
UPDATE crop SET default_species = 'Ocimum basilicum' WHERE id = '9e00d544-2629-5299-837c-e0b8924208ca'; -- Basil
UPDATE crop SET default_species = 'Phaseolus lunatus' WHERE id = '8fc82057-96ab-54bf-9982-22514bf30b6f'; -- Bean (lima)
UPDATE crop SET default_species = 'Phaseolus vulgaris' WHERE id = '29204a4d-87c4-5163-a96d-c4564ea57680'; -- Bean (pole)
UPDATE crop SET default_species = 'Phaseolus vulgaris' WHERE id = 'e1d35574-0b71-508d-b44f-2d337971875c'; -- Bean (snap, bush)
UPDATE crop SET default_species = 'Beta vulgaris' WHERE id = 'cd17d487-d64c-5926-8519-e60a647d3966'; -- Beet
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = '897d282d-2396-5dda-9fc4-ba48488928a8'; -- Broccoli
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = '8db5244a-122f-5b17-b777-8160b11049d3'; -- Brussels sprouts
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = '6979833a-9f25-5520-ab7b-d369fbfe613b'; -- Cabbage
UPDATE crop SET default_species = 'Daucus carota' WHERE id = 'b68e4ae3-96ad-521f-bdbe-31e074c0d97f'; -- Carrot
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = '58a785b2-b8ba-5080-8805-396c308c4531'; -- Cauliflower
UPDATE crop SET default_species = 'Apium graveolens' WHERE id = 'a4a98ba3-f27e-573c-9773-a041b608b53b'; -- Celery
UPDATE crop SET default_species = 'Beta vulgaris' WHERE id = '945982e2-00db-5341-a1d7-9f6a0a406b71'; -- Chard (Swiss)
UPDATE crop SET default_species = 'Coriandrum sativum' WHERE id = 'e9af1e6c-30de-57c6-a21c-8e870cddbf4a'; -- Cilantro
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = 'f9e751cc-701a-53dd-97ba-463ab6e86b23'; -- Collards
UPDATE crop SET default_species = 'Zea mays' WHERE id = 'ef0188e1-ad79-561b-9650-e67d393c0020'; -- Corn (field)
UPDATE crop SET default_species = 'Zea mays' WHERE id = '0a241056-74e9-56ab-89e3-8552cdd40acc'; -- Corn (sweet)
UPDATE crop SET default_species = 'Cucumis sativus' WHERE id = '2a72a582-4bd4-5a67-89d1-c33b9ff95cdc'; -- Cucumber
UPDATE crop SET default_species = 'Anethum graveolens' WHERE id = '222aa258-2cd6-5e0e-8714-fb8e657b2f9d'; -- Dill
UPDATE crop SET default_species = 'Solanum melongena' WHERE id = '61b9c674-8b0c-5756-b521-76bad2a6a663'; -- Eggplant
UPDATE crop SET default_species = 'Vicia faba' WHERE id = '118954f7-9482-5476-9e59-6f5a85c1ca76'; -- Fava bean
UPDATE crop SET default_species = 'Lagenaria siceraria' WHERE id = 'beb151d4-383e-5ebd-903d-c5383d8286ff'; -- Gourd
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = '1016591d-f093-5915-8b3e-7d81cb58df6b'; -- Kale
UPDATE crop SET default_species = 'Brassica oleracea' WHERE id = '2e00f8b3-0c25-50b5-84cf-8c9176b83a62'; -- Kohlrabi
UPDATE crop SET default_species = 'Allium ampeloprasum' WHERE id = 'a7c7810e-f95b-500f-9ecc-e83c84036049'; -- Leek
UPDATE crop SET default_species = 'Lactuca sativa' WHERE id = '5d3e1808-2a42-521c-9379-ebc60b586c1e'; -- Lettuce (head)
UPDATE crop SET default_species = 'Lactuca sativa' WHERE id = '07ec8392-de46-5d34-9303-9b6f503f978d'; -- Lettuce (leaf)
UPDATE crop SET default_species = 'Cucumis melo' WHERE id = '66a651bf-87a6-5a32-9e6a-91d888fbbbd1'; -- Melon (muskmelon)
UPDATE crop SET default_species = 'Brassica juncea' WHERE id = 'ad2c91d3-277b-5682-944b-49c1b5313c8a'; -- Mustard greens
UPDATE crop SET default_species = 'Abelmoschus esculentus' WHERE id = 'f91bb096-8866-511c-b125-8dd655a300f9'; -- Okra
UPDATE crop SET default_species = 'Allium cepa' WHERE id = 'dd37cd1b-1247-5c48-8696-3e4fffb06bab'; -- Onion
UPDATE crop SET default_species = 'Brassica rapa' WHERE id = '9ffab79f-0200-51bb-9b77-3d1531290d81'; -- Pak choi
UPDATE crop SET default_species = 'Petroselinum crispum' WHERE id = '3d2e1784-f0a0-5951-9ba7-bbb3420af83f'; -- Parsley
UPDATE crop SET default_species = 'Pastinaca sativa' WHERE id = 'e0ecc973-cdcf-5cbf-b270-6936ea3c95ac'; -- Parsnip
UPDATE crop SET default_species = 'Pisum sativum' WHERE id = 'd452f60d-ed73-5136-b805-3a645b3210ac'; -- Pea (garden)
UPDATE crop SET default_species = 'Capsicum annuum' WHERE id = '334b972a-c5f7-5812-ab62-1210cafceff7'; -- Pepper (sweet)
UPDATE crop SET default_species = 'Raphanus sativus' WHERE id = '8af9e8c8-4fe4-5c41-89b8-eceb6ff84e36'; -- Radish
UPDATE crop SET default_species = 'Brassica napus' WHERE id = 'e0daec9c-bd47-5a5f-8839-12238ed50cd9'; -- Rutabaga
UPDATE crop SET default_species = 'Allium fistulosum' WHERE id = '7f1e1469-2b74-5e47-9fa6-ee6351a2c6e8'; -- Scallion (bunching onion)
UPDATE crop SET default_species = 'Vigna unguiculata' WHERE id = '89129e9a-3ddc-58ab-a61b-e3796375cc35'; -- Southern pea (cowpea)
UPDATE crop SET default_species = 'Spinacia oleracea' WHERE id = '5a60018b-4100-5841-9acb-9a8da2fad4bb'; -- Spinach
UPDATE crop SET default_species = 'Cucurbita pepo' WHERE id = '67b300e3-96e9-592d-ae06-f9f37f6defe7'; -- Squash (summer)
UPDATE crop SET default_species = 'Helianthus annuus' WHERE id = 'fd79bb85-06aa-5090-9b28-6086edae203d'; -- Sunflower
UPDATE crop SET default_species = 'Physalis philadelphica' WHERE id = '87b5a6a4-90e1-51df-874c-88342f5fbf1d'; -- Tomatillo
UPDATE crop SET default_species = 'Solanum lycopersicum' WHERE id = '6597cf44-4c0f-5b96-afe7-60918cc1df30'; -- Tomato
UPDATE crop SET default_species = 'Brassica rapa' WHERE id = '7a45d123-6a1b-5177-9ccd-3a52997a2fa1'; -- Turnip
UPDATE crop SET default_species = 'Citrullus lanatus' WHERE id = '04ec1239-ae25-541e-809b-2d9b236aad05'; -- Watermelon
