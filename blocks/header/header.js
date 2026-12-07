import { events } from '@dropins/tools/event-bus.js';
import * as authApi from '@dropins/storefront-auth/api.js';
import renderSellerAssistedBuyingBanner from './renderSellerAssistedBuyingBanner.js';
import {
  CUSTOMER_ACCOUNT_PATH,
  CUSTOMER_LOGIN_PATH,
  CUSTOMER_PATH,
  checkIsAuthenticated,
  rootLink,
} from '../../scripts/commerce.js';

// media query match that indicates desktop width
const isDesktop = window.matchMedia('(min-width: 900px)');

/**
 * Fetches the nav fragment. Metadata-independent dual fetch:
 * /content first (local preview), then the site root (DA/EDS production).
 * @returns {Promise<HTMLElement|null>} container holding the fragment sections
 */
async function fetchNavFragment() {
  let resp = await fetch('/content/nav.plain.html');
  if (!resp.ok) resp = await fetch('/nav.plain.html');
  if (!resp.ok) return null;
  const container = document.createElement('div');
  container.innerHTML = await resp.text();
  // Edge Delivery wraps list-item content in <p> when the item holds a nested list
  // (<li><p><a>Brands</a></p><ul>…</ul></li>); unwrap so published and local fragments match.
  container.querySelectorAll('li > p').forEach((p) => p.replaceWith(...p.childNodes));
  // relative image paths in the fragment are relative to the fragment itself
  const base = resp.url || window.location.href;
  container.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src');
    if (src && !/^(https?:|data:|\/)/i.test(src)) {
      img.setAttribute('src', new URL(src, base).pathname);
    }
  });
  return container;
}

function el(tag, className, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  children.filter(Boolean).forEach((child) => node.append(child));
  return node;
}

/**
 * Returns the text content of a node without the text of nested lists.
 * @param {Element} li list item
 */
function ownText(li) {
  return [...li.childNodes]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds a link that wraps an optional icon image and a text label.
 * @param {HTMLAnchorElement} source anchor from the fragment
 * @param {string} prefix BEM-ish class prefix
 */
function buildIconLink(source, prefix) {
  const link = el('a', `${prefix}-link`);
  link.href = source.getAttribute('href');
  const img = source.querySelector('img');
  if (img) {
    img.loading = 'eager';
    link.append(el('span', `${prefix}-icon`, [img]));
  }
  const label = source.textContent.replace(/\s+/g, ' ').trim();
  if (label) link.append(el('span', `${prefix}-text`, [label]));
  if (!label && img?.alt) link.setAttribute('aria-label', img.alt);
  return link;
}

function buildUtilityBar(section) {
  const list = el('ul', 'header-utility-links');
  section?.querySelectorAll('a').forEach((a) => {
    const link = el('a', 'header-utility-link', [a.textContent.trim()]);
    link.href = a.getAttribute('href');
    list.append(el('li', '', [link]));
  });
  return el('div', 'header-bar', [el('div', 'header-inner', [list])]);
}

function buildBrand(section) {
  const logoSource = section?.querySelector('a img')?.closest('a');
  const logo = el('a', 'header-logo');
  logo.href = logoSource?.getAttribute('href') || '/';
  const logoImg = logoSource?.querySelector('img');
  if (logoImg) {
    logoImg.loading = 'eager';
    logoImg.fetchPriority = 'high';
    logo.setAttribute('aria-label', logoImg.alt || 'Home');
    logo.append(logoImg);
  }

  const social = el('div', 'header-social');
  const label = [...(section?.querySelectorAll(':scope > p') || [])].find((p) => !p.querySelector('a'));
  if (label) social.append(el('p', 'header-social-label', [label.textContent.trim()]));
  const socialList = el('ul', 'header-social-links');
  section?.querySelectorAll('ul a').forEach((a) => {
    const link = buildIconLink(a, 'header-social');
    const img = a.querySelector('img') || link.querySelector('img');
    if (img?.alt) {
      link.setAttribute('aria-label', img.alt);
      link.title = img.alt;
    }
    socialList.append(el('li', '', [link]));
  });
  social.append(socialList);
  return { logo, social };
}

/**
 * Builds the search form. The fragment link href is the results URL template
 * ({query} is replaced with the encoded search term); its text is the placeholder.
 */
function buildSearch(section) {
  const source = section?.querySelector('a');
  const template = source ? decodeURI(source.getAttribute('href')) : '';
  const placeholder = source?.textContent.replace(/\s+/g, ' ').trim() || '';
  const icon = source?.querySelector('img');

  const form = el('form', 'header-search');
  form.setAttribute('role', 'search');
  const input = document.createElement('input');
  input.type = 'search';
  input.name = 'q';
  input.className = 'header-search-input';
  input.placeholder = placeholder;
  input.maxLength = 255;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Search Input');
  input.title = 'Search Input';

  const button = el('button', 'header-search-button');
  button.type = 'submit';
  button.title = icon?.alt || 'Search';
  button.setAttribute('aria-label', icon?.alt || 'Search');
  if (icon) {
    icon.alt = '';
    button.append(icon);
  }
  form.append(input, button);

  const resultsUrl = (term) => {
    const encoded = encodeURIComponent(term);
    return template.includes('{query}')
      ? template.replace('{query}', encoded)
      : `${template}${template.includes('?') ? '&' : '?'}q=${encoded}`;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const term = input.value.trim();
    if (!term || !template) return;
    window.location.href = resultsUrl(term);
  });
  // eslint-disable-next-line no-use-before-define
  if (template) attachTypeahead(form, input, resultsUrl);
  return form;
}

