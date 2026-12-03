/* eslint-disable */
/* global WebImporter */

/**
 * Commerce PLP import for MPD Online brand/category listing pages
 * (representative: https://www.mpdonline.co.uk/brandlist/gs-yuasa-0/car-batteries-bats-el).
 *
 * Pattern: extract -> clear main -> rebuild sections -> metadata/rules.
 * Product data is NOT imported; the product-list-page block loads it at runtime
 * from the Adobe Commerce catalog API.
 *
 * Output sections:
 *   1. Intro (default content): H1 + brand/category description paragraphs
 *   2. Split (section style "split"): widget-vehicle-search | product-list-page
 *   + Metadata (WebImporter.rules.createMetadata)
 *
 * Skipped on purpose: breadcrumb (.custom-breadcrumb), "NO IMAGE AVAILABLE" placeholder
 * (img.brand-image), Electrical sibling-category list (.sidebar-list-categories),
 * source facets/sort/count/grid/pagination (rendered by product-list-page), hidden modals.
 */

// Commerce block config (Steps 4/5 - see migration-work/commerce-templates.json)
const SELECTED_PLP_BLOCK = 'product-list-page';
const CATEGORY_FIELD_NAME = 'urlPath';
// WARNING: MPD source path, not a real Adobe Commerce category url path. Remap (e.g. 'car-batteries')
// once MPD's catalog is in Adobe Commerce - the sandbox backend has no MPD categories.
const CATEGORY_VALUE_OVERRIDES = {
  '/brandlist/gs-yuasa-0/car-batteries-bats-el': 'brandlist/gs-yuasa-0/car-batteries-bats-el',
};
const PAGE_SIZE = '18';

const VEHICLE_SEARCH_DEFAULT_HEADING = 'Select your vehicle';

const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();

function getSourcePath(url, params) {
  const source = (params && params.originalURL) || url;
  return new URL(source).pathname.replace(/\.html?$/i, '').replace(/\/+$/, '') || '/';
}

/**
 * Category value for the PLP block: explicit override, else the full source path
 * without leading slash (no /category/-style root on this site).
 */
function getCategoryValue(sourcePath) {
  if (CATEGORY_VALUE_OVERRIDES[sourcePath]) return CATEGORY_VALUE_OVERRIDES[sourcePath];
  return sourcePath.replace(/^\/+/, '');
}

/**
 * Converts a container's prose into <p> nodes. Uses existing <p> children when present,
 * otherwise the container's (bare) text as a single paragraph.
 */
function toParagraphs(container, document) {
  if (!container) return [];
  const ps = [...container.querySelectorAll('p')]
    .map((p) => clean(p.textContent))
    .filter(Boolean);
  const texts = ps.length ? ps : [clean(container.textContent)].filter(Boolean);
  return texts.map((t) => {
    const p = document.createElement('p');
    p.textContent = t;
    return p;
  });
}

/**
 * Section 1 default content: H1 + description paragraphs from .brand-page panel.
 * Source: #main .panel.brand-page > .panel-heading h1.panel-title
 *         .panel-body > .row > .col-md-8 (intro text) + bare text after .row (long text).
 * The .col-md-4 brand image is the "NO IMAGE AVAILABLE" placeholder and is skipped.
 */
function extractIntro(document) {
  const panel = document.querySelector('#main .panel.brand-page')
    || document.querySelector('.panel.brand-page');
  if (!panel) {
    console.warn('extractIntro: .panel.brand-page not found in document');
    return [];
  }

  const nodes = [];
  const titleEl = panel.querySelector('.panel-heading .panel-title, h1');
  const title = clean(titleEl && titleEl.textContent);
  if (title) {
    const h1 = document.createElement('h1');
    h1.textContent = title;
    nodes.push(h1);
  } else {
    console.warn('extractIntro: panel title not found');
  }

  const body = panel.querySelector('.panel-body');
  if (!body) {
    console.warn('extractIntro: .panel-body not found');
    return nodes;
  }

  // Short intro (left column of the row)
  nodes.push(...toParagraphs(body.querySelector('.row .col-md-8'), document));

  // Long description: everything in .panel-body outside the .row (bare text nodes on the source)
  const rest = body.cloneNode(true);
  rest.querySelectorAll('.row, img, script, style').forEach((el) => el.remove());
  nodes.push(...toParagraphs(rest, document));

  return nodes;
}

