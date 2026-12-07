/**
 * Vehicle catalogue: the "parts for your vehicle" journey.
 *
 *   /vehicle                          Car Parts: categories that suit the saved vehicle
 *   /vehicle?cat=electrical           Electrical: its sub-categories
 *   /vehicle?cat=electrical/car-batteries
 *                                     leaf category: the standard product-list-page block,
 *                                     filtered to parts that fit the vehicle
 *   ...&fit=all                       same listing with every part, each tagged fits / doesn't fit
 *   ...&debug=1                       shows the search requests and their results on the page
 *   /vehicle?reg=HG15CSF              looks the registration up, saves it, then shows the page
 *
 * Authoring: one block on a page (usually /vehicle). Optional config rows:
 *   pagesize   products per page in the listing (default 18)
 *
 * DEMO NOTE: URLs use query parameters because Edge Delivery Services serves static pages.
 * In production the vehicle x category pages (e.g. /ford-fiesta-1.0-petrol-2015/electrical)
 * would be generated pages, so search engines can index each one.
 */

import {
  decorateBlock,
  loadBlock,
  loadCSS,
  readBlockConfig,
} from '../../scripts/aem.js';
import {
  VEHICLE_EVENT,
  clearVehicle,
  fitmentStatus,
  formatReg,
  getVehicle,
  loadCategories,
  loadFitment,
  lookupReg,
  setVehicle,
  skuFromPath,
  vehicleLabel,
  vehicleSkus,
} from '../../scripts/vehicle.js';
import { installChunkedSearch, installFitmentScope } from '../../scripts/fitment-scope.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pageHref(slugs = [], extra = {}) {
  const url = new URL(window.location.pathname, window.location.origin);
  if (slugs.length) url.searchParams.set('cat', slugs.join('/'));
  Object.entries(extra).forEach(([k, v]) => url.searchParams.set(k, v));
  return `${url.pathname}${url.search}`;
}

/** Walks the category tree for a slug path. Returns the chain of nodes, or null. */
function resolveChain(tree, slugs) {
  const chain = [];
  let level = tree.children || [];
  for (let i = 0; i < slugs.length; i += 1) {
    const node = level.find((c) => c.slug === slugs[i]);
    if (!node) return null;
    chain.push(node);
    level = node.children || [];
  }
  return chain;
}

function suits(node, vehicle) {
  return !node.fuel || node.fuel.includes(vehicle.fuel);
}

function visibleChildren(node, vehicle) {
  return (node.children || []).filter((child) => suits(child, vehicle));
}

async function mountWidget(container, heading) {
  const widget = el('div', 'widget-vehicle-search');
  const row = el('div');
  const cell = el('div');
  const link = el('a');
  link.href = `/widgets/vehicle-search.html?heading=${encodeURIComponent(heading)}&showsaved=false`;
  link.textContent = link.href;
  cell.append(link);
  row.append(cell);
  widget.append(row);
  container.append(widget);
  decorateBlock(widget);
  await loadBlock(widget);
}

function renderVehiclePanel(vehicle) {
  const panel = el('section', 'vc-vehicle');
  panel.setAttribute('aria-label', 'Your vehicle');
  panel.append(el('p', 'vc-vehicle-kicker', 'Your vehicle'));

  const title = el('p', 'vc-vehicle-title');
  title.textContent = [vehicle.reg ? formatReg(vehicle.reg) : '', vehicleLabel(vehicle)]
    .filter(Boolean).join(' · ');
  panel.append(title);

  const change = el('button', 'button primary', 'Change vehicle');
  change.type = 'button';
  const remove = el('button', 'button secondary', 'Remove vehicle');
  remove.type = 'button';
  remove.addEventListener('click', () => {
    clearVehicle();
    window.location.href = pageHref();
  });
  const actions = el('div', 'vc-vehicle-actions');
  actions.append(change, remove);
  panel.append(actions);

  const form = el('div', 'vc-vehicle-change');
  form.hidden = true;
  change.addEventListener('click', async () => {
    if (!form.childElementCount) await mountWidget(form, 'Change vehicle');
    form.hidden = !form.hidden;
  });
  panel.append(form);

  const facts = el('dl', 'vc-vehicle-facts');
  [
    ['Make', vehicle.make],
    ['Model', [vehicle.model, vehicle.submodel].filter(Boolean).join(' ')],
    ['Engine', vehicle.engine],
    ['Year', vehicle.year],
    ['Fuel', vehicle.fuel],
  ].filter(([, value]) => value).forEach(([label, value]) => {
    const item = el('div');
    item.append(el('dt', '', `${label}:`), el('dd', '', value));
    facts.append(item);
  });
  panel.append(facts);
  return panel;
}