const TYPEAHEAD_PAGE_SIZE = 4;
const TYPEAHEAD_MIN_CHARS = 3;
const TYPEAHEAD_MAX_CATEGORIES = 3;

/** "car-parts/electrical/car-batteries" -> "Car parts › Electrical › Car batteries" */
const categoryLabel = (path) => path.split('/')
  .map((s) => s.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()))
  .join(' › ');

/**
 * Most specific matching categories from the search response's `categories` facet: drops the
 * catalog root ("all") and any category whose subcategory in the list has the same count.
 * @param {Array} facets ProductSearchResult facets
 * @returns {Array<{ path: string, count: number }>}
 */
function topCategories(facets) {
  const buckets = (facets || []).find((f) => f.attribute === 'categories')?.buckets || [];
  const paths = buckets.filter((b) => b.title && b.title !== 'all')
    .map((b) => ({ path: b.title, count: b.count }));
  return paths
    .filter((c) => !paths.some((o) => o.path.startsWith(`${c.path}/`) && o.count === c.count))
    .sort((a, b) => b.count - a.count)
    .slice(0, TYPEAHEAD_MAX_CATEGORIES);
}

/**
 * Type-ahead under the search box, as in the Commerce boilerplate header: the product discovery
 * drop-in's SearchResults container rendered in the "popover" scope, fed by search() as the
 * shopper types. Drop-in code loads on first use.
 * @param {HTMLFormElement} form search form (the results panel is appended to it)
 * @param {HTMLInputElement} input search input
 * @param {(term: string) => string} resultsUrl builds the full results page URL for a term
 */
