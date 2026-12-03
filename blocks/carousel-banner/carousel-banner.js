import { createOptimizedPicture } from '../../scripts/aem.js';

/**
 * Promo banner slider: one linked image per row, prev/next arrows, autoplay.
 * Row cells: [image (optionally wrapped in a link) | optional text].
 * A bare link in any cell becomes the slide link when the image is not linked.
 */

let carouselId = 0;

function optimizeImages(root) {
  root.querySelectorAll('picture > img').forEach((img) => {
    const url = new URL(img.src, window.location.href);
    if (url.origin !== window.location.origin || /\.svg$/i.test(url.pathname)) return;
    img.closest('picture').replaceWith(createOptimizedPicture(img.src, img.alt, false, [{ width: '1200' }]));
  });
}

// Banner artwork ratio (1280×600): reserves space for images that arrive without dimensions.
const BANNER_WIDTH = 1280;
const BANNER_HEIGHT = 600;

/**
 * The first slide is the page's LCP candidate: load it eagerly at high priority.
 * Hidden slides are above the fold but not visible, so deprioritise them.
 */
function prioritizeImages(slides) {
  slides.forEach((slide, i) => {
    slide.querySelectorAll('img').forEach((img) => {
      if (!img.getAttribute('width') || !img.getAttribute('height')) {
        img.setAttribute('width', BANNER_WIDTH);
        img.setAttribute('height', BANNER_HEIGHT);
      }
      if (i === 0) {
        img.loading = 'eager';
        img.setAttribute('fetchpriority', 'high');
      } else {
        img.loading = 'lazy';
        img.setAttribute('fetchpriority', 'low');
      }
    });
  });
}

function createSlide(row, index, id) {
  const slide = document.createElement('div');
  slide.className = 'carousel-banner-slide';
  slide.id = `carousel-banner-${id}-slide-${index}`;
  slide.dataset.slideIndex = index;

  const cells = [...row.children];
  const imageCell = cells.find((c) => c.querySelector('picture, img')) || cells[0];
  const textCells = cells.filter((c) => c !== imageCell && c.textContent.trim());

  if (imageCell) {
    imageCell.className = 'carousel-banner-slide-image';
    const media = imageCell.querySelector('picture') || imageCell.querySelector('img');
    const link = imageCell.querySelector('a[href]') || row.querySelector('a[href]');
    if (media && link && !link.contains(media)) {
      const wrap = document.createElement('a');
      wrap.href = link.href;
      if (link.title) wrap.title = link.title;
      media.replaceWith(wrap);
      wrap.append(media);
      // drop the now-redundant bare link if it only held its URL/text
      const holder = link.closest('p') || link;
      holder.remove();
    }
    slide.append(imageCell);
  }

  textCells.filter((cell) => cell.textContent.trim()).forEach((cell) => {
    cell.className = 'carousel-banner-slide-content';
    slide.append(cell);
  });

  const img = slide.querySelector('img');
  slide.setAttribute('aria-label', img?.alt || `Slide ${index + 1}`);
  slide.setAttribute('role', 'group');
  slide.setAttribute('aria-roledescription', 'slide');
  return slide;
}

export default function decorate(block) {
  carouselId += 1;
  const id = carouselId;
  const rows = [...block.children].filter((row) => row.querySelector('picture, img, a[href]') || row.textContent.trim());

  block.id = `carousel-banner-${id}`;
  block.setAttribute('role', 'region');
  block.setAttribute('aria-roledescription', 'carousel');

  // Slides are role="group" (APG carousel pattern), so the track is a plain container, not a list.
  const track = document.createElement('div');
  track.className = 'carousel-banner-slides';
  rows.forEach((row, idx) => track.append(createSlide(row, idx, id)));
  optimizeImages(track);
  prioritizeImages([...track.children]);

  const viewport = document.createElement('div');
  viewport.className = 'carousel-banner-viewport';
  viewport.append(track);
  block.replaceChildren(viewport);

  const slides = [...track.children];
  if (slides.length < 2) return;

  let active = 0;
  const setActive = (index) => {
    active = index;
    slides.forEach((slide, i) => {
      const hidden = i !== index;
      slide.setAttribute('aria-hidden', hidden);
      slide.querySelectorAll('a, button').forEach((el) => {
        if (hidden) el.setAttribute('tabindex', '-1');
        else el.removeAttribute('tabindex');
      });
    });
  };

  const show = (index) => {
    const next = (index + slides.length) % slides.length;
    track.scrollTo({ left: slides[next].offsetLeft, behavior: 'smooth' });
    setActive(next);
  };

  const nav = document.createElement('div');
  nav.className = 'carousel-banner-navigation';
  nav.innerHTML = `
    <button type="button" class="carousel-banner-prev" aria-label="Previous slide" aria-controls="${block.id}"></button>
    <button type="button" class="carousel-banner-next" aria-label="Next slide" aria-controls="${block.id}"></button>`;
  block.append(nav);

  nav.querySelector('.carousel-banner-prev').addEventListener('click', () => show(active - 1));
  nav.querySelector('.carousel-banner-next').addEventListener('click', () => show(active + 1));

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) setActive(parseInt(entry.target.dataset.slideIndex, 10));
    });
  }, { root: track, threshold: 0.6 });
  slides.forEach((slide) => observer.observe(slide));
  setActive(0);

  // autoplay, paused on hover/focus and disabled for reduced motion
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let paused = false;
  ['mouseenter', 'focusin'].forEach((evt) => block.addEventListener(evt, () => { paused = true; }));
  ['mouseleave', 'focusout'].forEach((evt) => block.addEventListener(evt, () => { paused = false; }));
  setInterval(() => {
    if (!paused && !document.hidden) show(active + 1);
  }, 6000);
}
