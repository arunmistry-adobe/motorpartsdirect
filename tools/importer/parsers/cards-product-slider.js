/* eslint-disable */
/* global WebImporter */

/**
 * Parser for cards-product-slider (base: cards).
 * Source: .product-swiper (swiper of .swiper-slide > .product-outer product tiles).
 * Target: one row per product:
 *   [product image | name (strong link), SKU, stock, price(s), "View Product" link].
 * Best Seller badge and brand logo overlays are decorative and skipped.
 */
export default function parse(element, { document, params }) {
  const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();
  // Product pages aren't migrated: keep links pointing at the source site (as the banner links do).
  const sourceUrl = (params && params.originalURL) || 'https://www.mpdonline.co.uk/';
  const absolute = (h) => {
    try { return h ? new URL(h, sourceUrl).href : ''; } catch (e) { return h; }
  };
  const para = (...children) => {
    const p = document.createElement('p');
    children.forEach((c) => p.append(c));
    return p;
  };

  const cells = [];
  const products = [...element.querySelectorAll('.swiper-slide .product-outer')]
    .filter((p) => !p.closest('.swiper-slide-duplicate'));

  products.forEach((product) => {
    const nameLink = product.querySelector('.product-grid-name a[href]');
    const ctaSource = product.querySelector('.product-grid-add a[href]');
    const imgLink = product.querySelector('.product-grid-image > a[href]');
    const href = absolute((nameLink && nameLink.getAttribute('href'))
      || (ctaSource && ctaSource.getAttribute('href'))
      || (imgLink && imgLink.getAttribute('href'))
      || '');

    // Image cell: main product image only (not badge / brand logo).
    const img = product.querySelector('.product-grid-image > a img, .product-grid-image > img');
    const imageCell = img ? [img] : [''];

    // Body cell.
    const body = [];
    const name = clean(nameLink ? nameLink.textContent : (img && img.alt));
    if (name) {
      const strong = document.createElement('strong');
      if (href) {
        const a = document.createElement('a');
        a.href = href;
        a.textContent = name;
        strong.append(a);
      } else {
        strong.textContent = name;
      }
      body.push(para(strong));
    }

    const sku = clean(product.querySelector('.product-grid-code')?.textContent);
    if (sku) body.push(para(sku));

    const stock = clean(product.querySelector('.product-grid-stock')?.textContent);
    if (stock) body.push(para(stock));

    product.querySelectorAll('.product-grid-price .product-price, .product-grid-price .ex-vat-price')
      .forEach((priceEl) => {
        const price = clean(priceEl.textContent);
        if (price) body.push(para(price));
      });

    if (href) {
      const cta = document.createElement('a');
      cta.href = href;
      cta.textContent = clean(ctaSource ? ctaSource.textContent : '') || 'View Product';
      body.push(para(cta));
    }

    if (!img && !body.length) return;
    cells.push([imageCell, body.length ? body : '']);
  });

  const block = WebImporter.Blocks.createBlock(document, { name: 'cards-product-slider', cells });
  element.replaceWith(block);
}
