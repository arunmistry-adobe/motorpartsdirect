/* eslint-disable no-console -- command-line helper */
// Build a Commerce product import package from scraped MPD vehicle-part pages
// (scrape-vehicle-parts.cjs output), in the same format as the battery package.
// Usage: node build-vehicle-parts-import.cjs <products.json> <packageDir> [placeholder-image]
//   [overrides.json]
// overrides.json (optional, all keys optional):
//   { "category": "Car Parts/Ford",              put every product in this category instead of
//                                                 the MPD breadcrumb (under Default Category)
//     "brandBySkuPrefix": { "TOT": "Total" },    brand from the SKU's prefix (longest match), for
//                                                 pages whose name does not start with the brand
//     "brandInName": true }                      prefix the brand to names that lack it
// Writes into packageDir: products.csv, image-mapping.csv, source-reference.csv, images/,
// summary.json. Run build-aem-metadata-import.cjs on image-mapping.csv afterwards.
//
// Differences from build-commerce-import.cjs (batteries):
// - price is MPD's VAT-inclusive price: the store enters catalog prices including tax
//   (Stores > Configuration > Sales > Tax > Catalog Prices: Including Tax).
// - brand is the first word of the product name (e.g. "Trupart DOOR MIRROR (Left Hand)").
// - the description is built from the page's fitment details (vehicle, engine codes, notes),
//   as these pages have no written description.
// - the SKU is MPD's product code from the URL (e.g. TRUMM4029), and url_key is the name plus
//   the SKU, because MPD's own URL slug is generic ("mirror", "mirror-glass").
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const [productsFile, pkgDir, placeholder, overridesFile] = process.argv.slice(2);
const products = JSON.parse(fs.readFileSync(productsFile, 'utf8'));
const overrides = overridesFile ? JSON.parse(fs.readFileSync(overridesFile, 'utf8')) : {};
const brandPrefixes = Object.keys(overrides.brandBySkuPrefix || {})
  .sort((a, b) => b.length - a.length);
fs.mkdirSync(path.join(pkgDir, 'images'), { recursive: true });

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows, cols) => `${[cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n')}\n`;
const money = (v) => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(/[^0-9.]/g, '')));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slug = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dedupeList = (v) => [...new Set(String(v).split(',').map((s) => s.trim()).filter(Boolean))].join(', ');
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');
const placeholderMd5 = placeholder && fs.existsSync(placeholder) ? md5(placeholder) : null;

const rows = [];
const mappingRows = [];
const problems = [];
const categories = new Set();

