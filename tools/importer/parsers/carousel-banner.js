/* eslint-disable */
/* global WebImporter */

/**
 * Parser for carousel-banner (base: carousel).
 * Source: .banner-container (slick slider of linked promo images).
 * Target: one row per slide: [linked image | optional text (empty here)].
 * Cloned slick slides are skipped (also removed by the cleanup transformer).
 */
export default function parse(element, { document }) {
  const cells = [];
  const slides = [...element.querySelectorAll('.banner-items-element')]
    .filter((slide) => !slide.classList.contains('slick-cloned'));

  slides.forEach((slide) => {
    const img = slide.querySelector('img');
    if (!img) return;
    const sourceLink = slide.querySelector('a[href]');
    let media = img;
    if (sourceLink && sourceLink.getAttribute('href') && sourceLink.getAttribute('href') !== '#') {
      const link = document.createElement('a');
      link.href = sourceLink.getAttribute('href');
      const title = (sourceLink.getAttribute('title') || '').trim();
      if (title) link.title = title;
      if (img.alt) img.alt = img.alt.trim();
      link.append(img);
      media = link;
    }
    cells.push([media, '']);
  });

  const block = WebImporter.Blocks.createBlock(document, { name: 'carousel-banner', cells });
  element.replaceWith(block);
}
