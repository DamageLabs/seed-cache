# Starter crop data: sources

The app ships with 50 starter crops (`server/migrations/0003_starter_crops.sql`).
This page records where each figure comes from, how it was turned into the
value stored, and where published sources disagree.

Every figure is a starting default. Edit any of them on the Crops page; your
own records beat a published average.

Researched 29 December 2026. All sources were read on that date.

## How to read the figures

| Figure | What the source gives | What the app stores |
|---|---|---|
| Fresh germination | The legal minimum germination for seed sold in the US | That minimum. Fresh seed usually germinates better, so estimates err low. |
| Seeds per gram | Seeds per ounce or pound | Converted at 28.35 g per ounce and rounded. The midpoint where a range is given. |
| Storage life | "Relative longevity" in years under cool, dry storage | The published years (the midpoint of a range), shortened by 20% and rounded to the nearest year. See the caution below. |
| Isolation distance | A range in feet | The lower end: the least the source recommends. |
| Minimum plants | A range of plants "to maintain a variety" | The lower end. |
| Plants per person | Feet of row or plants per person, and in-row spacing | Plants, or feet of row × 12 ÷ spacing, using range midpoints. |
| Spring offset | Weeks before or after the last frost to plant out | The midpoint. "After last frost" is 0; "at least two weeks after" is 2. Negative is before. |
| Weeks indoors | Weeks to grow a transplant before planting out | The midpoint. 0 for direct-sown crops. |
| Fall | Whether a fall planting date is published | Yes or no. |

## Cautions

- **Storage life does not match the app's definition.** The app treats storage
  life as the years at room temperature until germination falls to half its
  fresh rate. The published tables give expected life under cool, dry storage
  and do not define the end point. To allow for that, the app stores 80% of
  the published life, rounded to the nearest year: 4 years becomes 3, and 5
  becomes 4. Rounding means 1- and 2-year crops keep their published figure. The 20% is a safety margin chosen
  for this project, not a researched figure, and estimates for seed kept in a
  warm or humid room may still be optimistic. A germination test replaces the
  estimate.
- **Seeds sown per plant is not a published figure.** No source gives it. The
  app uses 2 for direct-sown crops (sow double, thin to one) and 1.5 for
  transplants. These are a convention, not research.
- **Plants per person assumes preserving.** Where the Missouri guide gives a
  "processing" amount it is used, so targets suit a household that cans or
  freezes. They are several times larger than fresh-eating figures from
  Virginia and Kansas: 100 bush bean plants against 40, 165 pea plants against
  40 to 60, 150 onions against 20 to 30.
- **Hills are counted as 2 plants.** The Missouri guide gives pole beans,
  cucumbers, melons and squash in hills without saying how many plants a hill
  holds. The app assumes 2.
- **Isolation distances are the low end.** For insect- and wind-pollinated
  crops the Seed Savers Exchange minimum is 800 ft. The Organic Seed Alliance
  says 1,600 ft for home use (3,200 ft for beet and spinach), and the Seed
  Matters chart says half a mile or more.
- **Minimum plants are the low end too.** For cross-pollinated crops other
  charts ask for more: the Organic Seed Alliance gives 80 for brassicas and
  200 for carrot, onion and corn.

## Sources