/**
 * Section 2 left: widget-vehicle-search (existing project block).
 * Source: #left .mam-mobile-vehicle-selector (reg lookup + Car Selector panels).
 * Authored as one cell holding /widgets/vehicle-search.html?heading=...
 */
function parseVehicleSearch(document) {
  const el = document.querySelector('#left .mam-mobile-vehicle-selector')
    || document.querySelector('#left #vrm-form')
    || document.querySelector('#left .car-select-form');
  if (!el) {
    console.warn('parseVehicleSearch: vehicle selector not found in #left');
    return null;
  }
  const scope = el.closest('#left') || el;
  const headingEl = scope.querySelector('.left-panel-header h4');
  const heading = clean(headingEl && headingEl.textContent) || VEHICLE_SEARCH_DEFAULT_HEADING;

  const params = new URLSearchParams();
  params.set('heading', heading);
  const href = `/widgets/vehicle-search.html?${params.toString().replace(/\+/g, '%20')}`;

  const link = document.createElement('a');
  link.href = href;
  link.textContent = href;
  const p = document.createElement('p');
  p.append(link);

  return WebImporter.DOMUtils.createTable([
    ['widget-vehicle-search'],
    [p],
  ], document);
}

/** Section 2 right: commerce PLP block (grid, facets, sort, count, pagination consolidated). */
function buildPlpBlock(document, categoryValue) {
  const hasGrid = document.querySelector('#product-results .products-output, #product-results');
  if (!hasGrid) {
    console.warn('buildPlpBlock: #product-results not found - building product-list-page anyway');
  }
  return WebImporter.DOMUtils.createTable([
    [SELECTED_PLP_BLOCK],
    [CATEGORY_FIELD_NAME, categoryValue],
    ['pageSize', PAGE_SIZE],
  ], document);
}

export default {
  transform({ document, url, html, params }) {
    const main = document.body;
    const sourcePath = getSourcePath(url, params);

    // STEP 1: Extract everything while the DOM is intact
    const introNodes = extractIntro(document);
    const vehicleSearch = parseVehicleSearch(document);
    const plpBlock = buildPlpBlock(document, getCategoryValue(sourcePath));

    // STEP 2: Clear - no DOM queries on source content after this line
    main.innerHTML = '';

    // STEP 3: Rebuild sections
    // Section 1: intro default content
    if (introNodes.length) {
      const intro = document.createElement('div');
      introNodes.forEach((n) => intro.append(n));
      main.append(intro);
      main.append(document.createElement('hr'));
    }

    // Section 2: vehicle selector beside the listing (existing "split" section style:
    // first block in the ~385px aside, second block fills the rest)
    const listing = document.createElement('div');
    if (vehicleSearch) listing.append(vehicleSearch);
    if (plpBlock) listing.append(plpBlock);
    if (vehicleSearch && plpBlock) {
      listing.append(WebImporter.DOMUtils.createTable([
        ['Section Metadata'],
        ['style', 'split'],
      ], document));
    }
    main.append(listing);

    // STEP 4: Metadata + built-in rules
    WebImporter.rules.createMetadata(main, document);
    WebImporter.rules.transformBackgroundImages(main, document);
    WebImporter.rules.adjustImageUrls(main, url, params.originalURL);

    return [{
      element: main,
      path: WebImporter.FileUtils.sanitizePath(sourcePath),
      report: {
        plpBlock: SELECTED_PLP_BLOCK,
        urlPath: getCategoryValue(sourcePath),
        vehicleSearch: Boolean(vehicleSearch),
        introNodes: introNodes.length,
      },
    }];
  },
};
