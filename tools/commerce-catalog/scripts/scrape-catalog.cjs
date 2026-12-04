// Scrape the MPD GS Yuasa car-battery listing (all pages) plus extra product URLs into JSON.
// Usage: NODE_OPTIONS="--require /tmp/nav-tools/consent-preload.cjs" \
//   node scrape-catalog.cjs <playwright-module> <outDir>
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.argv[2]);

const OUT = process.argv[3];
const ORIGIN = 'https://www.mpdonline.co.uk';
const LISTING = `${ORIGIN}/brandlist/gs-yuasa-0/car-batteries-bats-el`;
const EXTRA = [`${ORIGIN}/product/leisure-batteries-ac9-6/lucas-premium-leisure-battery-ll22/LL22`];
const DELAY = 1200;

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const save = (file, data) => fs.writeFileSync(path.join(OUT, file), JSON.stringify(data, null, 2));

async function goto(page, url) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
      await page.waitForTimeout(800);
      return resp ? resp.status() : 0;
    } catch (e) {
      if (attempt === 2) throw e;
      await sleep(3000);
    }
  }
  return 0;
}

function readTiles() {
  const abs = (u) => (u ? new URL(u, window.location.href).href : null);
  return [...document.querySelectorAll('.products-output > .product-outer')].map((p) => ({
    url: abs(p.querySelector('.product-grid-name a')?.getAttribute('href')),
    name: p.querySelector('.product-grid-name a')?.textContent.trim(),
    code: p.querySelector('.product-grid-code')?.textContent.trim(),
    stock: p.querySelector('.product-stock')?.textContent.replace(/\s+/g, ' ').trim(),
    priceIncVat: p.querySelector('.product-price .price-inner')?.textContent.trim(),
    priceExVat: p.querySelector('.ex-vat-price span')?.textContent.trim(),
    thumbnail: abs(p.querySelector('.product-grid-image > a > img, .product-grid-image > img')?.getAttribute('src')),
  }));
}

function readProduct() {
  const lds = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => { try { return JSON.parse(s.textContent); } catch (e) { return null; } })
    .filter(Boolean)
    .flatMap((j) => (Array.isArray(j) ? j : (j['@graph'] || [j])));
  const product = lds.find((j) => j['@type'] === 'Product') || null;
  const crumbs = [...document.querySelectorAll('.custom-breadcrumb a, .custom-breadcrumb li, .breadcrumb a')]
    .map((a) => a.textContent.replace(/\s+/g, ' ').trim()).filter((t) => t && t !== '...');
  const specs = {};
  document.querySelectorAll('.product-desc table tr, .product-description table tr').forEach((tr) => {
    const k = tr.querySelector('th, td:first-child')?.textContent.trim();
    const v = tr.querySelector('td:last-child')?.textContent.trim();
    if (k && v && k !== v) specs[k] = v;
  });
  const desc = document.querySelector('.product-desc, .product-description');
  const priceEl = document.querySelector('[itemprop="price"]');
  const priceIncVat = priceEl?.textContent.trim() || document.querySelector('.product-price span')?.textContent.trim();
  const abs = (u) => (u ? new URL(u, window.location.href).href : null);
  const gallery = [...document.querySelectorAll('.mam-extra-images img')]
    .map((i) => abs(i.getAttribute('data-large') || i.getAttribute('src')));
  const mainImage = abs(document.querySelector('img[itemprop="image"]')?.getAttribute('src'));
  const microdata = {};
  document.querySelectorAll('[itemprop]').forEach((e) => {
    const k = e.getAttribute('itemprop');
    const v = e.getAttribute('content') || e.getAttribute('href') || e.getAttribute('src') || e.textContent.replace(/\s+/g, ' ').trim();
    if (k && v && !(k in microdata)) microdata[k] = v.slice(0, 300);
  });
  const exVat = [...document.querySelectorAll('.pricing-container *, .product-price ~ *')]
    .map((e) => e.textContent).find((t) => /ex VAT/i.test(t) && /£/.test(t));
  const notice = [...document.querySelectorAll('.product-info *, .product-details *')]
    .map((e) => e.textContent.trim()).find((t) => /^Please Note:/i.test(t)) || null;
  return {
    title: document.querySelector('h1')?.textContent.trim(),
    productCode: document.querySelector('.product-code')?.textContent.replace(/Product code:/i, '').trim(),
    stock: document.querySelector('.product-stock')?.textContent.replace(/\s+/g, ' ').trim(),
    priceIncVat,
    priceExVat: priceEl?.getAttribute('data-price') || null,
    vatRate: priceEl?.getAttribute('data-vat') || null,
    priceExVatText: exVat ? exVat.replace(/\s+/g, ' ').trim() : null,
    mainImage,
    gallery,
    microdata,
    notice,
    breadcrumb: crumbs,
    specs,
    descriptionHtml: desc ? desc.innerHTML.replace(/\s+/g, ' ').trim() : null,
    jsonLd: product,
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/ms-playwright/chromium-1254/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(15000);
  try {
    // 1. Listing pages
    const tiles = [];
    for (let n = 1; n <= 20; n += 1) {
      const url = n === 1 ? LISTING : `${LISTING}/${n}`;
      const status = await goto(page, url);
      const found = await page.evaluate(readTiles);
      const total = await page.evaluate(() => document.querySelector('.product-search-results')?.textContent.replace(/\s+/g, ' ').trim());
      console.log(`listing ${n}: status ${status}, ${found.length} products (${total})`);
      if (!found.length) break;
      const before = tiles.length;
      found.forEach((t) => { if (!tiles.some((x) => x.url === t.url)) tiles.push({ ...t, listingPage: n }); });
      save('listing.json', tiles);
      if (tiles.length === before) break;
      await sleep(DELAY);
    }
    // 2. Product pages
    const urls = [...tiles.map((t) => t.url), ...EXTRA.filter((u) => !tiles.some((t) => t.url === u))];
    const products = [];
    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i];
      try {
        const status = await goto(page, url);
        const data = await page.evaluate(readProduct);
        products.push({ url, status, tile: tiles.find((t) => t.url === url) || null, ...data });
        console.log(`product ${i + 1}/${urls.length}: ${status} ${data.productCode || '?'} ${data.title || ''}`.slice(0, 140));
      } catch (e) {
        products.push({ url, error: String(e.message || e).slice(0, 300) });
        console.log(`product ${i + 1}/${urls.length}: ERROR ${url} ${String(e.message || e).slice(0, 120)}`);
      }
      save('products.json', products);
      await sleep(DELAY);
    }
    console.log(`DONE listing=${tiles.length} products=${products.length} errors=${products.filter((p) => p.error).length}`);
  } finally {
    await browser.close();
  }
})();
