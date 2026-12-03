import { readBlockConfig, toClassName } from '../../scripts/aem.js';

/**
 * Applies section metadata to the parent section.
 * "style" values become section classes (e.g. "split" -> .section.split);
 * any other key becomes a data attribute (e.g. padding -> data-padding).
 * @param {Element} block The section-metadata block element
 */
export default function decorate(block) {
  const section = block.closest('.section');
  if (!section) return;
  const config = readBlockConfig(block);
  Object.entries(config).forEach(([key, value]) => {
    const values = Array.isArray(value) ? value : [value];
    if (key === 'style') {
      values
        .flatMap((v) => String(v).split(','))
        .map((v) => toClassName(v.trim()))
        .filter(Boolean)
        .forEach((cls) => section.classList.add(cls));
    } else if (key) {
      section.dataset[key.replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = values.join(',');
    }
  });
  const wrapper = block.parentElement;
  if (wrapper && wrapper.classList.contains('section-metadata-wrapper')) wrapper.remove();
  else block.remove();
}