function attachTypeahead(form, input, resultsUrl) {
  const panel = el('div', 'header-search-results');
  panel.id = 'header-search-results';
  panel.hidden = true;
  const categoriesArea = el('div', 'header-search-categories');
  categoriesArea.hidden = true;
  const productsArea = el('div', 'header-search-products');
  panel.append(categoriesArea, productsArea);
  form.append(panel);
  input.setAttribute('aria-controls', panel.id);
  input.setAttribute('aria-expanded', 'false');

  let hasProducts = false;
  let hasCategories = false;
  const hasResults = () => hasProducts || hasCategories;
  const show = (open) => {
    panel.hidden = !open;
    input.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  // Categories come from the same response as the product suggestions (no extra request).
  const renderCategories = (phrase, facets) => {
    const categories = phrase ? topCategories(facets) : [];
    hasCategories = categories.length > 0;
    categoriesArea.hidden = !hasCategories;
    if (!hasCategories) {
      categoriesArea.replaceChildren();
      return;
    }
    const list = el('ul', 'header-search-categories-list');
    categories.forEach(({ path, count }) => {
      const url = new URL(resultsUrl(phrase), window.location.origin);
      url.searchParams.set('filter', `categories:${path}`);
      const link = el('a', 'header-search-category', [
        el('span', 'header-search-category-name', [categoryLabel(path)]),
        el('span', 'header-search-category-count', [`(${count})`]),
      ]);
      link.href = `${url.pathname}${url.search}`;
      list.append(el('li', '', [link]));
    });
    categoriesArea.replaceChildren(el('p', 'header-search-section-title', ['Categories']), list);
  };

  let loading;
  let search;
  const load = () => {
    loading ??= (async () => {
      await import('../../scripts/initializers/search.js');
      const [
        api, { render }, { SearchResults }, { tryRenderAemAssetsImage }, commerce,
      ] = await Promise.all([
        import('@dropins/storefront-product-discovery/api.js'),
        import('@dropins/storefront-product-discovery/render.js'),
        import('@dropins/storefront-product-discovery/containers/SearchResults.js'),
        import('@dropins/tools/lib/aem/assets.js'),
        import('../../scripts/commerce.js'),
      ]);
      search = api.search;
      const labels = await commerce.fetchPlaceholders().catch(() => ({}));
      const viewAllLabel = labels.Global?.SearchViewAll || 'View all results';

      await render.render(SearchResults, {
        skeletonCount: TYPEAHEAD_PAGE_SIZE,
        scope: 'popover',
        routeProduct: ({ urlKey, sku }) => commerce.getProductLink(urlKey, sku),
        onSearchResult: (results) => {
          hasProducts = results.length > 0;
          show(hasResults() && document.activeElement === input);
        },
        slots: {
          ProductImage: (ctx) => {
            const { product, defaultImageProps } = ctx;
            const wrapper = document.createElement('a');
            wrapper.href = commerce.getProductLink(product.urlKey, product.sku);
            tryRenderAemAssetsImage(ctx, {
              alias: product.sku,
              imageProps: defaultImageProps,
              wrapper,
              params: { width: defaultImageProps.width, height: defaultImageProps.height },
            });
          },
          Footer: (ctx) => {
            const viewAll = el('a', 'button header-search-view-all', [viewAllLabel]);
            viewAll.href = resultsUrl(input.value.trim());
            ctx.appendChild(viewAll);
            ctx.onRender((next) => {
              viewAll.href = resultsUrl(next.variables?.phrase || input.value.trim());
            });
          },
        },
      })(productsArea);
    })();
    return loading;
  };

  let timer;
  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const phrase = input.value.trim();
      await load();
      if (phrase.length < TYPEAHEAD_MIN_CHARS) {
        hasProducts = false;
        renderCategories('', []);
        show(false);
        search(null, { scope: 'popover' });
        return;
      }
      try {
        const result = await search({
          phrase,
          pageSize: TYPEAHEAD_PAGE_SIZE,
          filter: [{ attribute: 'visibility', in: ['Search', 'Catalog, Search'] }],
        }, { scope: 'popover' });
        // ignore a response for a term the shopper has already changed
        if (input.value.trim() !== phrase) return;
        renderCategories(phrase, result?.facets);
        show(hasResults() && document.activeElement === input);
      } catch (e) {
        // the drop-in shows its own error state for products
      }
    }, 250);
  });

  input.addEventListener('focus', () => { if (hasResults()) show(true); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });
  document.addEventListener('click', (e) => { if (!form.contains(e.target)) show(false); });
}

const basketCounts = [];
let basketTotal = 0;

/**
 * Commerce hook: a badge that reflects the storefront cart item count.
 * @returns {HTMLElement} hidden count badge, updated on cart/data events
 */
function createBasketCount() {
  const count = el('span', 'header-basket-count', [String(basketTotal)]);
  count.hidden = !basketTotal;
  count.setAttribute('aria-live', 'polite');
  basketCounts.push(count);
  if (basketCounts.length === 1) {
    events.on('cart/data', (data) => {
      basketTotal = data?.totalQuantity ?? 0;
      basketCounts.forEach((c) => {
        c.textContent = basketTotal;
        c.hidden = !basketTotal;
      });
    }, { eager: true });
  }
  return count;
}

function buildTools(section) {
  const list = el('ul', 'header-tools');
  section?.querySelectorAll('li > a').forEach((a) => {
    const link = buildIconLink(a, 'header-tool');
    const li = el('li', 'header-tool', [link]);
    list.append(li);
  });

  // Commerce hook: reflect the storefront cart item count on the basket entry
  const basket = [...list.querySelectorAll('.header-tool-link')]
    .find((a) => /basket|cart/i.test(a.getAttribute('href') || ''));
  if (basket) {
    const icon = basket.querySelector('.header-tool-icon');
    icon?.append(createBasketCount());
    icon?.after(' ');
  }
  return list;
}

const CUSTOMER_CREATE_PATH = `${CUSTOMER_PATH}/create`;

