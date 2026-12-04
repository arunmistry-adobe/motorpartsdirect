# MPD Online — Adobe Commerce product import package

Scraped from https://www.mpdonline.co.uk/ on 2026-12-03:

- 117 GS Yuasa car batteries (https://www.mpdonline.co.uk/brandlist/gs-yuasa-0/car-batteries-bats-el, 7 listing pages)
- 1 Lucas leisure battery, LL22 (https://www.mpdonline.co.uk/product/leisure-batteries-ac9-6/lucas-premium-leisure-battery-ll22/LL22)

## Files

| File | Use |
|---|---|
| `products-image-urls.csv` | **Import this one if your Commerce instance can fetch images by URL** (Adobe Commerce as a Cloud Service, or any instance without server file access). Image columns hold the source image URLs on mpdonline.co.uk. |
| `products.csv` | Same products, but image columns hold file names from `images/`. Use with an import that points at an images directory (on-premise / PaaS: copy `images/` to `var/import/images` and set *Images File Directory* to `images`). |
| `images/` | 604 product images (600×600 where available), named `<sku>-<n>.jpg`. The first image is the base, small and thumbnail image. |
| `specifications.csv` | 1,325 technical specification rows (`sku, attribute, value, source`). Not imported by the product CSV; use it to create product attributes later if you want filterable specs. `source` says whether a value came from the source spec table or was derived from the product name. |
| `source-reference.csv` | One row per product with the source URL and the source inc-VAT price, for checking. |
| `summary.json` | Counts and any problems found while building (none). |

## Before importing

1. **Categories.** The CSV assigns products to:
   - `Default Category/Car Parts/Electrical/Car batteries` (117 products)
   - `Default Category/Towing & Travel/Leisure Batteries` (LL22)

   The import creates missing categories. The storefront listing page filters on the category's **URL path**, which will be `car-parts/electrical/car-batteries` with default URL keys. Tell the site team the final path so the PLP's `urlPath` setting can be updated.
2. **Website code.** `product_websites` is `base` (the code in the storefront's `config.json`). Change it if your website code differs.
3. **Prices and tax.** `price` is MPD's **ex-VAT** price. MPD shows prices including 20% UK VAT. Set the store's tax so catalog prices are entered excluding tax and displayed including tax (UK VAT 20%), and products use the tax class `Taxable Goods`.
4. **Stock.** Every product is in stock on the source. `qty` is a placeholder of 100; MPD's branch stock levels are not included.

## Import

Commerce Admin → **System → Data Transfer → Import**:

- Entity type: **Products**
- Import behavior: **Add/Update**
- Field separator `,`, multiple value separator `,`
- Select `products-image-urls.csv` (or `products.csv` with the images directory)
- **Check Data**, then **Import**

After import, reindex if your instance needs it. The storefront reads products from Catalog Service, which can take a few minutes up to an hour to pick up new products.

## Known limitations

- 65 products have no description or spec table on the source. Their description is the product name plus the voltage, capacity and CCA parsed from the name (`source` = "derived from product name" in `specifications.csv`). 3 products (a battery configurator, an auxiliary AGM battery and a terminal adaptor pack) only have their name.
- SKUs are MPD's product codes. 12 contain characters such as `(`, `)` or `+` (e.g. `GSYTZ7V(WC)`); Commerce accepts them, but the storefront lowercases and simplifies SKUs in product page URLs.
- Vehicle fitment data (which battery fits which car) is not on these pages and is not included.
- Images are MPD's own product photography and brand imagery; confirm usage rights before going live.
