# MPD Online — Adobe Commerce product import package

Scraped from https://www.mpdonline.co.uk/ on 2026-12-03:

- 117 GS Yuasa car batteries (https://www.mpdonline.co.uk/brandlist/gs-yuasa-0/car-batteries-bats-el, 7 listing pages)
- 1 Lucas leisure battery, LL22 (https://www.mpdonline.co.uk/product/leisure-batteries-ac9-6/lucas-premium-leisure-battery-ll22/LL22)

Added later, each in its own folder with its own README:

- `mirrors/` (2026-12-07): 10 Trupart and Summit mirror parts for a 2015 Ford Fiesta 1.0 petrol, with VAT-inclusive prices.
- `ford/` (2026-12-09): 4 Total and Blueprint service parts (oil, oil filter, cabin filter, air filter) in a new Car Parts › Ford category.

## Files

| File | Use |
|---|---|
| `products.csv` | **Import this one.** All 118 products with **no image columns**: on Adobe Commerce as a Cloud Service with the AEM Assets integration, product images live in AEM Assets and are linked to products by SKU (see *Images in AEM Assets* below). Includes the `brand` attribute (see *Brand attribute*). |
| `products-price-inc-vat.csv` | `sku`, `attribute_set_code`, `product_type` and `price` = MPD's VAT-inclusive price, for stores that enter catalog prices including tax (see *VAT-inclusive prices*). |
| `products-brand-update.csv` | `sku`, `attribute_set_code`, `product_type` (required by the importer even for updates) and `brand`, to add the brand to products already loaded. |
| `mpd-product-images.zip` | **Upload to AEM Assets.** The 604 product images (folder `mpd-product-images/`) plus `image-mapping.csv`. |
| `image-mapping.csv` | One row per image: `file, sku, roles, position, alt_text, product_name`. The values to set in each asset's Commerce metadata. |
| `images/` | The same 604 images unzipped (600×600 where available), named `<sku>-<n>.jpg`. |
| `products-image-urls.csv` | Legacy only: the same products with image columns holding the source image URLs on mpdonline.co.uk. **Do not use with the AEM Assets integration** (the import rejects them); kept for Commerce instances that manage images themselves. |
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
- Select `products.csv`
- **Check Data**, then **Import**

After import, reindex if your instance needs it. The storefront reads products from Catalog Service, which can take a few minutes up to an hour to pick up new products.

## Brand attribute (for a Brand filter)

`products.csv` sets a `brand` attribute on every product through the `additional_attributes` column (`brand=GS Yuasa` for the 117 GS Yuasa batteries, `brand=Lucas` for LL22). `products-brand-update.csv` holds only `sku` and that column, to update products that are already loaded without touching anything else.

Before importing either file:

1. **Stores → Attributes → Product**: open the attribute with code `brand` (create it if missing). If it is a **Dropdown**, add the options **GS Yuasa** and **Lucas** (the import does not create dropdown options); a **Text Field** needs nothing.
2. **Stores → Attributes → Attribute Set → Default**: make sure `brand` is in the set.
3. In the attribute's **Storefront Properties**, make it usable in search / filterable, then add **Brand** as a facet in the search settings (**AI Product Discovery**).

Then import `products-brand-update.csv` with **Add/Update**.

## VAT-inclusive prices (UK VAT 20%)

`products.csv` loads MPD's **ex-VAT** prices. The storefront's listing and product pages show the price exactly as stored (Catalog Service), so they then show ex-VAT prices while MPD shows prices including VAT. To show MPD's prices everywhere (e.g. £115.99 for GSSMF027), store prices **including** VAT and let Commerce work out the VAT inside them:

1. **Stores → Taxes**: a tax rate `UK VAT 20%` (United Kingdom, post code `*`, 20) and a tax rule using it for **Retail Customer** and **Taxable Goods**.
2. **Stores → Configuration → Sales → Tax**:
   - Calculation Settings → **Catalog Prices: Including Tax**; Shipping Prices as preferred.
   - Default Tax Destination Calculation → Default Country **United Kingdom**.
   - Price Display Settings and Shopping Cart Display Settings → **Including Tax**; Include Tax In Order Total **Yes**.
   - Tax Classes → Tax Class for Shipping **Taxable Goods** (VAT on delivery).
3. Import `products-price-inc-vat.csv` (**Add/Update**): `sku`, `store_view_code`, `attribute_set_code`, `product_type` (required by the importer) and `price` = MPD's VAT-inclusive price (`price_inc_vat_on_source` in `source-reference.csv`). Rebuild it with `node scripts/build-price-update.cjs source-reference.csv products-price-inc-vat.csv`.

Do both: importing the file without setting Catalog Prices to Including Tax adds 20% on top of the VAT-inclusive prices.

## Images in AEM Assets

With the AEM Assets integration, an image appears on a product once its asset carries the Commerce metadata (the **Commerce** tab the integration adds to assets):

| Field | Property | Value from `image-mapping.csv` |
|---|---|---|
| Eligible for Commerce | `commerce:isCommerce` | yes, for every image |
| Product Data (SKUs) | `commerce:skus` | `sku` |
| Roles | `commerce:roles` | `roles` (`image,small_image,thumbnail` on each product's first image; gallery images have none) |
| Positions | `commerce:positions` | `position` (1 = main image) |
| Alt text | `commerce:altTextValues` | `alt_text` |

1. Unzip `mpd-product-images.zip` and upload the `mpd-product-images` folder to AEM Assets.
2. Set the Commerce metadata on one product's images by hand (e.g. `GSSMF027`: `gssmf027-1.jpg` … `gssmf027-9.jpg`), publish them to Commerce as the integration requires, and check they appear on that product.
3. Set the rest in bulk with AEM Assets' metadata import, using `aem-assets-metadata-import.csv`: 604 rows for assets in `/content/dam/mpd/`, in the format of a working AEM Commerce metadata import (`assetPath,commerce:isCommerce,commerce:skus,commerce:roles,commerce:positions`, CRLF line endings, roles separated by `;`, values case-sensitive). Each product's first image gets `image;small_image;thumbnail` and position 1; the others get no roles and positions 2, 3, …. To use another DAM folder, rebuild it with `node scripts/build-aem-metadata-import.cjs image-mapping.csv <dam-folder> aem-assets-metadata-import.csv`.

### Placeholder images

41 products have only MPD's own "NO IMAGE AVAILABLE" picture (MPD has no photo for them). `aem-assets-placeholders-not-for-commerce.csv` sets `commerce:isCommerce` to `no` on those 41 assets (listed in `placeholder-images.txt`), so they drop off their products; import it with AEM Assets' metadata import like the main file. `aem-assets-metadata-import.csv` now leaves them out (563 rows), so a re-run doesn't link them again. Rebuild both with `node scripts/detect-placeholder-images.cjs images images/gs501-1.png /content/dam/mpd aem-assets-placeholders-not-for-commerce.csv placeholder-images.txt` and `node scripts/build-aem-metadata-import.cjs image-mapping.csv /content/dam/mpd aem-assets-metadata-import.csv placeholder-images.txt`.

Files are named `<sku in lower case>-<position>.jpg`; 12 SKUs with characters such as `(`, `)` or `+` keep them in lower case in the file name (e.g. `gsytz7v(wc)-1.jpg`), so match on the `sku` column rather than the file name.

## Known limitations

- 65 products have no description or spec table on the source. Their description is the product name plus the voltage, capacity and CCA parsed from the name (`source` = "derived from product name" in `specifications.csv`). 3 products (a battery configurator, an auxiliary AGM battery and a terminal adaptor pack) only have their name.
- SKUs are MPD's product codes. 12 contain characters such as `(`, `)` or `+` (e.g. `GSYTZ7V(WC)`); Commerce accepts them, but the storefront lowercases and simplifies SKUs in product page URLs.
- Vehicle fitment data (which battery fits which car) is not on these pages and is not included.
- Images are MPD's own product photography and brand imagery; confirm usage rights before going live.