/**
 * Commerce hook: swaps the account links for the shopper's sign-in state.
 * Signed out: the authored links (Log In, Register). Signed in: Log In becomes
 * My Account and Register becomes Log Out (revokes the customer token).
 * @param {HTMLElement} root header element holding the desktop and mobile links
 */
function wireAccountLinks(root) {
  const pathOf = (a) => {
    try {
      return new URL(a.getAttribute('href'), window.location.href).pathname.replace(/\/$/, '');
    } catch (e) {
      return '';
    }
  };
  const links = [...root.querySelectorAll('a[href]')]
    .map((a) => ({ a, path: pathOf(a) }))
    .filter(({ path }) => path === CUSTOMER_LOGIN_PATH || path === CUSTOMER_CREATE_PATH)
    .map(({ a, path }) => {
      a.dataset.authLabel = a.textContent;
      a.dataset.authHref = a.getAttribute('href');
      return { a, isLogin: path === CUSTOMER_LOGIN_PATH };
    });
  if (!links.length) return;

  const apply = (signedIn) => {
    links.forEach(({ a, isLogin }) => {
      if (!signedIn) {
        a.textContent = a.dataset.authLabel;
        a.href = a.dataset.authHref;
        delete a.dataset.authLogout;
      } else if (isLogin) {
        a.textContent = 'My Account';
        a.href = rootLink(CUSTOMER_ACCOUNT_PATH);
        delete a.dataset.authLogout;
      } else {
        a.textContent = 'Log Out';
        a.href = rootLink('/');
        a.dataset.authLogout = 'true';
      }
    });
  };

  root.addEventListener('click', async (e) => {
    const logout = e.target.closest('a[data-auth-logout]');
    if (!logout) return;
    e.preventDefault();
    try {
      await authApi.revokeCustomerToken();
    } finally {
      window.location.href = rootLink('/');
    }
  });

  apply(checkIsAuthenticated());
  events.on('authenticated', (signedIn) => apply(!!signedIn), { eager: true });
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Slides an element open or closed (height animation, like jQuery slideToggle).
 * @param {HTMLElement} target element to show/hide
 * @param {boolean} open desired state
 */
function slide(target, open) {
  target.getAnimations().forEach((anim) => anim.cancel());
  if (open) target.hidden = false;
  if (reducedMotion.matches) {
    target.hidden = !open;
    return;
  }
  const height = `${target.scrollHeight}px`;
  const frames = open ? [{ height: '0px' }, { height }] : [{ height }, { height: '0px' }];
  const anim = target.animate(frames, { duration: 400, easing: 'ease-in-out' });
  target.style.overflow = 'hidden';
  anim.onfinish = () => {
    target.style.overflow = '';
    if (!open) target.hidden = true;
  };
}

function buildMobileList(list, level) {
  const ul = el('ul', level === 1 ? 'nav-mobile-list' : `nav-mobile-sub nav-mobile-level-${level}`);
  [...list.children].forEach((item) => {
    const li = el('li', `nav-mobile-item nav-mobile-level-${level}`);
    const link = item.querySelector(':scope > a');
    const label = link ? link.textContent.trim() : ownText(item);
    const sub = item.querySelector(':scope > ul');
    if (sub && sub.children.length) {
      const toggle = el('button', 'nav-mobile-toggle', [
        el('span', 'nav-mobile-label', [label]),
        el('span', 'nav-mobile-chevron'),
      ]);
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', 'false');
      const subList = buildMobileList(sub, level + 1);
      subList.hidden = true;
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        slide(subList, open);
      });
      li.append(toggle, subList);
    } else if (link) {
      const a = el('a', 'nav-mobile-link', [label]);
      a.href = link.getAttribute('href');
      li.append(a);
    } else if (label) {
      li.append(el('span', 'nav-mobile-link', [label]));
    }
    ul.append(li);
  });
  return ul;
}

/**
 * Builds the mobile-only header bar (hamburger, account toggle, basket),
 * the account accordion and the mobile accordion navigation.
 */