| Id | Source | Used for |
|---|---|---|
| CFR | [7 CFR 201.31, Minimum germination standards for vegetable seeds in interstate commerce](https://www.ecfr.gov/current/title-7/section-201.31), US Federal Seed Act regulations | Fresh germination |
| OH | [Ohio Admin. Code 901:5-27-04, Vegetable and herb seed germination standards](https://www.law.cornell.edu/regulations/ohio/Ohio-Admin-Code-901-5-27-04) | Fresh germination for basil and cilantro, which the federal table omits |
| CSU | [Storing Vegetable and Flower Seeds, Fact Sheet 7.221](https://extension.colostate.edu/resource/storing-vegetable-and-flower-seeds/), Colorado State University Extension | Seeds per gram |
| UNL | [Vegetable Garden Seed Storage and Germination Requirements, G2090](https://extensionpubs.unl.edu/publication/g2090/na/html/view), University of Nebraska–Lincoln Extension | Storage life; seeds per gram for snap and lima beans |
| RUT | [Vegetable Seed Sizes, Table R-1](https://nj-vegetable-crops-online-resources.rutgers.edu/2015/04/vegetable-seed-sizes/), Rutgers NJAES | Seeds per gram for collards, mustard and squash |
| JSS | [Seed Viability and Seed Storage Guidelines](https://www.johnnyseeds.com/growers-library/methods-tools-supplies/harvesting-handling-storage/seed-storage-guide.html), Johnny's Selected Seeds | Storage life for collards, mustard, cowpea, basil, cilantro and dill |
| TLM | [Seed Counts and Germination](https://www.trueleafmarket.com/pages/seed-counts-and-germination), True Leaf Market | Seeds per gram for pole beans and basil |
| TAMU-SP | [Southern Pea crop guide](https://lubbock.tamu.edu/programs/crops/vegetables/southern-pea/), Texas A&M AgriLife | Seeds per gram for southern pea |
| TAMU-CIL | [Easy Gardening: Cilantro, E-277](https://aggie-horticulture.tamu.edu/vegetable/wp-content/uploads/sites/10/2010/10/E-277_cilantro.pdf), Texas A&M AgriLife Extension | Seeds per gram for cilantro |
| JP | Johnny's Selected Seeds product pages for [arugula](https://www.johnnyseeds.com/vegetables/greens/arugula-standard-seed-385.html), [pak choi](https://www.johnnyseeds.com/vegetables/greens/pac-choi-bok-choy/asian-delight-f1-green-seed-3533.html), [tomatillo](https://www.johnnyseeds.com/vegetables/tomatillos/de-milpa-organic-tomatillo-seed-2075.html), [fava bean](https://www.johnnyseeds.com/vegetables/beans/fava-beans/vroma-bean-seed-3171.html) and [gourd](https://www.johnnyseeds.com/vegetables/gourds/bottle-or-birdhouse-gourd-seed-609.html) | Seeds per gram for those five crops |
| KSU | [Kansas Crop Planting Guide, L-818](https://bookstore.ksre.ksu.edu/download/kansas-crop-planting-guide_L818), Kansas State University Extension | Seeds per gram for sunflower and field corn |
| OSB | [Seed Count Chart](https://www.osborneseed.com/pages/seed-count-chart), Osborne Quality Seeds | Storage life for tomatillo |
| OH-F | [Ohio Admin. Code 901:5-27-08, Flower seed minimum germination standards](https://codes.ohio.gov/ohio-administrative-code/rule-901:5-27-08) | Fresh germination for sunflower and gourd |
| UT | [Utah Admin. Code R68-8-10, Minimum Germination Standards for Vegetable and Herb Seeds](https://www.law.cornell.edu/regulations/utah/Utah-Admin-Code-R68-8-10) | Fresh germination for field corn (its popcorn entry) |
| OSU | [Dill, Oregon Vegetables](https://horticulture.oregonstate.edu/oregon-vegetables/dill-0), Oregon State University | Seeds per gram for dill |
| SSE | [Seed Saving Guide crop chart](https://projects.sare.org/media/pdf/C/S/N/CSN-Seed-Saving-Guide.pdf), Seed Savers Exchange | Species, isolation distance, minimum plants |
| OSA | [A Seed Saving Guide for Gardeners and Farmers](https://seedalliance.org/publications/seed-saving-guide/), Organic Seed Alliance | Basil seed saving; squash species; comparison figures |
| MO | [Vegetable Planting Calendar, G6201](https://extension.missouri.edu/publications/g6201/2), University of Missouri Extension | Plants per person |
| VT / V | [Virginia's Home Garden Vegetable Planting Guide, 426-331](https://www.pubs.ext.vt.edu/426/426-331/426-331.html), Virginia Cooperative Extension | Plants per person for four crops; fall planting; lima bean timing |
| KS | [Vegetable Garden Planting Guide, MF315](https://bookstore.ksre.ksu.edu/download/vegetable-garden-planting-guide-revised_MF315), Kansas State Research and Extension | Parsley amount |
| USU | [How to Grow Popcorn in Your Garden](https://extension.usu.edu/yardandgarden/research/popcorn-in-the-garden.php), [Celery in the Garden](https://extension.usu.edu/yardandgarden/research/celery-in-the-garden.php) and [How to Grow Basil in Your Garden](https://extension.usu.edu/yardandgarden/research/basil-in-the-garden.php), Utah State University Extension | Plants per person for field corn, celery and basil; field corn timing |
| UMASS | [Growing Herbs](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/growing-herbs), UMass Amherst Extension | Dill amount |
| J | [Seed-Starting Date Calculator](https://www.johnnyseeds.com/growers-library/seed-planting-schedule-calculator.html), Johnny's Selected Seeds | Planting-out timing and weeks indoors for transplants |
| P | [Indiana Vegetable Planting Calendar, HO-186-W](https://ag.purdue.edu/department/hla/extension/extension-publications-library/ext-pubs/ho-186-w.html), Purdue Extension | Timing for direct-sown crops |
| U | [Growing Vegetables: When to Plant Your Vegetable Garden](https://extension.unh.edu/resource/growing-vegetables-when-plant-your-vegetable-garden-fact-sheet), UNH Extension | Basil and parsley timing |
| B | [Indoor / Outdoor Sowing Guide](https://s3.amazonaws.com/cdn.botanicalinterests.com/downloads/Indoor-Outdoor-Sowing-Guide_022019.pdf), Botanical Interests | Timing for rutabaga, southern pea and herbs |
| UMN | [Growing tomatillos and ground cherries](https://extension.umn.edu/vegetables/growing-tomatillos-and-ground-cherries) and [Sunflowers](https://extension.umn.edu/flowers/sunflowers), University of Minnesota Extension | Tomatillo and sunflower timing |
| PU-G | [Gourds, HO-135](https://ag.purdue.edu/department/hla/extension/extension-publications-library/ext-pubs/ho-135-w.html), Purdue Extension | Gourd timing |
| H | [Time to Sow: A Gardener's Guide](https://www.highmowingseeds.com/blog/time-to-sow-a-gardeners-guide), High Mowing Organic Seeds | Pole bean timing |

Seven of these are seed companies (JSS, TLM, JP, OSB, J, B, H), used only where no
extension or government source had the figure.

## The figures

Each value is followed by its source id. Storage life shows the stored value,
then the source and the years it published. Species is stored on the crop as the default for new varieties, except where
a crop spans several species (shown as "spp.").

| Crop | Species | Plants per person | Seeds per gram | Fresh germination | Storage life | Isolation (ft) | Minimum plants | Sowing | Spring offset (weeks) | Weeks indoors | Fall | Planting sources |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Arugula | *Eruca sativa* | — (no extension figure found) | 545 (JP) | 60% (OH) | 5 yr (JSS: 6 yr) | 800 (SSE) | 20 (SSE) | direct | -3 | 0 | yes | B |
| Basil | *Ocimum basilicum* | 15 (USU-basil: 5-10 plants fresh plus 5-10 for storage) | 565 (TLM) | 70% (OH) | 3 yr (JSS: 4 yr) | 1600 (OSA) | 80 (OSA) | transplant | 2 | 7 | no | U, B |
| Bean (lima) | *Phaseolus lunatus* | 50 (MO: 10-15 ft of row at 3 in (bush lima)) | 1.8 (UNL) | 70% (CFR) | 2 yr (UNL: 3 yr) | 160 (SSE) | 10 (SSE) | direct | 2 | 0 | yes | V (derived) |
| Bean (pole) | *Phaseolus vulgaris* | 8 (MO: 3-5 hills, taken as 2 plants per hill) | 3.5 (TLM) | 70% (CFR) | 2 yr (UNL: 3 yr) | 10 (SSE) | 5 (SSE) | direct | 0 | 0 | yes | H, P, V |
| Bean (snap, bush) | *Phaseolus vulgaris* | 100 (MO: 20-30 ft of row at 3 in) | 4 (UNL) | 70% (CFR) | 2 yr (UNL: 3 yr) | 10 (SSE) | 5 (SSE) | direct | 0 | 0 | yes | P, V |
| Beet | *Beta vulgaris* | 60 (MO: 10-20 ft of row at 3 in) | 70 (CSU) | 65% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | direct | -3 | 0 | yes | P, V |
| Broccoli | *Brassica oleracea* | 7.5 (MO: 5-10 plants) | 285 (CSU) | 75% (CFR) | 2 yr (UNL: 3 yr) | 800 (SSE) | 20 (SSE) | transplant | -2 | 3.5 | yes | J, V |
| Brussels sprouts | *Brassica oleracea* | 3.5 (VT: 2-5 plants) | 300 (CSU) | 70% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | transplant | -2 | 5 | yes | J, V |
| Cabbage | *Brassica oleracea* | 4 (MO: 3-5 plants) | 270 (CSU) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | transplant | -4 | 5 | yes | J, V |
| Carrot | *Daucus carota* | 50 (MO: 10-15 ft of row at 3 in) | 775 (CSU) | 55% (CFR) | 2 yr (UNL: 3 yr) | 800 (SSE) | 20 (SSE) | direct | -3 | 0 | yes | P, V |
| Cauliflower | *Brassica oleracea* | 7.5 (MO: 5-10 plants) | 305 (CSU) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | transplant | -2 | 5 | yes | J, V |
| Celery | *Apium graveolens* | 7.5 (USU-celery: 5-10 plants) | 2680 (CSU) | 55% (CFR) | 2 yr (UNL: 3 yr) | 800 (SSE) | 20 (SSE) | transplant | 1 | 11 | no | J |
| Chard (Swiss) | *Beta vulgaris* | 50 (MO: 10-15 ft of row at 3 in) | 53 (CSU) | 65% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | direct | -3 | 0 | yes | P, V |
| Cilantro | *Coriandrum sativum* | — (no per-person figure found) | 70 (TAMU-CIL) | 70% (OH) | 2 yr (JSS: 2.5 yr) | 800 (SSE) | 20 (SSE) | direct | -1.5 | 0 | yes | B |
| Collards | *Brassica oleracea* | 7.5 (MO: 5-10 ft of row at 12 in) | 280 (RUT) | 80% (CFR) | 3 yr (JSS: 4 yr) | 800 (SSE) | 20 (SSE) | transplant | -4 | 5 | yes | J, V |
| Corn (field) | *Zea mays* | 32 (USU: popcorn: 20 ft of row at 7-8 in) | 2.65 (KSU) | 75% (UT) | 2 yr (UNL: 2 yr) | 800 (SSE) | 50 (SSE) | direct | 0 | 0 | no | USU, P |
| Corn (sweet) | *Zea mays* | 48 (MO: 30-50 ft of row at 10 in) | 4.9 (CSU) | 75% (CFR) | 2 yr (UNL: 2 yr) | 800 (SSE) | 50 (SSE) | direct | 0 | 0 | no | P, V |
| Cucumber | *Cucumis sativus* | 8 (MO: 3-5 hills, taken as 2 plants per hill) | 39 (CSU) | 80% (CFR) | 4 yr (UNL: 5 yr) | 800 (SSE) | 5 (SSE) | direct | 2 | 0 | yes | P, V |
| Dill | *Anethum graveolens* | 1.5 (UMASS: 6 plants for a family of four) | 495 (OSU) | 60% (CFR) | 2 yr (JSS: 2.5 yr) | 800 (SSE) | 20 (SSE) | direct | -1.5 | 0 | no | B |
| Eggplant | *Solanum melongena* | 2.5 (MO: 2-3 plants) | 255 (CSU) | 60% (CFR) | 3 yr (UNL: 4 yr) | 300 (SSE) | 5 (SSE) | transplant | 2.5 | 7 | no | J, V |
| Fava bean | *Vicia faba* | — (no extension figure found) | 0.6 (JP) | 75% (CFR) | 2 yr (UNL: 3 yr) | 160 (SSE) | 10 (SSE) | direct | -7 | 0 | yes | B |
| Gourd | *Lagenaria siceraria* | — (no figure found) | 5.7 (JP) | 70% (OH-F) | 4 yr (JSS: 4.5 yr) | 800 (SSE) | 5 (SSE) | direct | 0 | 0 | no | PU-G |
| Kale | *Brassica oleracea* | 19 (MO: 10-15 ft of row at 8 in) | 355 (CSU) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | transplant | -4 | 5 | yes | J, V |
| Kohlrabi | *Brassica oleracea* | 12 (MO: 3-5 ft of row at 4 in) | 325 (CSU) | 75% (CFR) | 2 yr (UNL: 3 yr) | 800 (SSE) | 20 (SSE) | direct | -5 | 0 | yes | P, V |
| Leek | *Allium ampeloprasum* | 22 (VT: 10-12 plants per planting, 2 plantings) | 350 (CSU) | 60% (CFR) | 5 yr (UNL: 6 yr) | 800 (SSE) | 20 (SSE) | transplant | -2 | 9 | yes | J, V |
| Lettuce (head) | *Lactuca sativa* | 15 (MO: head lettuce: 5-10 ft of row at 6 in) | 915 (CSU) | 80% (CFR) | 4 yr (UNL: 5 yr) | 10 (SSE) | 5 (SSE) | transplant | -3.5 | 4.5 | yes | J, V |
| Lettuce (leaf) | *Lactuca sativa* | 30 (MO: leaf lettuce: 5-10 ft of row at 3 in) | 915 (CSU) | 80% (CFR) | 4 yr (UNL: 5 yr) | 10 (SSE) | 5 (SSE) | direct | -3 | 0 | yes | P, B, V |
| Melon (muskmelon) | *Cucumis melo* | 8 (MO: 3-5 hills, taken as 2 plants per hill) | 39 (CSU) | 75% (CFR) | 4 yr (UNL: 5 yr) | 800 (SSE) | 5 (SSE) | transplant | 2 | 3.5 | no | J, V |
| Mustard greens | *Brassica juncea* | 50 (MO: 10-15 ft of row at 3 in) | 565 (RUT) | 75% (CFR) | 3 yr (JSS: 4 yr) | 800 (SSE) | 20 (SSE) | direct | -5 | 0 | yes | P, B, V |
| Okra | *Abelmoschus esculentus* | 7.5 (MO: 5-10 ft of row at 12 in) | 17.6 (CSU) | 50% (CFR) | 2 yr (UNL: 2 yr) | 500 (SSE) | 5 (SSE) | direct | 3 | 0 | no | J, V |
| Onion | *Allium cepa* | 150 (MO: dry onions: 25-50 ft of row at 3 in) | 300 (CSU) | 70% (CFR) | 1 yr (UNL: 1 yr) | 800 (SSE) | 20 (SSE) | transplant | -4 | 9 | no | J, V |
| Pak choi | *Brassica rapa* | 15 (MO: Chinese cabbage: 5-10 ft of row at 6 in) | 365 (JP) | 75% (CFR) | 2 yr (UNL: 3 yr) | 800 (SSE) | 20 (SSE) | transplant | -3 | 5 | yes | P, H, V |
| Parsley | *Petroselinum crispum* | 2.2 (KS: 1-3 ft of row at 10-12 in) | 635 (CSU) | 60% (CFR) | 1 yr (UNL: 1 yr) | 800 (SSE) | 20 (SSE) | transplant | -2.5 | 9.5 | no | U, B |
| Parsnip | *Pastinaca sativa* | 50 (MO: 10-15 ft of row at 3 in) | 240 (CSU) | 60% (CFR) | 1 yr (UNL: 1 yr) | 800 (SSE) | 20 (SSE) | direct | -3 | 0 | no | P |
| Pea (garden) | *Pisum sativum* | 165 (MO: 25-30 ft of row at 2 in) | 7 (CSU) | 80% (CFR) | 2 yr (UNL: 3 yr) | 10 (SSE) | 5 (SSE) | direct | -5 | 0 | no | P, V |
| Pepper (hot) | *Capsicum spp.* | 2.5 (MO: 2-3 plants) | 160 (CSU) | 55% (CFR) | 2 yr (UNL: 2 yr) | 800 (OSA) | 40 (OSA) | transplant | 2 | 8 | no | J, V |
| Pepper (sweet) | *Capsicum annuum* | 2.5 (MO: 2-3 plants) | 160 (CSU) | 55% (CFR) | 2 yr (UNL: 2 yr) | 160 (OSA) | 10 (OSA) | transplant | 2 | 8 | no | J, V |
| Pumpkin | *Cucurbita spp.* | 1 (VT: 1 plant) | 7 (CSU) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 5 (SSE) | direct | 2 | 0 | no | P, V |
| Radish | *Raphanus sativus* | 90 (MO: 5-10 ft of row at 1 in) | 110 (CSU) | 75% (CFR) | 4 yr (UNL: 5 yr) | 800 (SSE) | 20 (SSE) | direct | -5 | 0 | yes | P, V |
| Rutabaga | *Brassica napus* | 15 (VT: 10-20 plants) | 390 (CSU) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 5 (SSE) | direct | -5 | 0 | yes | B, V |
| Scallion (bunching onion) | *Allium fistulosum* | 50 (MO: green onions: 10-15 ft of row at 3 in) | 420 (RUT) | 70% (CFR) | 1 yr (UNL: 1 yr) | — | — | direct | -5 | 0 | yes | B, P |
| Southern pea (cowpea) | *Vigna unguiculata* | 80 (MO: 15-25 ft of row at 3 in) | 8 (TAMU-SP) | 75% (CFR) | 4 yr (JSS: 5 yr) | 10 (SSE) | 10 (SSE) | direct | 1.5 | 0 | no | B, V |
| Spinach | *Spinacia oleracea* | 50 (MO: 10-15 ft of row at 3 in) | 100 (CSU) | 60% (CFR) | 2 yr (UNL: 3 yr) | 800 (SSE) | 20 (SSE) | direct | -5 | 0 | yes | P, V |
| Squash (summer) | *Cucurbita pepo* | 5 (MO: 2-3 hills, taken as 2 plants per hill) | 9 (RUT) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 5 (SSE) | direct | 2 | 0 | yes | P, V |
| Squash (winter) | *Cucurbita spp.* | 8 (MO: 3-5 hills, taken as 2 plants per hill) | 6 (RUT) | 75% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 5 (SSE) | direct | 2 | 0 | no | P, V |
| Sunflower | *Helianthus annuus* | — (no extension figure found) | 13 (KSU) | 70% (OH-F) | 3 yr (JSS: 4 yr) | 800 (SSE) | 20 (SSE) | direct | 0 | 0 | no | UMN |
| Tomatillo | *Physalis philadelphica* | — (no per-person extension figure found) | 645 (JP) | 50% (CFR) | 3 yr (OSB: 3.5 yr) | 800 (SSE) | 20 (SSE) | transplant | 0 | 4.5 | no | UMN, H |
| Tomato | *Solanum lycopersicum* | 7.5 (MO: 5-10 plants) | 355 (CSU) | 75% (CFR) | 2 yr (UNL: 3 yr) | 10 (SSE) | 5 (SSE) | transplant | 1.5 | 5.5 | yes | J, V |
| Turnip | *Brassica rapa* | 25 (MO: roots: 10-15 ft of row at 6 in) | 495 (CSU) | 80% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 20 (SSE) | direct | -5 | 0 | yes | P, V |
| Watermelon | *Citrullus lanatus* | 4 (VT: 2 plants per planting, 2 plantings) | 10.6 (CSU) | 70% (CFR) | 3 yr (UNL: 4 yr) | 800 (SSE) | 5 (SSE) | transplant | 2 | 3.5 | no | J, V |

## Notes on individual crops

- **Crops with no planting target.** Arugula, fava bean, sunflower, tomatillo,
  gourd and cilantro have no per-person amount in any extension source, so
  the target is blank. A garden blog gives 5 arugula, 6 fava, 1 sunflower and
  1 to 2 tomatillo plants per person; those were not used.
- **Scallion.** Neither seed-saving chart covers *Allium fistulosum*, so
  isolation and minimum plants are blank. The bulb onion figures (800 ft, 20
  plants) are for a different species. Its storage life is the onion figure.
- **Pepper.** Split into sweet and hot because the Organic Seed Alliance
  gives them different isolation (160 ft and 800 ft) and minimum plants (10
  and 40). Every other figure is the shared pepper entry. Seed Savers
  Exchange gives one row for all peppers: 300 to 1,600 ft, 5 to 20 plants.
- **Lettuce.** Split into head and leaf. Head lettuce is transplanted, with a
  target of 15 plants; leaf lettuce is direct-sown at 30. Seed figures are the
  shared lettuce entry.
- **Field corn.** The planting target is Utah's popcorn figure. Germination
  is a state popcorn standard, and storage life is the sweet corn figure; no
  source gives either for field corn.
- **Fava bean.** Storage life is the snap bean figure. The seed count is one
  large-seeded variety, not a crop average. The planting date (7 weeks before
  last frost) comes from a seed company only.
- **Sunflower, gourd.** Germination is from flower-seed rules, since the
  vegetable tables omit both. Gourd means bottle gourd (*Lagenaria*).
- **Pak choi.** Planting figures are for Chinese cabbage generally. Seed
  counts vary 2.6-fold between sources. Minnesota treats it as a fall crop
  because spring plantings bolt.
- **Tomatillo.** Germination is the federal "husk tomato" entry. Weeks
  indoors range from 4 to 8 between sources.
- **Arugula.** Storage life ranges from 2 to 6 years between sources.
- **Beans.** No source separates bush from pole for germination, storage or
  seed saving; both use the common bean entry.
- **Lima bean.** No source gives a weeks-from-frost figure. The 2 is derived
  from Virginia's planting dates: its spring window opens about 1.7 weeks
  after the average last frost.
- **Cilantro.** No extension source gives a per-person amount, so it has no
  planting target. Its seed count is disputed: a second Texas A&M sheet gives
  15,000 to 20,000 per ounce against the 2,000 used here, which two seed
  companies support.
- **Lettuce storage.** Storage life ranges from 1 year (CSU) to 5 (UNL).
- **Leek.** The 6-year storage life (UNL) is an outlier; CSU says 2 and
  Johnny's 2 to 3.
- **Onion.** The target is for dry bulb onions.
- **Turnip.** The target is for roots, not greens.
- **Pumpkin.** Missouri's figure has no unit, so Virginia's 1 plant is used.
- **Squash and pumpkin.** These span four species (*C. pepo*, *C. maxima*,
  *C. moschata*, *C. argyrosperma*). Varieties cross only within a species,
  so set the species on each variety.
- **Kale.** Siberian and Russian kales are *Brassica napus*, not
  *B. oleracea*.
- **Eggplant, okra.** Sources disagree on whether these mostly
  self-pollinate; isolation ranges from 50 ft to 1,600 ft.
- **Basil.** Per-person amounts range from 1.5 plants (UMass) to 15 (Utah,
  fresh plus storage). It has no published minimum for viable seed; 80 is the
  Organic Seed Alliance figure for maintaining a variety.
- **Dill.** The amount is UMass's 6 plants for a family of four.
- **Celery, parsnip.** Neither appears in a fall planting table, so fall is
  set to no.
- **Brussels sprouts, rutabaga.** Virginia recommends these for fall only.
- **Sowing method.** Purdue lists chard, kale, collards, lettuce, spinach,
  cucumber, pumpkin and squash as either. Kale, collards and lettuce are set
  to transplant here; the rest to direct.
- **Warm-season "fall" crops.** For beans, cucumber, summer squash and tomato,
  the fall planting is a second summer sowing, not a cool-season crop.