function renderSidebar(tree, chain, children, vehicle) {
  const nav = el('nav', 'vc-categories');
  nav.setAttribute('aria-label', 'Categories');
  nav.append(el('h2', 'vc-categories-title', 'Categories'));
  const list = el('ul');

  if (chain.length) {
    const parent = chain.length > 1 ? chain.slice(0, -1) : [];
    const back = el('li', 'vc-categories-back');
    const link = el('a', '', `‹ ${chain.length > 1 ? chain[chain.length - 2].name : 'All car parts'}`);
    link.href = pageHref(parent.map((n) => n.slug));
    back.append(link);
    list.append(back);
  }

  const here = chain.map((n) => n.slug);
  // at a leaf category, show its siblings so the shopper can move sideways
  children.forEach((child) => {
    const li = el('li');
    const link = el('a', '', child.name);
    link.href = pageHref([...here, child.slug]);
    li.append(link);
    list.append(li);
  });
  if (!children.length && chain.length) {
    const parentNode = chain.length > 1 ? chain[chain.length - 2] : tree;
    const siblings = visibleChildren(parentNode, vehicle);
    siblings.forEach((sibling) => {
      const li = el('li');
      const link = el('a', '', sibling.name);
      link.href = pageHref([...here.slice(0, -1), sibling.slug]);
      if (sibling.slug === here[here.length - 1]) {
        li.classList.add('is-current');
        link.setAttribute('aria-current', 'page');
      }
      li.append(link);
      list.append(li);
    });
  }
  nav.append(list);
  return nav;
}

function renderTiles(chain, children) {
  const grid = el('ul', 'vc-tiles');
  const here = chain.map((n) => n.slug);
  children.forEach((child) => {
    const li = el('li');
    const link = el('a', 'vc-tile');
    link.href = pageHref([...here, child.slug]);
    const initials = child.name.replace(/[^A-Za-z]/g, '').slice(0, 2);
    const art = el('span', 'vc-tile-art');
    art.setAttribute('aria-hidden', 'true');
    if (child.image) {
      // optional "image" in data/categories.json: a path in this repo or a full URL.
      // If it can't be loaded, fall back to the letters rather than show a broken picture.
      const img = el('img');
      img.src = child.image;
      img.alt = '';
      img.loading = 'lazy';
      img.width = 249;
      img.height = 249;
      img.addEventListener('error', () => {
        img.remove();
        art.classList.remove('has-image');
        art.textContent = initials;
      });
      art.classList.add('has-image');
      art.append(img);
    } else {
      art.textContent = initials;
    }
    link.append(art, el('span', 'vc-tile-name', child.name));
    li.append(link);
    grid.append(li);
  });
  return grid;
}

function renderBreadcrumb(chain) {
  const nav = el('nav', 'vc-breadcrumb');
  nav.setAttribute('aria-label', 'Breadcrumb');
  const list = el('ol');
  const crumbs = [{ name: 'Home', href: '/' }, { name: 'Car Parts', href: chain.length ? pageHref() : null }];
  chain.forEach((node, i) => {
    crumbs.push({
      name: node.name,
      href: i < chain.length - 1 ? pageHref(chain.slice(0, i + 1).map((n) => n.slug)) : null,
    });
  });
  crumbs.forEach(({ name, href }) => {
    const li = el('li');
    if (href) {
      const a = el('a', '', name);
      a.href = href;
      li.append(a);
    } else {
      li.append(el('span', '', name));
      li.setAttribute('aria-current', 'page');
    }
    list.append(li);
  });
  nav.append(list);
  return nav;
}

/**
 * Adds a fits / doesn't-fit tag to each product card the listing renders.
 * With hideOthers (client mode) cards that don't fit are hidden and the count is corrected.
 */
