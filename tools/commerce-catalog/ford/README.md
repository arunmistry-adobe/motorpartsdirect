# MPD Online — Ford category (4 products)

4 products scraped on 2026-12-09 from MPD product pages, all placed in one new category,
**Car Parts › Ford** (`Default Category/Car Parts/Ford`). Same format as the battery and mirror
packages.

| SKU | Product | Brand | Price (inc. VAT) | MPD lists it under | Photos |
|---|---|---|---|---|---|
| TOT213978 | Total 1L QUARTZ INEO ECOB 5W20 | Total | £17.94 | Car Parts › Lubricants & Fluids › Car Engine Oils | 1 |
| ADM52111 | Blueprint OIL FILTER | Blueprint | £8.39 | Car Parts › Filters & Ignition › Filters | 4 |
| ADF122505 | Blueprint CABIN FILTER | Blueprint | £17.94 | Car Parts › Filters & Ignition › Filters | 4 |
| ADBP220117 | Blueprint AIR FILTER | Blueprint | £33.65 | Car Parts › Filters & Ignition › Filters | 4 |

Notes:

- **Brand**: MPD's pages do not name the brand. It comes from the product code (TOT = Total,
  ADM / ADF / ADBP = Blue Print), spelled as in MPD's own brand list ("TOTAL", "BLUEPRINT"), and is
  added to the start of the name (MPD's names are generic, e.g. "OIL FILTER").
- **Price** is MPD's VAT-inclusive price (the store enters catalog prices including tax).
- **Description**: the pages have no written description; it says where MPD lists the part and
  the product code.
- **Category**: under Car Parts so the site search (limited to Car Parts and Towing & Travel)
  shows them without a code change.

## Files

| File | Use |
|---|---|
| `products.csv` | **Import this one** (Products, Add/Update). |
| `mpd-ford-images.zip` | **Upload to AEM Assets**: 13 photos (600×600, folder `mpd-ford-images/`) plus `image-mapping.csv`. |
| `aem-assets-metadata-import.csv` | AEM Assets metadata import linking the photos to their SKUs, for `/content/dam/mpd/`. |
| `image-mapping.csv`, `source-reference.csv`, `summary.json` | Photo list, source URLs and ex-VAT prices, counts (no problems). |
| `scraped-products.json`, `source-urls.txt`, `overrides.json` | Raw scrape, its URLs, and the build settings (category, brand by product code). |

## Steps

1. **Brand options**: Stores → Attributes → Product → `brand` → Manage Options: add **Total** and **Blueprint**. Save.
2. **Import**: System → Data Transfer → Import, Products, Add/Update, `products.csv`, Check Data, Import. Creates **Ford** under Car Parts.
3. **Shared catalog**: Catalog → Shared Catalogs → Default (General) → Set Pricing and Structure: tick the new **Ford** category and the 4 products, save.
4. **Photos**: upload the unzipped photos into `/content/dam/mpd/` in AEM Assets, then run the metadata import with `aem-assets-metadata-import.csv`.

Rebuild: `node ../scripts/scrape-vehicle-parts.cjs <playwright-module> source-urls.txt scraped-products.json`, `node ../scripts/build-vehicle-parts-import.cjs scraped-products.json . ../images/gs501-1.png overrides.json`, `node ../scripts/build-aem-metadata-import.cjs image-mapping.csv /content/dam/mpd aem-assets-metadata-import.csv`.