function buildMobile(section, utilitySection) {
  const hamburger = el('div', 'nav-hamburger');
  const hamburgerButton = el('button', '', [el('span', 'nav-hamburger-icon')]);
  hamburgerButton.type = 'button';
  hamburgerButton.setAttribute('aria-controls', 'nav-mobile');
  hamburgerButton.setAttribute('aria-expanded', 'false');
  hamburgerButton.setAttribute('aria-label', 'Open navigation');
  hamburger.append(hamburgerButton);

  const images = [...(section?.querySelectorAll(':scope > p') || [])];
  const accountImg = images.find((p) => !p.querySelector('a'))?.querySelector('img');
  const basketSource = images.find((p) => p.querySelector('a'))?.querySelector('a');

  const account = el('div', 'header-mobile-account');
  const accountButton = el('button', 'header-mobile-account-button');
  accountButton.type = 'button';
  accountButton.setAttribute('aria-expanded', 'false');
  accountButton.setAttribute('aria-controls', 'header-account-menu');
  accountButton.setAttribute('aria-label', accountImg?.alt || 'My account');
  if (accountImg) {
    accountImg.alt = '';
    accountButton.append(accountImg);
  }
  account.append(accountButton);

  const basket = el('a', 'header-mobile-basket');
  if (basketSource) {
    basket.href = basketSource.getAttribute('href');
    const img = basketSource.querySelector('img');
    if (img) {
      basket.setAttribute('aria-label', img.alt || 'Basket');
      img.alt = '';
      basket.append(img);
    }
    basket.append(createBasketCount());
  }

  const bar = el('div', 'header-mobile-bar', [hamburger, account, basket]);

  // account accordion (Log In / Register from the utility section)
  const accountMenu = el('ul', 'header-account-menu');
  accountMenu.id = 'header-account-menu';
  accountMenu.hidden = true;
  utilitySection?.querySelectorAll('a').forEach((a) => {
    const link = el('a', 'nav-mobile-link', [a.textContent.trim()]);
    link.href = a.getAttribute('href');
    accountMenu.append(el('li', 'nav-mobile-item nav-mobile-level-1', [link]));
  });
  accountButton.addEventListener('click', () => {
    const open = accountButton.getAttribute('aria-expanded') !== 'true';
    accountButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    slide(accountMenu, open);
  });

  const mobileNav = el('nav', 'nav-mobile');
  mobileNav.id = 'nav-mobile';
  mobileNav.setAttribute('aria-label', 'Mobile navigation');
  mobileNav.hidden = true;
  const sourceList = section?.querySelector(':scope > ul');
  if (sourceList) mobileNav.append(buildMobileList(sourceList, 1));

  return {
    bar, hamburgerButton, accountButton, accountMenu, mobileNav,
  };
}

/**
 * Rotates the USP strap items one at a time (small screens only).
 */
function rotateUsp(list) {
  const items = [...list.children];
  if (items.length < 2) return;
  let index = 0;
  let timer;
  const show = () => items.forEach((li, i) => li.classList.toggle('is-active', i === index));
  const start = () => {
    window.clearInterval(timer);
    show();
    if (isDesktop.matches || reducedMotion.matches) return;
    timer = window.setInterval(() => {
      index = (index + 1) % items.length;
      show();
    }, 5000);
  };
  start();
  isDesktop.addEventListener('change', start);
}

function closeAllDropdowns(navList, except) {
  navList.querySelectorAll(':scope > li.is-open').forEach((li) => {
    if (li === except) return;
    li.classList.remove('is-open');
    li.querySelector(':scope > a')?.setAttribute('aria-expanded', 'false');
  });
}

function buildMegamenu(sublist, id) {
  const panel = el('div', 'nav-megamenu');
  panel.id = id;
  const columns = el('ul', 'megamenu-columns');
  [...sublist.children].forEach((col) => {
    const column = el('li', 'megamenu-column');
    const headingLink = col.querySelector(':scope > a');
    if (headingLink) {
      const heading = el('a', 'megamenu-heading', [headingLink.textContent.trim()]);
      heading.href = headingLink.getAttribute('href');
      column.append(heading);
    } else {
      const text = ownText(col);
      if (text) column.append(el('span', 'megamenu-heading', [text]));
    }
    const links = el('ul', 'megamenu-links');
    col.querySelectorAll(':scope > ul > li').forEach((item) => {
      const a = item.querySelector('a');
      if (a) {
        const link = el('a', 'megamenu-link', [a.textContent.trim()]);
        link.href = a.getAttribute('href');
        links.append(el('li', '', [link]));
      } else if (item.textContent.trim()) {
        links.append(el('li', '', [item.textContent.trim()]));
      }
    });
    if (links.children.length) column.append(links);
    columns.append(column);
  });
  panel.append(columns);
  return panel;
}

