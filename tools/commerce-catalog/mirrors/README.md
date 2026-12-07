# MPD Online — mirrors (Ford Fiesta 1.0 petrol 2015)

10 products scraped on 2026-12-07 from MPD's Mirrors category for a 2015 Ford Fiesta 1.0 petrol
(https://www.mpdonline.co.uk/ford-fiesta-1.0-petrol-2015/catalogue/mirrors-mira-bo, 15 products):
a mix of 3 mirror glasses, 2 mirror covers, 2 mirror indicator lamps and 3 complete door mirrors.
Same format as the battery package one level up.

| SKU | Product | Price (inc. VAT) |
|---|---|---|
| SUMSRG-958 | Summit MIRROR GLASS (Left Hand) | £17.72 |
| TRUMG3969 | Trupart MIRROR GLASS (Left Hand) | £26.86 |
| TRUMG3966 | Trupart MIRROR GLASS (Right Hand) | £27.84 |
| TRUMC3966 | Trupart MIRROR COVER (Right Hand) | £29.03 |
| TRUMC3967 | Trupart MIRROR COVER (Left Hand) | £29.03 |
| TRUMSP3966 | Trupart DOOR MIRROR INDICATOR (Right Hand) | £31.48 |
| TRUMSP3967 | Trupart DOOR MIRROR INDICATOR (Left Hand) | £31.48 |
| TRUMM4029 | Trupart DOOR MIRROR (Left Hand) | £97.00 |
| TRUMM4002 | Trupart DOOR MIRROR (Right Hand) | £112.04 |
| TRUMM4003 | Trupart DOOR MIRROR (Left Hand) | £112.04 |

## Files

| File | Use |
|---|---|
| `products.csv` | **Import this one.** The 10 products, same columns as the battery `products.csv` (no image columns). Category `Default Category/Car Parts/Body & Trim/Mirrors`. `price` is MPD's **VAT-inclusive** price, because the store now enters catalog prices including tax. `additional_attributes` sets `brand` (Trupart or Summit). |
| `mpd-mirror-images.zip` | **Upload to AEM Assets.** 10 product photos (600×600, folder `mpd-mirror-images/`) plus `image-mapping.csv`. |
| `aem-assets-metadata-import.csv` | AEM Assets metadata import linking each photo to its SKU, for assets in `/content/dam/mpd/` (same folder and format as the battery images). |
| `image-mapping.csv` | One row per photo: `file, sku, roles, position, alt_text, product_name`. |
| `source-reference.csv` | Source URL, ex-VAT price, vehicle fitted, for checking. |
| `scraped-products.json`, `source-urls.txt` | Raw scrape and the product pages it came from. |
| `summary.json` | Counts and problems (none). |

## Steps

1. **Brand options.** Stores → Attributes → Product → `brand` → **Manage Options**: add **Trupart** and **Summit** (the import does not create dropdown options). Save.
2. **Import products.** System → Data Transfer → Import: Entity Type **Products**, Import Behavior **Add/Update**, select `products.csv`, **Check Data**, **Import**. The import creates the categories **Body & Trim** and **Mirrors** under Car Parts.
3. **Make them visible.** As with the batteries, B2B shared catalogs hide products that are not in them: Catalog → Shared Catalogs → Default (General) → **Set Pricing and Structure**, tick the new Body & Trim / Mirrors categories (and products), save. Check the new categories allow browsing for all customer groups if category permissions are on.
4. **Images.** Unzip `mpd-mirror-images.zip` and upload the photos into `/content/dam/mpd/` in AEM Assets (the same folder as the battery photos), then run the AEM Assets metadata import with `aem-assets-metadata-import.csv`.
5. Wait for indexing, then search the storefront for "mirror".

Rebuild: `node ../scripts/scrape-vehicle-parts.cjs <playwright-module> source-urls.txt scraped-products.json`, then `node ../scripts/build-vehicle-parts-import.cjs scraped-products.json . ../images/gs501-1.png` and `node ../scripts/build-aem-metadata-import.cjs image-mapping.csv /content/dam/mpd aem-assets-metadata-import.csv`.

## Limitations

- The parts fit the vehicle shown in each description (Fiesta 1.0 EcoBoost 100 MK 7 B299, 2012-2018). Vehicle fitment is not a filter in Commerce; it is only in the description.
- MPD's pages have no written description; the description is built from the fitment details.
- `qty` is a placeholder of 100 (all in stock on the source).
- Images are MPD / Trupart / Summit product photography; confirm usage rights before going live.