function tagCards(root, vehicle, fitment, hideOthers = false) {
  const labels = { fits: '✔ Fits your vehicle', 'no-fit': '✖ Doesn\'t fit your vehicle' };
  const apply = () => {
    const shown = new Set(); // a card has several links (image, title): count each card once
    root.querySelectorAll('a[href*="/products/"]').forEach((link) => {
      // the drop-in's card root; its inner parts (…__image-container etc.) are not the card
      const card = link.closest('.dropin-product-item-card')
        || link.closest('li, article')
        || link.parentElement;
      if (!card) return;
      const sku = skuFromPath(link.getAttribute('href'));
      const status = fitmentStatus(sku, vehicle, fitment);
      // hide the grid item (a wrapping <li>, if any) so no empty gap is left behind
      const item = card.closest('li');
      const unit = item && root.contains(item) ? item : card;
      if (hideOthers) unit.style.display = status === 'fits' ? '' : 'none';
      if (!hideOthers || status === 'fits') shown.add(card);
      if (card.dataset.fitmentSku === sku) return;
      card.dataset.fitmentSku = sku;
      card.querySelector(':scope > .fitment-tag')?.remove();
      if (!labels[status]) return;
      card.prepend(el('p', `fitment-tag fitment-tag--${status}`, labels[status]));
    });
    const info = root.querySelector('.search__result-info');
    if (hideOthers && info && root.querySelector('a[href*="/products/"]')) {
      const text = `${shown.size} results found.`;
      if (info.textContent !== text) info.textContent = text;
    }
  };
  apply();
  new MutationObserver(apply).observe(root, { childList: true, subtree: true });
}

/** ?debug=1: shows each search request the listing made and what came back. */
function mountDebug(container, mode, vehicle, fitment) {
  const box = el('details', 'vc-debug');
  box.open = true;
  box.append(el('summary', '', 'Search debug (remove &debug=1 from the URL to hide)'));
  const pre = el('pre');
  box.append(pre);
  const render = () => {
    pre.textContent = JSON.stringify({
      mode,
      vehicle: vehicle.id,
      fitmentSkus: vehicleSkus(vehicle, fitment),
      filterAttribute: fitment?.filterAttribute || 'sku',
      searches: window.__mpdSearchLog || [],
    }, null, 2);
  };
  window.addEventListener('mpd:search', render);
  render();
  container.append(box);
}

/**
 * Desktop: shows the listing's filters (Brand, Price...) in the left column, under the
 * Categories box, and lets the products use the full width. Below 900px they go back into
 * the listing, so its mobile "Filters" button keeps working. Only the filters' host element
 * moves, the drop-in renders into it unchanged. This reuses the listing's own
 * search__facets--aside / product-list-page--facets-aside styles.
 */
function placeFacetsInAside(plp, aside) {
  const desktop = window.matchMedia('(min-width: 900px)');
  const place = () => {
    const facets = plp.querySelector('.search__facets') || aside.querySelector('.search__facets');
    if (!facets) return;
    if (desktop.matches) {
      if (facets.parentElement === aside) return;
      facets.classList.add('search__facets--aside');
      aside.append(facets);
      plp.classList.add('product-list-page--facets-aside');
    } else if (facets.parentElement === aside) {
      facets.classList.remove('search__facets--aside');
      plp.querySelector('.search__product-sort')?.before(facets);
      plp.classList.remove('product-list-page--facets-aside');
    }
  };
  desktop.addEventListener('change', place);
  if (plp.querySelector('.search__facets')) {
    place();
    return;
  }
  // the listing builds its markup a moment after loading: move the filters as soon as they exist
  const observer = new MutationObserver(() => {
    if (plp.querySelector('.search__facets')) {
      observer.disconnect();
      place();
    }
  });
  observer.observe(plp, { childList: true, subtree: true });
}

async function mountListing(container, aside, slugs, commercePath, pageSize, vehicle, fitment, mode) {
  const showAll = mode === 'show-all';
  const banner = el('p', 'vc-fit-banner');
  const label = vehicleLabel(vehicle);
  if (showAll) {
    banner.append(`Showing all parts. Each is tagged for your ${label}. `);
    const link = el('a', '', 'Only show parts that fit');
    link.href = pageHref(slugs);
    banner.append(link);
  } else {
    banner.append(`Showing only parts that fit your ${label}. `);
    const link = el('a', '', 'Show all parts');
    link.href = pageHref(slugs, { fit: 'all' });
    banner.append(link);
  }
  container.append(banner);

  const plp = el('div', 'product-list-page');
  [['urlPath', commercePath], ['pageSize', String(pageSize)]].forEach(([key, value]) => {
    const row = el('div');
    row.append(el('div', '', key), el('div', '', value));
    plp.append(row);
  });
  if (mode === 'client') plp.classList.add('vc-client-filtered');
  container.append(plp);
  tagCards(plp, vehicle, fitment, mode === 'client');
  placeFacetsInAside(plp, aside); // filters under the Categories box, in every view
  decorateBlock(plp);
  await loadBlock(plp);
}