products.forEach((p) => {
  if (p.error) { problems.push({ url: p.url, problem: p.error }); return; }
  const sku = new URL(p.url).pathname.split('/').filter(Boolean).pop().toUpperCase();
  const sourceName = (p.title || '').trim();
  const prefix = brandPrefixes.find((pre) => sku.startsWith(pre.toUpperCase()));
  const brand = prefix ? overrides.brandBySkuPrefix[prefix] : (sourceName.split(/\s+/)[0] || '');
  const hasBrand = sourceName.toUpperCase().startsWith(brand.toUpperCase());
  const name = overrides.brandInName && brand && !hasBrand ? `${brand} ${sourceName}` : sourceName;
  const inc = money(p.priceIncVat);
  const ex = money(p.priceExVat);
  if (inc === null) problems.push({ sku, problem: 'no price' });
  if (inc !== null && ex !== null && Math.abs(inc / 1.2 - ex) > 0.02) problems.push({ sku, problem: `price ${inc} is not ${ex} + 20%` });

  // Category: MPD breadcrumb without the product, under Car Parts (shown as "..." on the page).
  const crumbs = (p.breadcrumb || []).filter((c) => c.toUpperCase() !== sourceName.toUpperCase());
  if (crumbs[0] !== 'Car Parts') crumbs.unshift('Car Parts');
  const categoryPath = overrides.category ? overrides.category.split('/') : crumbs;
  const category = ['Default Category', ...categoryPath].join('/');
  categories.add(category);

  // Description from the fitment details.
  const fitment = (p.fitment || []).map(([k, v]) => [k, /engine code|bhp/i.test(k) ? dedupeList(v) : v]);
  const partDescription = (fitment.find(([k]) => k === 'Description') || [])[1] || '';
  const notes = fitment.filter(([k]) => /^Note/i.test(k)).map(([, v]) => v);
  const tableRows = fitment.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
  const description = [
    `<p>${esc(name)}${partDescription ? ` &ndash; ${esc(partDescription)}` : ''}.</p>`,
    p.fitsVehicle ? `<p><strong>Fits:</strong> ${esc(p.fitsVehicle)}</p>` : '',
    tableRows ? `<table><tbody>${tableRows}</tbody></table>` : '',
    // pages without fitment details (not vehicle-scoped): say where MPD lists the part
    !tableRows && crumbs.length ? `<p>${esc(crumbs.join(' › '))}. Product code ${esc(sku)}.</p>` : '',
  ].join('');
  const shortDescription = [partDescription || name, ...notes].join(', ');

  // Image: 600x600 version of the main photo (plus any gallery images).
  const imageUrls = [...new Set([p.mainImage, ...(p.gallery || [])].filter(Boolean)
    .map((u) => u.replace('/products/352x352/', '/products/600x600/')))];
  const files = [];
  imageUrls.forEach((u, i) => {
    const file = `${sku.toLowerCase()}-${i + 1}${(path.extname(new URL(u).pathname) || '.jpg').toLowerCase()}`;
    const dest = path.join(pkgDir, 'images', file);
    try {
      if (!fs.existsSync(dest)) execFileSync('curl', ['-sSfL', '--max-time', '30', '-o', dest, u]);
    } catch (e) {
      problems.push({ sku, problem: `image download failed: ${u}` });
      return;
    }
    if (placeholderMd5 && md5(dest) === placeholderMd5) {
      problems.push({ sku, problem: `${file} is MPD's "no image" placeholder, left out` });
      fs.unlinkSync(dest);
      return;
    }
    files.push(file);
  });
  if (!files.length) problems.push({ sku, problem: 'no images' });
  files.forEach((file, i) => mappingRows.push({
    file, sku, roles: i === 0 ? 'image,small_image,thumbnail' : '', position: i + 1, alt_text: name, product_name: name,
  }));

  const inStock = /in stock/i.test(p.stock || '');
  rows.push({
    sku,
    store_view_code: '',
    attribute_set_code: 'Default',
    product_type: 'simple',
    categories: category,
    product_websites: 'base',
    name,
    description,
    short_description: shortDescription,
    weight: '',
    product_online: 1,
    tax_class_name: 'Taxable Goods',
    visibility: 'Catalog, Search',
    price: inc ?? '',
    url_key: `${slug(name)}-${sku.toLowerCase()}`,
    meta_title: name,
    meta_description: `${name}. Fits ${p.fitsVehicle || 'selected vehicles'}. Stock code ${sku}.`,
    qty: inStock ? 100 : 0,
    is_in_stock: inStock ? 1 : 0,
    additional_attributes: brand ? `brand=${brand}` : '',
    // reference only (not imported)
    brand,
    price_ex_vat_on_source: ex ?? '',
    fits_vehicle: p.fitsVehicle || '',
    source_url: p.url,
  });
});

// Same columns as the battery products.csv (no image columns: images come from AEM Assets).
const cols = ['sku', 'store_view_code', 'attribute_set_code', 'product_type', 'categories', 'product_websites',
  'name', 'description', 'short_description', 'weight', 'product_online', 'tax_class_name', 'visibility', 'price',
  'url_key', 'meta_title', 'meta_description', 'qty', 'is_in_stock', 'additional_attributes'];
fs.writeFileSync(path.join(pkgDir, 'products.csv'), toCsv(rows, cols));
fs.writeFileSync(
  path.join(pkgDir, 'image-mapping.csv'),
  toCsv(mappingRows, ['file', 'sku', 'roles', 'position', 'alt_text', 'product_name']),
);
fs.writeFileSync(path.join(pkgDir, 'source-reference.csv'), toCsv(rows, ['sku', 'name', 'brand', 'price',
  'price_ex_vat_on_source', 'is_in_stock', 'categories', 'url_key', 'fits_vehicle', 'source_url']));

const summary = {
  products: rows.length,
  brands: [...new Set(rows.map((r) => r.brand))],
  categories: [...categories],
  images: mappingRows.length,
  inStock: rows.filter((r) => r.is_in_stock === 1).length,
  problems,
};
fs.writeFileSync(path.join(pkgDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