function buildCategoryNav(section) {
  const nav = el('nav', 'nav-primary');
  nav.setAttribute('aria-label', 'Main navigation');
  const navList = el('ul', 'nav-categories');
  const sourceList = section?.querySelector(':scope > ul');
  [...(sourceList?.children || [])].forEach((item, i) => {
    const a = item.querySelector(':scope > a');
    if (!a) return;
    const link = el('a', 'nav-category-link', [a.textContent.trim()]);
    link.href = a.getAttribute('href');
    const li = el('li', 'nav-category', [link]);
    const sublist = item.querySelector(':scope > ul');
    if (sublist && sublist.children.length) {
      const panelId = `nav-megamenu-${i}`;
      li.classList.add('nav-dropdown');
      link.setAttribute('aria-haspopup', 'true');
      link.setAttribute('aria-expanded', 'false');
      link.setAttribute('aria-controls', panelId);
      li.append(buildMegamenu(sublist, panelId));
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const open = !li.classList.contains('is-open');
        closeAllDropdowns(navList, li);
        li.classList.toggle('is-open', open);
        link.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
    navList.append(li);
  });
  nav.append(navList);
  return { nav, navList };
}

function buildUsp(section) {
  const list = el('ul', 'header-usp-list');
  section?.querySelectorAll('li > a').forEach((a) => {
    list.append(el('li', '', [buildIconLink(a, 'header-usp')]));
  });
  return el('div', 'header-usp', [el('div', 'header-inner', [list])]);
}

/**
 * loads and decorates the header
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // Commerce hook: banner for Seller Assisted Buying sessions (no-op otherwise)
  try {
    const sabBanner = await renderSellerAssistedBuyingBanner();
    if (sabBanner && !document.querySelector('.seller-assisted-buying-banner')) {
      document.body.insertAdjacentElement('afterbegin', sabBanner);
    }
  } catch (e) {
    // banner is optional; never block the header
  }

  const fragment = await fetchNavFragment();
  block.textContent = '';
  if (!fragment) return;

  const sections = [...fragment.querySelectorAll(':scope > div')];
  const [utilitySection, brandSection, searchSection, toolsSection] = sections;
  const [navSection, uspSection, mobileSection] = sections.slice(4);

  const mobile = buildMobile(mobileSection, utilitySection);
  const { logo, social } = buildBrand(brandSection);
  const searchArea = el('div', 'header-search-area', [social, buildSearch(searchSection)]);
  const tools = buildTools(toolsSection);

  const main = el('div', 'header-main', [
    el('div', 'header-inner', [logo, searchArea, tools]),
  ]);

  const { nav, navList } = buildCategoryNav(navSection);
  const categories = el('div', 'header-categories', [el('div', 'header-inner', [nav])]);
  const usp = buildUsp(uspSection);

  const wrapper = el('div', 'nav-wrapper', [
    mobile.bar,
    mobile.accountMenu,
    mobile.mobileNav,
    buildUtilityBar(utilitySection),
    main,
    categories,
    usp,
  ]);
  block.append(wrapper);
  wireAccountLinks(wrapper);
  rotateUsp(usp.querySelector('.header-usp-list'));

  const {
    hamburgerButton, mobileNav, accountButton, accountMenu,
  } = mobile;
  const setMobileMenu = (open, animate = true) => {
    wrapper.classList.toggle('is-menu-open', open);
    hamburgerButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    hamburgerButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    if (animate) slide(mobileNav, open);
    else mobileNav.hidden = !open;
  };
  hamburgerButton.addEventListener('click', () => {
    setMobileMenu(!wrapper.classList.contains('is-menu-open'));
  });

  // close desktop dropdowns on outside click and on Escape
  document.addEventListener('click', (e) => {
    if (!nav.contains(e.target)) closeAllDropdowns(navList);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = navList.querySelector(':scope > li.is-open > a');
    closeAllDropdowns(navList);
    if (open) open.focus();
    else if (wrapper.classList.contains('is-menu-open')) {
      setMobileMenu(false);
      hamburgerButton.focus();
    }
  });

  // reset menus when crossing the desktop breakpoint (no page refresh)
  isDesktop.addEventListener('change', () => {
    closeAllDropdowns(navList);
    setMobileMenu(false, false);
    accountButton.setAttribute('aria-expanded', 'false');
    accountMenu.hidden = true;
    wrapper.querySelectorAll('.nav-mobile-toggle[aria-expanded="true"]').forEach((t) => {
      t.setAttribute('aria-expanded', 'false');
      t.nextElementSibling.hidden = true;
    });
  });
}
