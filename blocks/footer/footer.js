/**
 * Fetches the footer fragment. Metadata-independent dual fetch:
 * /content first (local preview), then the site root (DA/EDS production).
 * @returns {Promise<HTMLElement|null>} container holding the fragment sections
 */
async function fetchFooterFragment() {
  let resp = await fetch('/content/footer.plain.html');
  if (!resp.ok) resp = await fetch('/footer.plain.html');
  if (!resp.ok) return null;
  const container = document.createElement('div');
  container.innerHTML = await resp.text();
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
 * Opens external / new-tab links safely.
 * @param {Element} root
 */
function decorateLinks(root) {
  root.querySelectorAll('a[target="_blank"]').forEach((a) => {
    const rel = new Set((a.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
    rel.add('noopener');
    a.setAttribute('rel', [...rel].join(' '));
  });
}

/**
 * True when a link contains only an image (icon or badge link).
 * @param {Element} a
 */
function isImageLink(a) {
  return !!a.querySelector('img') && !a.textContent.trim();
}

/**
 * Classifies a fragment section by its content.
 * @param {Element} section
 * @returns {'links'|'social'|'legal'}
 */
function classifySection(section) {
  if (section.querySelector('ul a')) return 'links';
  const links = [...section.querySelectorAll('a')];
  if (links.length && links.every(isImageLink)) return 'social';
  return 'legal';
}

/**
 * Groups each heading with the list that follows it into a column; any
 * remaining content (e.g. a badge paragraph) goes into an aside.
 * @param {Element} section
 */
function buildLinkColumns(section) {
  const columns = el('div', 'footer-columns');
  const aside = el('div', 'footer-aside');
  let column = null;
  [...section.children].forEach((child) => {
    if (/^H[1-6]$/.test(child.tagName)) {
      column = el('div', 'footer-column', [child]);
      columns.append(column);
    } else if (child.tagName === 'UL' && column) {
      column.append(child);
      column = null;
    } else if (child.tagName === 'UL') {
      columns.append(el('div', 'footer-column', [child]));
    } else {
      column = null;
      aside.append(child);
    }
  });
  aside.querySelectorAll('a').forEach((a) => {
    if (isImageLink(a)) a.classList.add('footer-badge');
  });
  if (aside.children.length) columns.append(aside);
  return columns;
}

/**
 * Renders SVG icon images as CSS-masked glyphs (like an icon font) so the icon
 * follows currentColor (hover color changes). The icon URL and label come from
 * the fragment's <img>.
 * @param {Element} root
 */
function maskSvgIcons(root) {
  root.querySelectorAll('a img[src$=".svg"]').forEach((img) => {
    const icon = el('span', 'footer-icon');
    icon.style.setProperty('--footer-icon-url', `url("${img.getAttribute('src')}")`);
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', img.alt || '');
    img.replaceWith(icon);
  });
}

/**
 * Builds the social band: heading + row of icon links.
 * @param {Element} section
 */
function buildSocial(section) {
  section.querySelectorAll('a').forEach((a) => {
    a.classList.add('footer-social-link');
    if (!a.getAttribute('aria-label')) {
      const label = a.getAttribute('title') || a.querySelector('img')?.alt;
      if (label) a.setAttribute('aria-label', label);
    }
  });
  const icons = section.querySelector('a')?.closest('p');
  if (icons) icons.classList.add('footer-social-icons');
  maskSvgIcons(section);
  return el('div', 'footer-social', [...section.children]);
}

/**
 * Builds the legal / copyright band.
 * @param {Element} section
 */
function buildLegal(section) {
  return el('div', 'footer-legal', [...section.children]);
}

/**
 * loads and decorates the footer
 * @param {Element} block The footer block element
 */
export default async function decorate(block) {
  const fragment = await fetchFooterFragment();
  block.textContent = '';
  if (!fragment) return;

  const sections = [...fragment.children].filter((s) => s.tagName === 'DIV');
  const bands = sections.map((section) => {
    const kind = classifySection(section);
    let inner;
    if (kind === 'links') inner = buildLinkColumns(section);
    else if (kind === 'social') inner = buildSocial(section);
    else inner = buildLegal(section);
    return el('div', `footer-band footer-band-${kind}`, [el('div', 'footer-container', [inner])]);
  });

  const nav = el('div', 'footer-inner', bands);
  decorateLinks(nav);
  block.append(nav);
}
