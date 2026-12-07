/* eslint-disable no-console, no-await-in-loop, import/no-dynamic-require --
   command-line helper: pages are scraped one at a time; Playwright's path is an argument */
// Scrape MPD vehicle-part product pages (e.g. mirrors for a chosen vehicle) into JSON.
// Usage: node scrape-vehicle-parts.cjs <playwright-module> <urls.txt> <out.json>
// urls.txt: one product page URL per line (vehicle-scoped URLs such as
//   https://www.mpdonline.co.uk/ford-fiesta-1.0-petrol-2015/product/mirrors-mira-bo/mirror/TRUMM4029).
// The cookie banner reloads the page when accepted, so it is accepted once on the first page.
const fs = require('fs');

const { chromium } = require(process.argv[2]);

const [, , , urlsFile, outFile] = process.argv;
const urls = fs.readFileSync(urlsFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const DELAY = 1200;
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

function readProduct() {
  const abs = (u) => (u ? new URL(u, window.location.href).href : null);
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null);
  const priceEl = document.querySelector('[itemprop="price"]');
  const fitment = document.querySelector('#fitment-details');
  const fitmentRows = fitment ? [...fitment.querySelectorAll('tr')]
    .map((tr) => [...tr.children].map((c) => text(c)))
    .filter((cells) => cells.length >= 2 && cells[0] && cells[1]) : [];
  // "Fitment details for <vehicle>" heading inside the tab
  const fitsVehicle = fitment
    ? (fitment.innerText.match(/Fitment details for ([^\n]+)/i) || [])[1]?.trim() || null : null;
  return {
    title: text(document.querySelector('h1')),
    productCode: text(document.querySelector('.product-code'))?.replace(/Product code:/i, '').trim() || null,
    stock: text(document.querySelector('.product-stock')),
    priceIncVat: text(priceEl),
    priceExVat: priceEl?.getAttribute('data-price') || null,
    vatRate: priceEl?.getAttribute('data-vat') || null,
    mainImage: abs(document.querySelector('img[itemprop="image"]')?.getAttribute('src')),
    gallery: [...document.querySelectorAll('.mam-extra-images img')]
      .map((i) => abs(i.getAttribute('data-large') || i.getAttribute('src'))),
    breadcrumb: [...document.querySelectorAll('.custom-breadcrumb a, .custom-breadcrumb li, .breadcrumb a')]
      .map((a) => text(a)).filter((t) => t && t !== '...'),
    fitsVehicle,
    fitment: fitmentRows,
    descriptionHtml: document.querySelector('.product-desc, .product-description')?.innerHTML
      .replace(/\s+/g, ' ').trim() || null,
  };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/ms-playwright/chromium-1254/chrome-linux64/chrome', args: ['--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(20000);
  const products = [];
  try {
    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i];
      try {
        const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(1500);
        const accept = page.locator('#consentmanagementmodal button:has-text("Accept"), '
          + '#consentmanagementmodal a:has-text("Accept")').first();
        if (await accept.count() && await accept.isVisible().catch(() => false)) {
          const reload = page.waitForNavigation({ timeout: 20000 }).catch(() => {});
          await Promise.all([reload, accept.click()]);
          await page.waitForTimeout(1500);
          if (!page.url().startsWith(url)) await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        }
        await page.waitForSelector('h1', { timeout: 20000 });
        const data = await page.evaluate(readProduct);
        products.push({ url, status: resp ? resp.status() : 0, ...data });
        console.log(`${i + 1}/${urls.length} ${data.productCode || '?'} ${data.title || ''} £${data.priceIncVat || '?'}`);
      } catch (e) {
        products.push({ url, error: String(e.message || e).slice(0, 300) });
        console.log(`${i + 1}/${urls.length} ERROR ${url} ${String(e.message || e).slice(0, 120)}`);
      }
      fs.writeFileSync(outFile, JSON.stringify(products, null, 2));
      await sleep(DELAY);
    }
  } finally {
    await browser.close();
  }
  console.log(`DONE ${products.length} products, ${products.filter((p) => p.error).length} errors`);
})();
