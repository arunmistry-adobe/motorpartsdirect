import { createOptimizedPicture } from '../../scripts/aem.js';

/**
 * Product card slider. Each row is one product:
 *   cell 1: product image
 *   cell 2: name (strong link or heading), SKU, optional stock/price paragraphs, CTA link
 * Cards are laid out in a horizontal scroll-snap track with prev/next buttons.
 */

const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,}$/;
const VAT_SUFFIX = /\s*\b(inc|ex)\.?\s*VAT\s*$/i;
const BUTTON_CLASSES = ['button', 'primary', 'secondary', 'accent'];

/** True when the element's only content is a single link (EDS may have buttonized it). */
function singleLink(el) {
  const links = el.querySelectorAll('a[href]');
  return links.length === 1 && links[0].textContent.trim() === el.textContent.trim()
    ? links[0] : null;
}

/** Undo scripts.js decorateButtons on the product-name link. */
function unbutton(el, link) {
  link.classList.remove(...BUTTON_CLASSES);
  if (!link.classList.length) link.removeAttribute('class');
  el.classList.remove('button-wrapper', 'button-container');
}

/** Wrap a trailing "inc VAT" / "ex VAT" label so it can be sized separately. */
function decoratePrice(el) {
  const text = el.textContent.trim();
  const match = text.match(VAT_SUFFIX);
  const type = match && match[1].toLowerCase() === 'ex' ? 'ex' : 'inc';
  el.classList.add('cards-product-slider-price', `cards-product-slider-price-${type}`);
  if (!match || el.children.length) return;
  const label = document.createElement('span');
  label.className = 'cards-product-slider-vat';
  label.textContent = match[0].trim();
  el.textContent = `${text.slice(0, match.index)} `;
  el.append(label);
}

function classifyBody(body) {
  const paragraphs = [...body.querySelectorAll(':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')];
  const last = paragraphs[paragraphs.length - 1];
  const ctaLink = paragraphs.length > 1 && singleLink(last);
  let nameFound = false;
  paragraphs.forEach((el) => {
    const text = el.textContent.trim();
    const link = singleLink(el);
    if (el === last && ctaLink) {
      el.classList.remove('button-wrapper');
      el.classList.add('cards-product-slider-cta');
      link.classList.remove('primary', 'secondary', 'accent');
      link.classList.add('button');
    } else if (!nameFound && (/^H\d$/.test(el.tagName) || link)) {
      // first heading or first link-only paragraph, buttonized or not
      el.classList.add('cards-product-slider-name');
      if (link) unbutton(el, link);
      nameFound = true;
    } else if (SKU_PATTERN.test(text)) {
      el.classList.add('cards-product-slider-sku');
    } else if (/£|\bvat\b/i.test(text)) {
      decoratePrice(el);
    } else if (/stock/i.test(text)) {
      el.classList.add('cards-product-slider-stock');
    }
  });
}

function optimizeImages(root) {
  root.querySelectorAll('picture > img').forEach((img) => {
    const url = new URL(img.src, window.location.href);
    if (url.origin !== window.location.origin || /\.svg$/i.test(url.pathname)) return;
    img.closest('picture').replaceWith(createOptimizedPicture(img.src, img.alt, false, [{ width: '500' }]));
  });
}

// Product thumbnails are 216×144 (the size is also in the image path, e.g. /216x144/).
const THUMB_SIZE = [216, 144];

/** Reserve space for product images that arrive without dimensions (avoids layout shift). */
function sizeImages(root) {
  root.querySelectorAll('img').forEach((img) => {
    if (img.getAttribute('width') && img.getAttribute('height')) return;
    const match = img.getAttribute('src')?.match(/\/(\d{2,4})x(\d{2,4})\//);
    const [width, height] = match ? [match[1], match[2]] : THUMB_SIZE;
    img.setAttribute('width', width);
    img.setAttribute('height', height);
    img.loading = 'lazy';
  });
}

export default function decorate(block) {
  const list = document.createElement('ul');
  list.className = 'cards-product-slider-list';

  [...block.children].forEach((row) => {
    if (!row.textContent.trim() && !row.querySelector('picture, img')) return;
    const li = document.createElement('li');
    li.className = 'cards-product-slider-card';
    while (row.firstElementChild) li.append(row.firstElementChild);
    [...li.children].forEach((cell) => {
      const isImage = cell.querySelector('picture, img') && !cell.textContent.trim();
      if (isImage) {
        cell.className = 'cards-product-slider-image';
      } else if (!cell.textContent.trim()) {
        cell.remove();
      } else {
        cell.className = 'cards-product-slider-body';
        classifyBody(cell);
      }
    });
    list.append(li);
  });

  optimizeImages(list);
  sizeImages(list);

  const viewport = document.createElement('div');
  viewport.className = 'cards-product-slider-viewport';
  viewport.append(list);
  block.replaceChildren(viewport);

  if (list.children.length < 2) return;

  const nav = document.createElement('div');
  nav.className = 'cards-product-slider-navigation';
  nav.innerHTML = `
    <button type="button" class="cards-product-slider-prev" aria-label="Previous products"></button>
    <button type="button" class="cards-product-slider-next" aria-label="Next products"></button>`;
  block.append(nav);

  const prev = nav.querySelector('.cards-product-slider-prev');
  const next = nav.querySelector('.cards-product-slider-next');
  const step = () => {
    const card = list.firstElementChild;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    return card ? card.getBoundingClientRect().width + gap : list.clientWidth;
  };
  const update = () => {
    const max = list.scrollWidth - list.clientWidth - 1;
    prev.disabled = list.scrollLeft <= 0;
    next.disabled = list.scrollLeft >= max;
    block.classList.toggle('cards-product-slider-static', max <= 0);
  };

  prev.addEventListener('click', () => list.scrollBy({ left: -step(), behavior: 'smooth' }));
  next.addEventListener('click', () => list.scrollBy({ left: step(), behavior: 'smooth' }));
  list.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  requestAnimationFrame(update);
}