export default async function decorate(block) {
  loadCSS(`${window.hlx?.codeBasePath || ''}/styles/fitment.css`);
  const config = readBlockConfig(block);
  const pageSize = parseInt(config.pagesize, 10) || 18;
  const params = new URLSearchParams(window.location.search);

  const [fitment, categories] = await Promise.all([loadFitment(), loadCategories()]);

  // /vehicle?reg=HG15CSF: look it up and remember it
  if (params.get('reg')) {
    const found = await lookupReg(params.get('reg'));
    if (found) setVehicle(found);
  }
  const vehicle = getVehicle();

  block.textContent = '';

  if (!categories) {
    block.append(el('p', 'vc-message', 'Category data is unavailable. Please try again shortly.'));
    return;
  }

  // no vehicle yet: ask for one
  if (!vehicle) {
    const prompt = el('div', 'vc-prompt');
    prompt.append(
      el('h1', '', 'We need your reg'),
      el('p', '', 'Add your registration and go. We\'ll show only the parts that fit your vehicle.'),
    );
    block.append(prompt);
    await mountWidget(prompt, 'Search By Car');
    return;
  }

  const slugs = (params.get('cat') || '').split('/').filter(Boolean);
  const chain = resolveChain(categories, slugs);
  if (!chain || chain.some((node) => !suits(node, vehicle))) {
    block.append(
      el('h1', '', 'Category not found'),
      el('p', '', 'That category isn\'t available for your vehicle.'),
    );
    const back = el('a', 'button secondary', 'Back to car parts');
    back.href = pageHref();
    block.append(back);
    return;
  }

  const current = chain[chain.length - 1]
    || { name: categories.root?.name || 'Car Parts', children: categories.children };
  const children = visibleChildren(current, vehicle);
  const isLeaf = chain.length > 0 && children.length === 0;

  const layout = el('div', 'vc-layout');
  const aside = el('aside', 'vc-aside');
  const main = el('div', 'vc-main');
  layout.append(aside, main);

  aside.append(renderVehiclePanel(vehicle), renderSidebar(categories, chain, children, vehicle));

  main.append(renderBreadcrumb(chain));
  main.append(el('h1', 'vc-title', current.name));

  if (!chain.length) {
    main.append(el(
      'p',
      'vc-intro',
      `Browse the parts that fit your ${vehicleLabel(vehicle)}. Order online and collect from your local branch with click & collect.`,
    ));
  }

  if (isLeaf) {
    const showAll = params.get('fit') === 'all';
    // 'client' (set filterAttribute to "client" in fitment.json) skips the search filter and
    // hides non-fitting parts in the browser instead. Fine for a demo-sized catalogue.
    const clientMode = (fitment?.filterAttribute || 'sku') === 'client';
    let mode = 'server-filter';
    if (showAll) mode = 'show-all';
    else if (clientMode) mode = 'client';
    const root = categories.root?.commercePath || 'car-parts';
    // the Commerce category path is root + slugs (car-parts/electrical/car-batteries), unless a
    // category sets its own "commercePath" in data/categories.json
    const commercePath = chain[chain.length - 1].commercePath
      || [root, ...chain.map((n) => n.slug)].join('/');
    const content = el('div', 'vc-listing');
    main.append(content);
    block.append(layout);

    // while this page shows a vehicle's parts, limit category searches to parts that fit it
    installFitmentScope(() => (document.body.dataset.fitmentScope === 'on'
      ? { attribute: fitment?.filterAttribute || 'sku', skus: vehicleSkus(vehicle, fitment) }
      : null));
    document.body.dataset.fitmentScope = mode === 'server-filter' ? 'on' : 'off';

    // client mode loads the whole category: fetch it in small chunks the search service accepts
    installChunkedSearch(
      () => document.body.dataset.fitmentChunk === 'on',
      fitment?.clientChunkSize || 24,
    );
    document.body.dataset.fitmentChunk = mode === 'client' ? 'on' : 'off';

    if (params.get('debug')) mountDebug(content, mode, vehicle, fitment);
    await mountListing(
      content,
      aside,
      chain.map((n) => n.slug),
      commercePath,
      mode === 'client' ? (fitment?.clientPageSize || 150) : pageSize,
      vehicle,
      fitment,
      mode,
    );
  } else {
    main.append(renderTiles(chain, children));
    block.append(layout);
  }

  // the vehicle changed in another tab or panel: reload to show the right parts
  window.addEventListener(VEHICLE_EVENT, (e) => {
    if (e.detail?.id !== vehicle.id) window.location.reload();
  });
}
