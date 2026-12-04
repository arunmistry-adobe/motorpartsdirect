// Build an Adobe Commerce product import package from scraped MPD product data.
// Usage: node build-commerce-import.cjs <rawDir> <packageDir>
// Writes: products.csv (image columns = file names, for an import with an images directory),
//         products-image-urls.csv (image columns = source URLs, for import by URL),
//         specifications.csv (one row per product per spec), images/, summary.json
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [rawDir, pkgDir] = process.argv.slice(2);
const products = JSON.parse(fs.readFileSync(path.join(rawDir, 'products.json'), 'utf8'));
fs.mkdirSync(path.join(pkgDir, 'images'), { recursive: true });

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
const money = (v) => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(/[^0-9.]/g, '')));
const decode = (s) => (s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const stripStyles = (html) => html.replace(/\sstyle="[^"]*"/gi, '').replace(/\sclass="[^"]*"/gi, '');

const rows = [];
const urlRows = [];
const specRows = [];
const problems = [];
const seenUrlKeys = new Set();
const categoryPaths = new Set();

products.forEach((p) => {
  if (p.error) { problems.push({ url: p.url, problem: p.error }); return; }
  const ld = p.jsonLd || {};
  const tile = p.tile || {};
  const sku = (ld.sku || p.productCode || tile.code || '').trim();
  if (!sku) { problems.push({ url: p.url, problem: 'no SKU' }); return; }
  const name = (p.title || ld.name || tile.name || '').trim();

  // Prices: Commerce stores one base price; MPD prices are shown inc. 20% VAT.
  const inc = money(p.priceIncVat) ?? money(tile.priceIncVat) ?? money(ld.offers?.price);
  let ex = money(p.priceExVat) ?? money(tile.priceExVat);
  if (ex === null && inc !== null) ex = Math.round((inc / 1.2) * 100) / 100;
  if (ex === null) problems.push({ sku, problem: 'no price' });

  // Category from the breadcrumb (without the product itself).
  const crumbs = (p.breadcrumb || []).filter((c) => c.toUpperCase() !== name.toUpperCase());
  const category = ['Default Category', ...crumbs].join('/');
  categoryPaths.add(category);

  // url_key from the MPD product URL slug (unique per product).
  const parts = new URL(p.url).pathname.split('/').filter(Boolean);
  let urlKey = (parts[parts.length - 2] || sku).toLowerCase();
  if (seenUrlKeys.has(urlKey)) urlKey = `${urlKey}-${sku.toLowerCase()}`;
  seenUrlKeys.add(urlKey);

  // Description: page HTML (spec table included), without inline styles.
  let description = p.descriptionHtml || decode(ld.description) || '';
  description = stripStyles(description).replace(/<strong>About this [^<]*<\/strong>\s*/i, '').trim();
  let summary = (description.match(/<h[2-4][^>]*>([^<]+)<\/h[2-4]>/i) || [])[1] || name;

  // Specs (page table first, JSON-LD additionalProperty as fallback).
  const specs = { ...(p.specs || {}) };
  (ld.additionalProperty || []).forEach((a) => { if (a?.name && a?.value && !specs[a.name]) specs[a.name] = String(a.value); });
  const specSource = Object.keys(specs).length ? 'source spec table' : 'derived from product name';
  if (!Object.keys(specs).length) {
    // No spec table on the source page: derive the ratings the product name states (e.g. "12V 110AH 925A").
    const v = name.match(/\b(\d+(?:\.\d+)?)\s*V\b/i);
    const ah = name.match(/\b(\d+(?:\.\d+)?)\s*AH\b/i);
    const cca = name.match(/\b(\d+)\s*A\b(?!H)/i);
    if (v) specs['Voltage (V)'] = v[1];
    if (ah) specs['Capacity (Ah)'] = ah[1];
    if (cca) specs['Cold cranking (CCA, EN) A'] = cca[1];
  }
  Object.entries(specs).forEach(([k, val]) => specRows.push({ sku, attribute: k, value: val, source: specSource }));
  if (!description && Object.keys(specs).length) {
    const rowsHtml = Object.entries(specs).map(([k, val]) => `<tr><td>${k}</td><td>${val}</td></tr>`).join('');
    description = `<p>${name}</p><table><tbody>${rowsHtml}</tbody></table>`;
    summary = name;
  }
  if (!description) description = `<p>${name}</p>`;
  const weightSpec = Object.entries(specs).find(([k]) => /^weight/i.test(k));
  const weight = weightSpec ? Number(String(weightSpec[1]).replace(/[^0-9.]/g, '')) || null : null;
  // Every product scraped from a brand listing tile belongs to that brand (the GS Yuasa list).
  const LISTING_BRAND = 'GS Yuasa';
  const brand = specs.Brand || ld.brand?.name || (typeof ld.brand === 'string' ? ld.brand : null)
    || (p.tile ? LISTING_BRAND : null) || (/\bGS\b/.test(name) ? 'GS Yuasa' : null);

  // Images: gallery (600x600) > JSON-LD images > main image > listing thumbnail.
  const ldImages = Array.isArray(ld.image) ? ld.image : (ld.image ? [ld.image] : []);
  // The 216x144 listing thumbnail duplicates the main photo; use it only when nothing larger exists.
  let imageUrls = [...new Set([...(p.gallery || []), ...ldImages, p.mainImage].filter(Boolean)
    .map((u) => u.replace('/products/352x352/', '/products/600x600/')))];
  if (!imageUrls.length && tile.thumbnail) imageUrls = [tile.thumbnail];
  const files = [];
  imageUrls.forEach((u, i) => {
    const ext = (path.extname(new URL(u).pathname) || '.jpg').toLowerCase();
    const file = `${sku.toLowerCase()}-${i + 1}${ext}`;
    const dest = path.join(pkgDir, 'images', file);
    if (!fs.existsSync(dest)) {
      try {
        execFileSync('curl', ['-sSfL', '--max-time', '30', '-o', dest, u]);
      } catch (e) {
        problems.push({ sku, problem: `image download failed: ${u}` });
        return;
      }
    }
    files.push({ file, url: u });
  });
  if (!files.length) problems.push({ sku, problem: 'no images' });

  const inStock = /in stock/i.test(p.stock || tile.stock || '') || /InStock|in_stock/i.test(String(ld.offers?.availability || p.microdata?.availability || ''));
  const base = {
    sku,
    store_view_code: '',
    attribute_set_code: 'Default',
    product_type: 'simple',
    categories: category,
    product_websites: 'base',
    name,
    description,
    short_description: summary,
    weight: weight ?? '',
    product_online: 1,
    tax_class_name: 'Taxable Goods',
    visibility: 'Catalog, Search',
    price: ex ?? '',
    url_key: urlKey,
    meta_title: name,
    meta_description: `${brand ? `${brand} ` : ''}${name}. Stock code ${sku}.`,
    base_image_label: name,
    small_image_label: name,
    thumbnail_image_label: name,
    qty: inStock ? 100 : 0,
    is_in_stock: inStock ? 1 : 0,
    source_url: p.url,
    price_inc_vat_on_source: inc ?? '',
    brand: brand || '',
    // Custom attributes for the Commerce import: attribute code "brand" (must exist and be in the
    // Default attribute set; for a dropdown attribute the option labels must exist first).
    additional_attributes: brand ? `brand=${brand}` : '',
  };
  const withImages = (pick) => ({
    ...base,
    base_image: files[0] ? pick(files[0]) : '',
    small_image: files[0] ? pick(files[0]) : '',
    thumbnail_image: files[0] ? pick(files[0]) : '',
    additional_images: files.slice(1).map(pick).join(','),
  });
  rows.push(withImages((f) => f.file));
  urlRows.push(withImages((f) => f.url));
});

// Remove image files no product row references (e.g. from an earlier build).
const referenced = new Set(rows.flatMap((r) => [r.base_image, ...String(r.additional_images || '').split(',')]).filter(Boolean));
fs.readdirSync(path.join(pkgDir, 'images')).forEach((f) => {
  if (!referenced.has(f)) fs.unlinkSync(path.join(pkgDir, 'images', f));
});

const cols = ['sku', 'store_view_code', 'attribute_set_code', 'product_type', 'categories', 'product_websites', 'name',
  'description', 'short_description', 'weight', 'product_online', 'tax_class_name', 'visibility', 'price', 'url_key',
  'meta_title', 'meta_description', 'base_image', 'base_image_label', 'small_image', 'small_image_label',
  'thumbnail_image', 'thumbnail_image_label', 'additional_images', 'qty', 'is_in_stock', 'additional_attributes'];
// products.csv has no image columns: with the AEM Assets integration (Adobe Commerce as a
// Cloud Service), product images live in AEM Assets and link to products by SKU, so the
// product import must not carry image files or URLs.
const imageCols = ['base_image', 'base_image_label', 'small_image', 'small_image_label',
  'thumbnail_image', 'thumbnail_image_label', 'additional_images'];
fs.writeFileSync(path.join(pkgDir, 'products.csv'), toCsv(rows, cols.filter((c) => !imageCols.includes(c))));
fs.writeFileSync(path.join(pkgDir, 'products-image-urls.csv'), toCsv(urlRows, cols));

// Image mapping for AEM Assets: one row per image file with the SKU, Commerce roles and
// position to set in the asset's Commerce metadata. The first image of a product gets the
// image, small_image and thumbnail roles; the rest are gallery images.
const mappingRows = [];
rows.forEach((r) => {
  [r.base_image, ...String(r.additional_images || '').split(',')].filter(Boolean).forEach((file, i) => {
    mappingRows.push({
      file,
      sku: r.sku,
      roles: i === 0 ? 'image,small_image,thumbnail' : '',
      position: i + 1,
      alt_text: r.name,
      product_name: r.name,
    });
  });
});
fs.writeFileSync(path.join(pkgDir, 'image-mapping.csv'),
  toCsv(mappingRows, ['file', 'sku', 'roles', 'position', 'alt_text', 'product_name']));
fs.writeFileSync(path.join(pkgDir, 'specifications.csv'), toCsv(specRows, ['sku', 'attribute', 'value', 'source']));
fs.writeFileSync(path.join(pkgDir, 'source-reference.csv'),
  toCsv(rows, ['sku', 'name', 'brand', 'price', 'price_inc_vat_on_source', 'is_in_stock', 'categories', 'url_key', 'source_url']));

const summary = {
  products: rows.length,
  scraped: products.length,
  categories: [...categoryPaths],
  images: fs.readdirSync(path.join(pkgDir, 'images')).length,
  specRows: specRows.length,
  inStock: rows.filter((r) => r.is_in_stock === 1).length,
  problems,
};
fs.writeFileSync(path.join(pkgDir, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, problems: problems.slice(0, 15), problemCount: problems.length }, null, 2));
