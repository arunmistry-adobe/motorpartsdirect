/* eslint-disable */
/* global WebImporter */

/**
 * Cleanup transformer for mpdonline.co.uk.
 * Removes non-authorable site chrome (header, footer, modals, cookie consent,
 * slick-carousel clones) and empty spacer markup.
 * Selectors are taken from migration-work/cleaned.html.
 */
export default function transform(hookName, element, payload) {
  if (hookName === 'beforeTransform') {
    // Slick carousel cloned slides duplicate real slides; remove before parsers run
    // so carousel-banner does not emit duplicate slides.
    WebImporter.DOMUtils.remove(element, ['.slick-cloned']);

    // Cookie consent popup and other overlay/modals that could confuse block matching.
    WebImporter.DOMUtils.remove(element, [
      '#consentmanagementmodal',
      '.consent-management-modal',
      '.modal',
      '.collection-modal-outer',
      '#please-wait',
      '#basket-prompt',
    ]);

    // Carousel arrow controls (not authorable).
    WebImporter.DOMUtils.remove(element, ['.slick-arrow']);
  }

  if (hookName === 'afterTransform') {
    // Global site chrome - migrated separately.
    WebImporter.DOMUtils.remove(element, [
      'header',
      'footer',
      'footer.homepage-footer',
      'nav',
      '.header-content',
      '.header-strapline',
      '.mobile-menu-spacer',
    ]);

    // Non-content elements.
    WebImporter.DOMUtils.remove(element, [
      'script',
      'style',
      'noscript',
      'link',
      'iframe',
    ]);

    // Empty spacer containers in .site-index (removed here, not in beforeTransform,
    // so nth-of-type section selectors still resolve during parsing).
    element.querySelectorAll('.site-index > .container').forEach((c) => {
      if (!c.textContent.trim() && !c.querySelector('img, picture, a, table, hr')) {
        c.remove();
      }
    });

    // Empty panels in the banner column.
    element.querySelectorAll('.panels-right > .panel').forEach((p) => {
      if (!p.textContent.trim() && !p.querySelector('img, picture, a')) p.remove();
    });

    // Tracking / interaction attributes.
    element.querySelectorAll('[data-please-wait], [onclick]').forEach((el) => {
      el.removeAttribute('data-please-wait');
      el.removeAttribute('onclick');
    });
  }
}
